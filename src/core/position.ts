type Positioned = { id: string; position: number };

export const byPosition = (a: Positioned, b: Positioned) =>
  a.position - b.position || a.id.localeCompare(b.id);

export const nextPosition = (items: Positioned[]) =>
  Math.max(0, ...items.map((item) => item.position)) + 1;

/**
 * The position that moves an item one step, or null at either end. It lands
 * between two neighbours, so only the moved item has to be saved.
 */
export function stepPosition(
  items: Positioned[],
  id: string,
  step: -1 | 1,
): number | null {
  const sorted = items.toSorted(byPosition);
  const index = sorted.findIndex((item) => item.id === id);
  const near = sorted[index + step];
  if (index < 0 || !near) return null;
  const far = sorted[index + step * 2];
  return far ? (near.position + far.position) / 2 : near.position + step;
}
