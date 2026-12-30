export const SEARCH_RECENT_KEY = "creahq:recent-searches";
export const SEARCH_RECENT_LIMIT = 5;
export const SEARCH_POPULAR_LIMIT = 5;
export const SEARCH_RESULT_LIMIT = 10;

export const SEARCH_POPULAR_FALLBACK = [
  "Blender Assets",
  "Notion Templates",
  "3D-Modelle",
  "Sound Packs",
  "Wallpaper",
] as const;

export function compareByPopularity(
  a: { favorites_count?: number | null },
  b: { favorites_count?: number | null },
): number {
  return Math.max(0, Number(b.favorites_count) || 0) - Math.max(0, Number(a.favorites_count) || 0);
}

export function normalizeSearchTerm(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Grobe Singular/Plural-Angleichung (templates → template, modelle → modell). */
export function stemToken(token: string): string {
  let t = normalizeSearchTerm(token).replace(/\s/g, "");
  if (!t) return "";
  if (t.length <= 3) return t;
  if (t.endsWith("en") && t.length > 4) t = t.slice(0, -2);
  else if (t.endsWith("er") && t.length > 4) t = t.slice(0, -2);
  else if (t.endsWith("s") && t.length > 3) t = t.slice(0, -1);
  if (t.endsWith("e") && t.length > 3) t = t.slice(0, -1);
  return t;
}

export function tokenize(value: string): string[] {
  return normalizeSearchTerm(value).split(" ").filter(Boolean);
}

export type SearchableItem = {
  title: string;
  description?: string | null;
  category?: string | null;
  tags?: string[] | null;
  sellerHandle?: string | null;
  sellerName?: string | null;
};

export function scoreSearchItem(item: SearchableItem, query: string): number {
  const tokens = tokenize(query);
  if (tokens.length === 0) return 0;
  const normalizedQuery = normalizeSearchTerm(query);
  const totalChars = normalizedQuery.replace(/\s/g, "").length;
  // Einbuchstabige Suche: nur Wortanfänge. Unter 3 Zeichen: Beschreibung ignorieren.
  const singleLetter = totalChars === 1;
  const ignoreDescription = totalChars < 3;
  const title = normalizeSearchTerm(item.title);
  const category = normalizeSearchTerm(item.category ?? "");
  const description = normalizeSearchTerm(item.description ?? "");
  const seller = normalizeSearchTerm(`${item.sellerHandle ?? ""} ${item.sellerName ?? ""}`);
  const tags = (item.tags ?? []).map(normalizeSearchTerm);
  const titleWords = title.split(" ").filter(Boolean);
  const categoryWords = category.split(" ").filter(Boolean);
  const tagWords = tags.flatMap((tag) => tag.split(" ")).filter(Boolean);
  const sellerWords = seller.split(" ").filter(Boolean);
  const haystacks = [title, category, ...(ignoreDescription ? [] : [description]), seller, ...tags].join(" ");
  const hayStems = haystacks.split(" ").map(stemToken).join(" ");
  let score = 0;
  for (const raw of tokens) {
    const token = normalizeSearchTerm(raw);
    if (!token) continue;
    const stem = stemToken(raw);
    let tokenScore = 0;
    if (singleLetter) {
      if (titleWords.some((word) => word.startsWith(token))) tokenScore += 4;
      if (categoryWords.some((word) => word.startsWith(token))) tokenScore += 4;
      if (tagWords.some((word) => word.startsWith(token))) tokenScore += 3;
      if (sellerWords.some((word) => word.startsWith(token))) tokenScore += 3;
    } else {
      if (title.includes(token) || (stem && titleWords.map(stemToken).includes(stem))) tokenScore += 4;
      if (category.includes(token)) tokenScore += 4;
      if (tags.some((tag) => tag.includes(token) || (stem && stemToken(tag) === stem))) tokenScore += 3;
      if (seller.includes(token)) tokenScore += 3;
      if (!ignoreDescription && description.includes(token)) tokenScore += 1;
      if (tokenScore === 0 && stem && hayStems.includes(stem)) tokenScore += 2;
    }
    if (tokenScore === 0) return 0;
    score += tokenScore;
  }
  return score;
}

export function rankSearchItems<T extends SearchableItem>(items: T[], query: string, limit = SEARCH_RESULT_LIMIT): T[] {
  if (!normalizeSearchTerm(query)) return [];
  return items
    .map((item, index) => ({ item, index, score: scoreSearchItem(item, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.item);
}

export type SearchDropdownState<T> = {
  mode: "empty" | "active";
  recent: string[];
  popular: string[];
  results: T[];
};

/** Leeres Feld: letzte Suchen und beliebte Begriffe. Aktive Suche: nur Treffer. */
export function searchDropdownState<T>(
  query: string,
  recent: string[],
  popular: string[],
  results: T[],
): SearchDropdownState<T> {
  if (normalizeSearchTerm(query)) {
    return { mode: "active", recent: [], popular: [], results: results.slice(0, SEARCH_RESULT_LIMIT) };
  }
  return {
    mode: "empty",
    recent: recent.filter(Boolean).slice(0, SEARCH_RECENT_LIMIT),
    popular: popular.filter(Boolean).slice(0, SEARCH_POPULAR_LIMIT),
    results: [],
  };
}

export function loadRecentSearches(storage: Pick<Storage, "getItem"> | null | undefined): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SEARCH_RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean).slice(0, SEARCH_RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearches(storage: Pick<Storage, "setItem"> | null | undefined, terms: string[]) {
  if (!storage) return;
  try {
    storage.setItem(SEARCH_RECENT_KEY, JSON.stringify(terms.slice(0, SEARCH_RECENT_LIMIT)));
  } catch { /* noop */ }
}

export function addRecentSearch(terms: string[], query: string): string[] {
  const clean = query.trim().slice(0, 80);
  if (!clean) return terms.slice(0, SEARCH_RECENT_LIMIT);
  const key = normalizeSearchTerm(clean);
  return [clean, ...terms.filter((term) => normalizeSearchTerm(term) !== key)].slice(0, SEARCH_RECENT_LIMIT);
}
