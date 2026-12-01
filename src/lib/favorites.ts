/** Starred items first, then the rest; each part keeps the order `compare` gives it. */
export function favoritesFirst<T>(items: T[], isFavorite: (item: T) => boolean, compare: (a: T, b: T) => number): T[] {
  return [...items].sort((a, b) => Number(isFavorite(b)) - Number(isFavorite(a)) || compare(a, b))
}
