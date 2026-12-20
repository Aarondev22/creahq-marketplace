export type RelatedCandidate = {
  id: string;
  seller_id: string;
  title: string;
  category?: string | null;
  tags?: string[] | null;
  created_at?: string | null;
};

function norm(value: string) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
}

function tokens(value: string) {
  return String(value ?? "").toLowerCase().split(/[^a-z0-9äöüß]+/).map(norm).filter((t) => t.length >= 3);
}

export function selectRelated<T extends RelatedCandidate>(input: {
  currentId: string;
  sellerId: string;
  currentTitle: string;
  currentCategory?: string | null;
  currentTags?: string[] | null;
  fromShop: T[];
  pool: T[];
  limit?: number;
}): { fromShop: T[]; similar: T[] } {
  const limit = input.limit ?? 4;
  const seen = new Set<string>([input.currentId]);
  const shop: T[] = [];
  for (const item of input.fromShop) {
    if (item.seller_id !== input.sellerId || seen.has(item.id)) continue;
    seen.add(item.id);
    shop.push(item);
    if (shop.length >= limit) break;
  }
  const myCat = norm(input.currentCategory ?? "");
  const myTags = new Set((input.currentTags ?? []).map(norm).filter(Boolean));
  const myTokens = new Set(tokens(input.currentTitle));
  const shopIds = new Set(shop.map((item) => item.id));
  const scored = input.pool
    .filter((item) => item.id !== input.currentId && !shopIds.has(item.id) && !seen.has(item.id))
    .map((item, index) => {
      let score = 0;
      if (myCat && norm(item.category ?? "") === myCat) score += 5;
      const tags = (item.tags ?? []).map(norm).filter(Boolean);
      if (tags.some((tag) => myTags.has(tag))) score += 3;
      if (tokens(item.title).some((token) => myTokens.has(token))) score += 4;
      if (score === 0) return { item, score, index };
      if (item.seller_id === input.sellerId) score -= 1;
      return { item, score, index };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
  const similar: T[] = [];
  const similarSeen = new Set<string>(seen);
  for (const item of scored) {
    if (similarSeen.has(item.id)) continue;
    similarSeen.add(item.id);
    similar.push(item);
    if (similar.length >= limit) break;
  }
  if (similar.length < limit) {
    const fallback = [...input.pool]
      .filter((item) => item.id !== input.currentId && !similarSeen.has(item.id) && item.seller_id !== input.sellerId)
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
    for (const item of fallback) {
      if (similarSeen.has(item.id)) continue;
      similarSeen.add(item.id);
      similar.push(item);
      if (similar.length >= limit) break;
    }
  }
  return { fromShop: shop, similar };
}
