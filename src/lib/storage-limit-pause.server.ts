import type { SupabaseClient } from "@supabase/supabase-js";
import { selectListingsToPauseForStorageLimit } from "@/lib/listing-limits";

/**
 * Pausiert aktive Produkte (größte zuerst, dann neueste), bis der aktive Speicher
 * wieder in das effektive Kontingent passt. Produkte werden nie gelöscht.
 * Wird genutzt bei Add-on-Änderung, Pro-Ablauf und Nichtzahlung.
 */
export async function pauseListingsOverStorageQuota(
  userId: string,
  isPro: boolean,
  extraStorageSteps: number,
): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as SupabaseClient;
  const { data: activeListings, error: listingsError } = await admin
    .from("listings")
    .select("id,created_at")
    .eq("seller_id", userId)
    .eq("status", "published");
  if (listingsError) throw new Error("Deine aktiven Produkte konnten nicht geprüft werden.");
  const ids = (activeListings ?? []).map((row: { id: string }) => row.id);
  if (!ids.length) return [];
  const { data: files, error: filesError } = await admin
    .from("listing_files")
    .select("listing_id,size_bytes")
    .in("listing_id", ids);
  if (filesError) throw new Error("Dein Speicherverbrauch konnte nicht geprüft werden.");
  const sizeByListing = new Map<string, number>();
  for (const file of (files ?? []) as { listing_id: string; size_bytes: number | null }[]) {
    sizeByListing.set(
      file.listing_id,
      (sizeByListing.get(file.listing_id) ?? 0) + Math.max(0, Number(file.size_bytes) || 0),
    );
  }
  const pauseIds = selectListingsToPauseForStorageLimit({
    listings: (activeListings ?? []).map((row: { id: string; created_at: string }) => ({
      id: row.id,
      fileBytes: sizeByListing.get(row.id) ?? 0,
      createdAt: row.created_at,
      isActive: true,
    })),
    isPro,
    extraStorageSteps,
  });
  if (!pauseIds.length) return [];

  const { error } = await admin
    .from("listings")
    .update({ status: "draft", moderation_note: "storage_limit", pause_reason: "storage_limit" })
    .in("id", pauseIds)
    .eq("seller_id", userId);
  if (error && /pause_reason/.test(error.message ?? "")) {
    const { error: fallbackError } = await admin
      .from("listings")
      .update({ status: "draft", moderation_note: "storage_limit" })
      .in("id", pauseIds)
      .eq("seller_id", userId);
    if (fallbackError) throw new Error("Produkte konnten nicht pausiert werden.");
  } else if (error) {
    throw new Error("Produkte konnten nicht pausiert werden.");
  }
  return pauseIds;
}
