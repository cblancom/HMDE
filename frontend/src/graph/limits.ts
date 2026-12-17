export const BAND_LIMITS = [0, 50, 100, 250, 500] as const
export const ALBUM_LIMITS = [0, 100, 250, 500, 1000, 1500, 2000] as const
export const PRODUCER_LIMITS = [0, 50, 100, 250, 500, 1000] as const

export function limitLabel(value: number): string {
  return value === 0 ? 'All' : String(value)
}

/**
 * Read a limit from the URL. Values outside the catalog fall back to the default,
 * so a hand-edited or stale URL cannot request an unbounded configuration.
 */
export function parseCatalogLimit(
  raw: string | null,
  catalog: readonly number[],
  fallback: number,
): number {
  if (raw === null || raw === '') return fallback
  if (raw === 'all') return catalog.includes(0) ? 0 : fallback
  const value = Number(raw)
  return catalog.includes(value) ? value : fallback
}
