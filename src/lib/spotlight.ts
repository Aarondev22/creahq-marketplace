/** Shuffle products and creators, then deal fairly across creators. */
export function mixSpotlight<T extends { seller_id: string }>(products: T[], random = Math.random, limit = 10): T[] {
  const shuffle = <U,>(input: U[]): U[] => {
    const items = [...input];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const a = items[i]; const b = items[j];
      if (a !== undefined && b !== undefined) { items[i] = b; items[j] = a; }
    }
    return items;
  };
  const groups = new Map<string, T[]>();
  for (const item of shuffle(products)) groups.set(item.seller_id, [...(groups.get(item.seller_id) ?? []), item]);
  const sellers = shuffle([...groups.keys()]);
  const result: T[] = [];
  while (result.length < limit && sellers.some(id => (groups.get(id)?.length ?? 0) > 0)) {
    for (const id of sellers) {
      const item = groups.get(id)?.shift();
      if (item) result.push(item);
      if (result.length >= limit) break;
    }
  }
  return result;
}