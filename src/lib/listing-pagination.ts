export function paginateListings<T>(items: readonly T[], offset: number, limit: number) {
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.trunc(offset)) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.trunc(limit)) : 1;
  const page = items.slice(safeOffset, safeOffset + safeLimit + 1);

  return {
    items: page.slice(0, safeLimit),
    hasMore: page.length > safeLimit,
  };
}
