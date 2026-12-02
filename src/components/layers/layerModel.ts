/** Editor state and labels shared by the layer components and their callers. */

import { DEFAULT_COATS } from "../../lib/comboLayers";
import { randomId } from "../../utils/randomId";

export interface EditorLayer {
  /** Stable React key while reordering. */
  key: string;
  glazeId: string;
  coats: number;
}

export function editorLayer(glazeId = "", coats?: number | null): EditorLayer {
  return { key: randomId(), glazeId, coats: coats || DEFAULT_COATS };
}

/** The field label for a layer at `index` of `count` (application order). */
export function layerRole(index: number, count: number): string {
  if (count === 1) return "Glaze";
  if (index === 0) return "Base glaze";
  if (index === count - 1) return "Top glaze";
  return `Layer ${index + 1}`;
}

export type LayerKeyVariant = "A" | "B" | "C";
/** Shipped option of the hub's `layer-key` study (A: cascade). */
export const LAYER_KEY_VARIANT: LayerKeyVariant = "A";

export type LayerEditorVariant = "A" | "B" | "C";
/** Shipped option of the hub's `layer-editor` study (B: steps in application order). */
export const LAYER_EDITOR_VARIANT: LayerEditorVariant = "B";
