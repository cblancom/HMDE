/**
 * Round settled Cytoscape positions without rescaling them. Cytoscape node
 * sizes are expressed in model units, so fitting positions into a fixed box
 * shrinks the spacing between nodes relative to their size and makes large
 * layouts look cramped. Viewport independence comes from preset + fit.
 */
export function serializePositions(
  positions: Array<{ id: string; x: number; y: number }>,
): Record<string, [number, number]> {
  const result: Record<string, [number, number]> = {}
  for (const item of positions) {
    result[item.id] = [Math.round(item.x * 100) / 100, Math.round(item.y * 100) / 100]
  }
  return result
}
