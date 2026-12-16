import { supabase } from "@/integrations/supabase/client";

export type Review = {
  id: string;
  order_id: string;
  listing_id: string;
  seller_id: string;
  buyer_id: string;
  rating: number;
  body: string | null;
  images: string[];
  created_at: string;
  reviewer_name?: string | null;
  reviewer_avatar?: string | null;
  verified_purchase?: boolean;
};

const COLS = "id,order_id,listing_id,seller_id,buyer_id,rating,body,images,created_at";

export const MAX_REVIEW_IMAGES = 4;
export const MAX_REVIEW_IMAGE_BYTES = 5 * 1024 * 1024;
const REVIEW_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function validateReviewImage(file: File): string | null {
  if (!REVIEW_IMAGE_TYPES.has(file.type)) return "Bitte nur JPG-, PNG-, WebP- oder GIF-Bilder hochladen.";
  if (file.size <= 0) return "Die ausgewählte Bilddatei ist leer.";
  if (file.size > MAX_REVIEW_IMAGE_BYTES) return "Ein Bewertungsbild darf höchstens 5 MB groß sein.";
  return null;
}

export async function uploadReviewImage(file: File, userId: string): Promise<string> {
  const validationError = validateReviewImage(file);
  if (validationError) throw new Error(validationError);
  const safeName = file.name.replace(/[^\w.-]/g, "_").slice(-80);
  const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage.from("review-images").upload(path, file, { upsert: false });
  if (error) throw new Error("Bewertungsbild konnte nicht hochgeladen werden.");
  return supabase.storage.from("review-images").getPublicUrl(path).data.publicUrl;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => supabase.from("reviews") as any;

export type RatingSummary = { avg: number; count: number };

export function summarize(reviews: Pick<Review, "rating">[]): RatingSummary {
  if (reviews.length === 0) return { avg: 0, count: 0 };
  const sum = reviews.reduce((a, r) => a + r.rating, 0);
  return { avg: Math.round((sum / reviews.length) * 10) / 10, count: reviews.length };
}

export async function fetchListingReviews(listingId: string): Promise<Review[]> {
  const { data: feed, error: feedError } = await supabase.rpc("public_listing_reviews", {
    _listing_id: listingId,
  });
  if (!feedError && Array.isArray(feed)) {
    return (feed as Review[]).map((review) => ({
      ...review,
      images: Array.isArray(review.images) ? review.images : [],
      verified_purchase: Boolean(review.verified_purchase),
    }));
  }
  // Fallback, falls die Datenbank-Migration noch nicht ausgeführt wurde.
  const { data, error } = await table()
    .select(COLS)
    .eq("listing_id", listingId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Review[]).map((review) => ({
    ...review,
    images: Array.isArray(review.images) ? review.images : [],
    reviewer_name: review.reviewer_name ?? "Käufer",
    verified_purchase: Boolean(review.verified_purchase),
  }));
}

export async function fetchSellerReviews(sellerId: string): Promise<Review[]> {
  const { data, error } = await table()
    .select(COLS)
    .eq("seller_id", sellerId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Review[]).map((review) => ({
    ...review,
    images: Array.isArray(review.images) ? review.images : [],
  }));
}

/** Bestellungen der aktuellen Käufer:in, die für dieses Listing bewertbar sind. */
export async function fetchReviewableOrders(listingId: string): Promise<string[]> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return [];
  const { data: items } = await supabase
    .from("order_items")
    .select("order_id, orders!inner(id,buyer_id,status)")
    .eq("listing_id", listingId);
  const orderIds = (items ?? [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((row: any) => {
      const o = row.orders;
      return o && o.buyer_id === u.user!.id && (o.status === "paid" || o.status === "fulfilled");
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((row: any) => row.order_id as string);

  if (orderIds.length === 0) return [];
  const { data: existing } = await table().select("order_id").eq("listing_id", listingId).eq("buyer_id", u.user.id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const used = new Set((existing ?? []).map((r: any) => r.order_id as string));
  return orderIds.filter((id) => !used.has(id));
}

export async function createReview(input: {
  orderId: string;
  listingId: string;
  sellerId: string;
  rating: number;
  body?: string;
  images?: string[];
}): Promise<Review> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Bitte melde dich an.");
  const { data, error } = await table()
    .upsert({
      order_id: input.orderId,
      listing_id: input.listingId,
      seller_id: input.sellerId,
      buyer_id: u.user.id,
      rating: Math.min(5, Math.max(1, Math.round(input.rating))),
      body: input.body?.trim() || null,
      images: (input.images ?? []).filter((url) => /^https:\/\//i.test(url)).slice(0, MAX_REVIEW_IMAGES),
    }, { onConflict: "order_id,listing_id,buyer_id" })
    .select(COLS)
    .single();
  if (error) throw new Error(error.message);
  return data as Review;
}

export async function deleteReview(id: string) {
  const { error } = await table().delete().eq("id", id);
  if (error) throw new Error(error.message);
}
