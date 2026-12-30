import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("Migration 20261229130000 – Boost-Trigger und RLS", () => {
  const sql = read("supabase/migrations/20261229130000_boost_and_scheduled_publish.sql");

  it("entfernt Boost zuerst bei inaktiven Produkten und schützt Boost-Felder vor Client-Updates", () => {
    const start = sql.indexOf("CREATE OR REPLACE FUNCTION public.guard_listing_boost()");
    const end = sql.indexOf("DROP TRIGGER IF EXISTS listings_guard_boost", start);
    const fn = sql.slice(start, end);
    const idxInactiveClear = fn.indexOf("NEW.boosted_until := NULL;");
    const idxClientError = fn.indexOf("Boost kann nur über die serverseitige Zahlungslogik aktiviert werden.");
    const idxActivationError = fn.indexOf("Nur veröffentlichte, freigegebene Produkte können geboostet werden.");
    expect(idxInactiveClear).toBeGreaterThan(-1);
    expect(idxClientError).toBeGreaterThan(idxInactiveClear);
    expect(idxActivationError).toBeGreaterThan(idxClientError);
    expect(fn).toContain("auth.role() = 'service_role'");
    expect(fn).toContain("NEW.pause_reason IS NOT DISTINCT FROM 'seller_paused'");
    expect(fn).toContain("NEW.pause_reason IS NOT DISTINCT FROM 'admin_paused'");
    // Ohne IS NOT DISTINCT FROM wird _inactive bei pause_reason = NULL selbst NULL und die Client-Sperre greift nicht.
    expect(fn).not.toMatch(/NEW\.pause_reason\s*=\s*'(seller_paused|admin_paused)'/);
    expect(fn).toContain("current_user IN ('postgres', 'service_role', 'supabase_admin')");
  });

  it("erlaubt Pre-Save nur für eigene Einträge und geplante öffentliche Produkte", () => {
    expect(sql).toContain("CREATE POLICY \"presaves_insert_own\"");
    expect(sql).toContain("WITH CHECK (auth.uid() = user_id AND public.can_presave_listing(listing_id))");
    expect(sql).not.toContain("WITH CHECK (auth.uid() = user_id);");
    const helperStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.can_presave_listing");
    const helperEnd = sql.indexOf("REVOKE ALL ON FUNCTION public.can_presave_listing", helperStart);
    const helper = sql.slice(helperStart, helperEnd);
    expect(helper).toContain("l.status = 'published'");
    expect(helper).toContain("l.moderation_status = 'approved'");
    expect(helper).toContain("l.kind = 'digital'");
    expect(helper).toContain("l.publish_at IS NOT NULL");
    expect(helper).toContain("l.publish_at > now()");
    expect(helper).toContain("l.pause_reason IS NOT DISTINCT FROM 'admin_paused'");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.can_presave_listing(uuid) TO authenticated, service_role;");
  });

  it("blendet geplante Produkte per restriktiver RLS aus und sperrt Datei-Infos, Gebote und Gebotshistorie", () => {
    expect(sql).toContain(
      'CREATE POLICY "listing_scheduled_publish_visibility" ON public.listings\n  AS RESTRICTIVE FOR SELECT TO authenticated',
    );
    expect(sql).toContain(
      'CREATE POLICY "listing_scheduled_publish_visibility_anon" ON public.listings\n  AS RESTRICTIVE FOR SELECT TO anon\n  USING (publish_at IS NULL OR publish_at <= now());',
    );
    const anonStart = sql.indexOf('CREATE POLICY "listing_scheduled_publish_visibility_anon"');
    const anonEnd = sql.indexOf(";", anonStart);
    expect(sql.slice(anonStart, anonEnd)).not.toContain("has_role");
    expect(sql).toContain("publish_at IS NULL");
    expect(sql).toContain("publish_at <= now()");
    expect(sql).toContain("seller_id = auth.uid()");
    expect(sql).toContain("public.has_role(auth.uid(), 'admin'::public.app_role)");
    expect(sql).toContain("public.has_role(auth.uid(), 'founder'::public.app_role)");

    // anon darf has_role nicht ausführen: Admin-Pausen-Policy braucht eine eigene anon-Variante.
    const pauseAnonStart = sql.indexOf('CREATE POLICY "listing_admin_pause_visibility_anon"');
    expect(pauseAnonStart).toBeGreaterThan(-1);
    const pauseAnonEnd = sql.indexOf(";", pauseAnonStart);
    expect(sql.slice(pauseAnonStart, pauseAnonEnd)).not.toContain("has_role");

    const fileInfoStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.public_listing_file_info");
    const fileInfoEnd = sql.indexOf("CREATE OR REPLACE FUNCTION public.public_listing_bids", fileInfoStart);
    expect(sql.slice(fileInfoStart, fileInfoEnd)).toContain("(l.publish_at IS NULL OR l.publish_at <= now())");

    const bidsStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.public_listing_bids");
    const bidsEnd = sql.indexOf("CREATE OR REPLACE FUNCTION public.place_listing_bid", bidsStart);
    expect(sql.slice(bidsStart, bidsEnd)).toContain("(l.publish_at IS NULL OR l.publish_at <= now())");

    const placeStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.place_listing_bid");
    const place = sql.slice(placeStart);
    expect(place).toContain("_listing.publish_at IS NOT NULL AND _listing.publish_at > now()");
    expect(place).toContain("Diese Auktion startet erst später");
  });
});

describe("Serverseitige Startzeit-Sperren in Checkout, Auktion und Downloads", () => {
  it("Checkout und kostenlose Bestellungen prüfen publish_at", () => {
    const checkout = read("src/lib/checkout.functions.ts");
    expect(checkout).toContain("publish_at");
    expect(checkout).toContain("isListingLive(listing.publish_at ?? null, checkoutNow)");

    const downloads = read("src/lib/order-downloads.functions.ts");
    expect(downloads).toContain("isListingLive(listing.publish_at ?? null, new Date())");
    expect(downloads).toContain("Downloads sind erst ab dem Startdatum verfügbar.");
    expect(downloads).toContain("Ein Kauf ist vor dem Startdatum nicht möglich.");
  });

  it("Auktions-Gebote und Auktions-Checkout prüfen publish_at zusätzlich in der RPC", () => {
    const auctions = read("src/lib/auctions.functions.ts");
    expect(auctions).toContain("isListingLive(bidListing.publish_at ?? null, new Date())");
    expect(auctions).toContain("Gebote sind vor dem Start nicht möglich.");
    expect(auctions).toContain("isListingLive(listing.publish_at ?? null, new Date())");
    expect(auctions).toContain("Ein Kauf ist vor dem Start nicht möglich.");
  });

  it("minimiert scheduled_preview und nutzt die Popular-Sortierung", () => {
    const listings = read("src/lib/listings.functions.ts");
    expect(listings).toContain("minimizeScheduledPreviewListing(row)");
    expect(listings).toContain("minimizeScheduledPreviewSeller");
    expect(listings).toContain('scheduledPreview ? 0 : await fetchListingDownloadCount(row.id)');
    expect(listings).toContain('sort === "popular"');
    expect(listings).toContain('query.order("favorites_count", { ascending: false })');
    expect(listings).toContain('SAFE_COLS + ",description,tags,favorites_count"');

    const browse = read("src/routes/browse.tsx");
    expect(browse).toContain('sort === "popular"');
    expect(browse).toContain('<option value="popular">');

    const footer = read("src/components/footer/Footer.tsx");
    expect(footer).toContain('search: { sort: "popular" }');
    expect(footer).toContain('search: { sort: "new" }');

    const faq = read("src/routes/faq.tsx");
    expect(faq).toContain('redirect({ to: "/hilfe"');
  });

  it("Download-Liste und Datei-Downloads sperren vor Startzeit", () => {
    const orderDownloads = read("src/lib/order-downloads.functions.ts");
    expect(orderDownloads).toContain(".select(\"id,publish_at\")");
    expect(orderDownloads).toContain("availableListingIds");
    expect(orderDownloads).toContain("createSignedDownloadUrl");

    const orders = read("src/lib/orders.functions.ts");
    expect(orders).toContain(".select(\"id,title,cover_url,publish_at\")");
    expect(orders).toContain("isListingLive(listing?.publish_at ?? null, ordersNow)");
  });
});
