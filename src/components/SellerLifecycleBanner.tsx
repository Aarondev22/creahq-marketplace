import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  evaluateListingLifecycle,
  evaluateShopCodeLifecycle,
  inactivityReference,
  lifecycleBannerKey,
} from "@/lib/lifecycle-rules";
import { isProActive } from "@/lib/shopTheme";

type BannerEvent = {
  key: string;
  title: string;
  body: string;
  urgent: boolean;
};

/**
 * Einmalige Warnung für betroffene eingeloggte Verkäufer (Tag 60 und 5 Tage vor Löschung).
 * Wird als fixed-Overlay gerendert und verschiebt kein Layout (kein CLS).
 */
export function SellerLifecycleBanner() {
  const { user } = useAuth();
  const [event, setEvent] = useState<BannerEvent | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      const { data: listingRows, error } = await supabase
        .from("listings")
        .select("id,title,status,moderation_status,created_at,lifecycle_reset_at")
        .eq("seller_id", user.id)
        .eq("kind", "digital");
      if (!active || error) return;
      const rows = (listingRows ?? []) as unknown as {
        id: string;
        title: string;
        status: string;
        moderation_status: string;
        created_at: string;
        lifecycle_reset_at?: string | null;
      }[];
      if (!rows.length) return;
      const ids = rows.map((row) => row.id);
      const { data: itemRows } = await supabase
        .from("order_items")
        .select("listing_id,qty")
        .eq("seller_id", user.id)
        .in("listing_id", ids);
      const sold = new Map<string, number>();
      for (const item of (itemRows ?? []) as { listing_id: string; qty: number | null }[]) {
        sold.set(item.listing_id, (sold.get(item.listing_id) ?? 0) + Math.max(0, Number(item.qty) || 1));
      }
      const now = Date.now();
      for (const row of rows) {
        if (row.status !== "published") continue;
        const salesCount = sold.get(row.id) ?? 0;
        const result = evaluateListingLifecycle({
          salesCount,
          lastActivityAt: inactivityReference({ createdAt: row.created_at, lifecycleResetAt: row.lifecycle_reset_at ?? null }),
          status: row.status,
          now,
        });
        if (salesCount === 0 && result.warning === "warn_60d") {
          const key = lifecycleBannerKey(row.id, "warn_60d");
          try {
            if (window.localStorage.getItem(key)) continue;
            window.localStorage.setItem(key, "1");
          } catch { /* noop */ }
          if (active) {
            setEvent({
              key,
              title: "Produkt seit 2 Monaten ohne Verkauf",
              body: `„${row.title}“ wird nach 3 Monaten ohne Verkauf pausiert und nach weiteren 15 Tagen gelöscht, sofern es nie verkauft wurde. Du kannst es im Dashboard jederzeit behalten oder reaktivieren.`,
              urgent: false,
            });
          }
          return;
        }
        if (salesCount === 0 && result.warning === "warn_delete_5d") {
          const key = lifecycleBannerKey(row.id, "warn_delete_5d");
          try {
            if (window.localStorage.getItem(key)) continue;
            window.localStorage.setItem(key, "1");
          } catch { /* noop */ }
          if (active) {
            setEvent({
              key,
              title: "Produkt wird in wenigen Tagen gelöscht",
              body: `„${row.title}“ ist seit über 3 Monaten ohne Verkauf pausiert und wird in ${result.daysUntilDelete ?? 0} Tagen gelöscht. Mit „Behalten / Reaktivieren“ im Dashboard verhinderst du das. Produkte mit mindestens einem Verkauf werden nie automatisch gelöscht.`,
              urgent: true,
            });
          }
          return;
        }
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_pro,pro_expires_at,shop_theme")
        .eq("id", user.id)
        .maybeSingle();
      if (!active || !profile) return;
      const proActive = isProActive(profile.is_pro, profile.pro_expires_at);
      const theme = (profile.shop_theme && typeof profile.shop_theme === "object" ? profile.shop_theme : {}) as Record<string, unknown>;
      const hasCode = Boolean(String(theme.customHtml ?? "").trim() || String(theme.customCss ?? "").trim());
      if (!hasCode) return;
      const codeState = evaluateShopCodeLifecycle({
        isPro: proActive,
        proExpiresAt: profile.pro_expires_at,
        shopCodePausedAt: null,
        hasCode,
        now,
      });
      if (codeState.warning === "warn_delete_5d" || codeState.stage === "eligible_for_delete") {
        const key = `creahq:lifecycle:shop-code:${user.id}`;
        try {
          if (window.localStorage.getItem(key)) return;
          window.localStorage.setItem(key, "1");
        } catch { /* noop */ }
        setEvent({
          key,
          title: "Pro-Shop-Code wird bald gelöscht",
          body:
            codeState.stage === "eligible_for_delete"
              ? "Dein gespeicherter Shop-Code ist seit über 90 Tagen pausiert und kann jetzt gelöscht werden. Speichere ihn im Shop-Studio, um ihn zu behalten."
              : "Dein gespeicherter Shop-Code ist seit über 85 Tagen pausiert und wird nach 90 Tagen zur Löschung freigegeben. Speichere ihn im Shop-Studio, um ihn zu behalten.",
          urgent: true,
        });
      }
    })().catch(() => { /* Hinweis ist optional */ });
    return () => { active = false; };
  }, [user]);

  if (!event) return null;
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg sm:inset-x-auto sm:right-6 sm:bottom-6" role="alertdialog" aria-label={event.title}>
      <div className={`rounded-2xl border bg-card p-5 shadow-2xl ${event.urgent ? "border-destructive/50" : "border-gold/60"}`}>
        <div className="flex items-start gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${event.urgent ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-gold-foreground"}`}>
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-black text-brand-ink">{event.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{event.body}</p>
            <Link
              to="/dashboard"
              search={{ tab: "listings" }}
              onClick={() => setEvent(null)}
              className="mt-3 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-sm font-bold text-primary-foreground"
            >
              Zum Dashboard
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setEvent(null)}
            aria-label="Hinweis schließen"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
