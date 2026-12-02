/**
 * Copying a collection's picks into a piece's inspo: shared by the piece's
 * "Import collection" and the collection's "Add to a piece…" / "New piece
 * from these…" (glaze-flows-09). Keeps the order, skips what's already there.
 */

import type { CollectionItem } from "../types/models";

export function mergeLikes(
  current: readonly CollectionItem[],
  incoming: readonly Pick<CollectionItem, "type" | "id">[],
  now = new Date().toISOString(),
): { likes: CollectionItem[]; added: number } {
  const seen = new Set(current.map((item) => `${item.type}:${item.id}`));
  const toAdd: CollectionItem[] = [];
  for (const item of incoming) {
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    toAdd.push({ type: item.type, id: item.id, likedAt: now });
  }
  return { likes: [...current, ...toAdd], added: toAdd.length };
}
