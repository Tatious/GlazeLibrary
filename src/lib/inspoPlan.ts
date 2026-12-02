/**
 * Glaze inspo → glaze plan: turning a saved inspo item into a plan row,
 * counting how often it is already planned, and undoing an add. Pure, so
 * the piece page and the unit tests share one definition.
 */

import type { CollectionItem, PieceGlaze } from "../types/models";
import { DEFAULT_COATS, sameLayerGlazes } from "./comboLayers.ts";

/** Just what's needed from the catalog to build a row. */
export interface InspoCatalog {
  glazes: Record<string, unknown>;
  combos: Record<string, { layers: readonly { glazeId: string }[] }>;
}

/**
 * A glaze becomes a single-glaze row; a combination a layered row with every
 * layer in the same order (base first), two coats each. Null when the item
 * is no longer in the catalog.
 */
export function planEntryForInspo(item: CollectionItem, catalog: InspoCatalog): PieceGlaze | null {
  if (item.type === "glaze") {
    return catalog.glazes[item.id] ? { layers: [{ glazeId: item.id, coats: DEFAULT_COATS }] } : null;
  }
  const combo = catalog.combos[item.id];
  if (!combo || combo.layers.length === 0) return null;
  return { layers: combo.layers.map((layer) => ({ glazeId: layer.glazeId, coats: DEFAULT_COATS })) };
}

/** Same glazes in the same layers, in order (zone, coats and notes don't matter). */
export function isSamePlanEntry(a: PieceGlaze, b: PieceGlaze): boolean {
  return sameLayerGlazes(a.layers, b.layers);
}

/**
 * How many planned rows use these glazes. The same glaze can be planned more
 * than once (inside and outside, or as the base of a layering), so this is
 * only shown, never used to block an add.
 */
export function planCountOf(glazes: PieceGlaze[], entry: PieceGlaze): number {
  return glazes.filter((row) => isSamePlanEntry(row, entry)).length;
}

const sameRow = (a: PieceGlaze, b: PieceGlaze) =>
  isSamePlanEntry(a, b) &&
  (a.label ?? "") === (b.label ?? "") &&
  a.layers.every((layer, i) => (layer.coats ?? 0) === (b.layers[i].coats ?? 0)) &&
  (a.notes ?? "") === (b.notes ?? "");

/**
 * The plan without a row added at `index`, for Undo after later edits. With
 * the same glaze planned more than once, only a row still exactly as added
 * is removed: the one at `index`, otherwise the last such row; failing that,
 * the row at `index` if it still uses those glazes. A row someone has since
 * given a zone, notes or other coats elsewhere is never taken instead.
 * Unchanged when the row is gone.
 */
export function withoutAddedEntry(glazes: PieceGlaze[], entry: PieceGlaze, index: number): PieceGlaze[] {
  let at = glazes[index] && sameRow(glazes[index], entry) ? index : -1;
  if (at < 0) {
    for (let i = glazes.length - 1; i >= 0; i--) {
      if (sameRow(glazes[i], entry)) {
        at = i;
        break;
      }
    }
  }
  if (at < 0 && glazes[index] && isSamePlanEntry(glazes[index], entry)) at = index;
  return at < 0 ? glazes : glazes.filter((_, i) => i !== at);
}
