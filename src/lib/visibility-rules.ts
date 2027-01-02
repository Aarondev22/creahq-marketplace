/** Jedes gültige digitale Creator-Produkt geht sofort online. */
export function directPublishState() {
  return { status: "published" as const, moderation_status: "approved" as const, moderation_note: null };
}

export function isPublicListing(listing: { status?: string | null; moderation_status?: string | null; kind?: string | null }) {
  return listing.status === "published" && listing.moderation_status === "approved" && (listing.kind === "digital" || listing.kind === "service");
}
