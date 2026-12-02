/**
 * Where a piece's glaze plan row is (or would be) shared: the prefilled
 * Share results address, and the published result once there is one. Used by
 * the plan rows and by the Fired step's "Share result" action.
 */

import type { PieceGlaze, PotteryPiece } from "../types/models";
import { layersToParam, planRowComboId } from "./comboLayers.ts";

export interface PlanPublish {
  /** /upload?layers=base*2,top*2&piece=… (one layer: a single glaze). */
  shareHref: string;
  /** The newest published result for this row, if any. */
  publishedHref: string | null;
}

export function planPublish(piece: PotteryPiece, row: PieceGlaze): PlanPublish {
  const isCombo = row.layers.length > 1;
  const rowComboId = planRowComboId(row);
  // Last match wins so the link always points at the newest result when a
  // plan row has been published more than once.
  const published = [...(piece.publishedEntries || [])]
    .reverse()
    .find((entry) => entry.comboId === rowComboId);
  const publishedHref = published
    ? isCombo
      ? `/combination/${published.comboId}?entry=${published.entryId}`
      : `/glaze/${row.layers[0]?.glazeId}?entry=${published.entryId}`
    : null;
  const params = new URLSearchParams();
  params.set("layers", layersToParam(row.layers));
  params.set("piece", piece.id);
  return { shareHref: `/upload?${params.toString()}`, publishedHref };
}
