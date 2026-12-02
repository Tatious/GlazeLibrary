/**
 * Layered glaze combinations on the client: an ordered list of layers, each a
 * glaze plus its coats. Mirrors server/lib/comboLayers.js (keep the identity
 * rules in sync; tests/unit/combo-layers.test.mjs checks both).
 *
 * Order is the order of application: `layers[0]` goes on first (the base),
 * the last layer goes on last (the top). Names read top first
 * ("A 2× over B 2× over C 1×"), and so do combination ids.
 */

import type {
  CombinationEntry,
  GlazeCombination,
  GlazeLayer,
  PieceGlaze,
  PlanLayer,
} from "../types/models";

/** The most layers one combination or plan row can have. */
export const MAX_LAYERS = 4;
export const DEFAULT_COATS = 2;
/** Coats offered by the editors. */
export const COAT_CHOICES = [1, 2, 3, 4, 5] as const;

const OVER = "-over-";

/**
 * The combination id for glazes in application order (base first): top first,
 * with the top glaze's brand prefix dropped from the layers under it when
 * they share it. `["amaco-c-47", "amaco-c-01"]` → `"amaco-c-01-over-c-47"`.
 * A single glaze is its own id.
 */
export function comboIdForGlazes(glazeIds: readonly string[]): string {
  const ids = glazeIds.filter(Boolean);
  if (ids.length === 0) return "";
  const [top, ...under] = [...ids].reverse();
  if (under.length === 0) return top;
  const brand = top.match(/^(\w+)-/)?.[1] ?? null;
  const parts = under.map((id) => (brand && id.startsWith(`${brand}-`) ? id.slice(brand.length + 1) : id));
  return [top, ...parts].join(OVER);
}

/**
 * Old clients built ids from full glaze ids ("amaco-c-01-over-amaco-c-47");
 * fold the repeated brand away so both spellings name one combination, and
 * old links keep resolving.
 */
export function normalizeComboId(id: string): string {
  if (!id.includes(OVER)) return id;
  const [top, ...under] = id.split(OVER);
  const brand = top.match(/^(\w+)-/)?.[1];
  if (!brand) return id;
  return [top, ...under.map((part) => (part.startsWith(`${brand}-`) ? part.slice(brand.length + 1) : part))].join(OVER);
}

// ---------------------------------------------------------------------------
// Catalog combinations
// ---------------------------------------------------------------------------

type LegacyCombination = Omit<GlazeCombination, "layers"> & { layers?: GlazeLayer[] };
type LegacyEntry = Omit<CombinationEntry, "coats"> & { coats?: (number | null)[] };

/**
 * A combination with `layers` filled in from the legacy top/bottom pair, and
 * each entry's `coats` aligned with those layers. Safe to call twice.
 */
export function normalizeCombination(raw: LegacyCombination): GlazeCombination {
  const layers =
    raw.layers && raw.layers.length
      ? raw.layers
      : ([raw.bottomGlaze, raw.topGlaze].filter(Boolean) as GlazeLayer[]);
  const entries = (raw.entries ?? []).map((entry) => normalizeEntry(entry as LegacyEntry, layers.length));
  return { ...raw, layers, entries };
}

function normalizeEntry(entry: LegacyEntry, layerCount: number): CombinationEntry {
  if (Array.isArray(entry.coats) && entry.coats.length === layerCount) return entry as CombinationEntry;
  const coats: (number | null)[] = Array.from({ length: layerCount }, () => null);
  if (layerCount >= 1) coats[layerCount - 1] = entry.topCoats ?? null;
  if (layerCount >= 2) coats[0] = entry.bottomCoats ?? null;
  return { ...entry, coats };
}

/** The layer on top (applied last). */
export function topLayer(combo: Pick<GlazeCombination, "layers">): GlazeLayer | undefined {
  return combo.layers[combo.layers.length - 1];
}

/** The first layer applied. */
export function baseLayer(combo: Pick<GlazeCombination, "layers">): GlazeLayer | undefined {
  return combo.layers[0];
}

/** Every glaze id in application order. */
export function comboGlazeIds(combo: Pick<GlazeCombination, "layers">): string[] {
  return combo.layers.map((layer) => layer.glazeId);
}

/** Whether every layer's glaze is owned. */
export function ownsEveryLayer(
  combo: Pick<GlazeCombination, "layers">,
  owned: (glazeId: string) => boolean,
): boolean {
  return combo.layers.length > 0 && combo.layers.every((layer) => owned(layer.glazeId));
}

/** Where a glaze sits in a combination: on top, under another layer, or not at all. */
export function glazePosition(combo: Pick<GlazeCombination, "layers">, glazeId: string) {
  const index = combo.layers.findIndex((layer) => layer.glazeId === glazeId);
  const top = topLayer(combo)?.glazeId === glazeId;
  const under = combo.layers.slice(0, -1).some((layer) => layer.glazeId === glazeId);
  return { index, top, under, inCombo: index >= 0 };
}

/**
 * Combinations you can make first, then ones with a community photo, keeping
 * the incoming order otherwise. Used by a glaze's preview and its See all page,
 * so both list the same combinations in the same order.
 */
export function sortMakeableFirst<T extends Pick<GlazeCombination, "layers" | "entries">>(
  combos: readonly T[],
  owned: (glazeId: string) => boolean,
): T[] {
  const rank = (combo: T) =>
    (ownsEveryLayer(combo, owned) ? 0 : 2) +
    (combo.entries.some((entry) => !entry.isOfficial && entry.photos.length > 0) ? 0 : 1);
  return combos
    .map((combo, index) => ({ combo, index, rank: rank(combo) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ combo }) => combo);
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export interface LayerName {
  name: string;
  coats?: number | null;
}

/** "3×", or "" when the coats aren't known. */
export function coatsLabel(coats: number | null | undefined): string {
  return coats ? `${coats}×` : "";
}

/**
 * Layers named top first: "A 2× over B 2× over C 1×". Takes layers in
 * application order. Coats are left out when unknown.
 */
export function layersText(layers: readonly LayerName[]): string {
  return [...layers]
    .reverse()
    .map((layer) => [layer.name, coatsLabel(layer.coats)].filter(Boolean).join(" "))
    .join(" over ");
}

/** The combination's name without coats: "A over B over C". */
export function comboName(combo: Pick<GlazeCombination, "layers" | "displayName">): string {
  if (combo.layers.length) return layersText(combo.layers.map((layer) => ({ name: layer.displayName })));
  return combo.displayName ?? "";
}

/** A ticket's second line: "over" the layers under the top one ("over B over C"). */
export function comboOverLine(combo: Pick<GlazeCombination, "layers">): string {
  const under = combo.layers.slice(0, -1);
  return under.length ? `over ${comboName({ layers: under })}` : "";
}

/**
 * A glaze's place in a combination, named by the other layers: "over B" when
 * it's on top (the layers under it), else "under A" (the layers over it).
 */
export function relativeLayers(combo: Pick<GlazeCombination, "layers">, glazeId: string): string {
  const index = combo.layers.findIndex((layer) => layer.glazeId === glazeId);
  if (index < 0) return comboName(combo);
  if (index === combo.layers.length - 1) return comboOverLine(combo);
  return `under ${comboName({ layers: combo.layers.slice(index + 1) })}`;
}

/** One entry's coats per layer (application order), unknown as null. A fresh array the caller may reorder. */
export function entryCoats(entry: CombinationEntry | undefined, layerCount: number): (number | null)[] {
  if (!entry) return Array.from({ length: layerCount }, () => null);
  return [...normalizeEntry(entry as LegacyEntry, layerCount).coats];
}

/** "2× / 1× / 3×": one entry's coats read top first, like the name; "" when none are known. */
export function coatsTopFirstText(entry: CombinationEntry | undefined, layerCount: number): string {
  const coats = entryCoats(entry, layerCount).reverse();
  return coats.some(Boolean) ? coats.map((n) => `${n ?? "?"}×`).join(" / ") : "";
}

// ---------------------------------------------------------------------------
// Uploads (shared results)
// ---------------------------------------------------------------------------

export interface UploadLayerFields {
  layers?: { glazeId: string | null; coats?: number | null }[];
  topGlazeId: string | null;
  bottomGlazeId: string | null;
  topCoats?: number | null;
  bottomCoats?: number | null;
}

/**
 * An upload's layers in application order, from `layers`, or the legacy
 * pair a server from before N-layer combos sends (no bottom = one glaze).
 */
export function uploadLayers(upload: UploadLayerFields): { glazeId: string; coats: number | null }[] {
  if (upload.layers?.length) {
    return upload.layers.map((layer) => ({ glazeId: layer.glazeId || "", coats: layer.coats ?? null }));
  }
  if (!upload.bottomGlazeId) {
    return upload.topGlazeId ? [{ glazeId: upload.topGlazeId, coats: upload.topCoats ?? null }] : [];
  }
  return [
    { glazeId: upload.bottomGlazeId, coats: upload.bottomCoats ?? null },
    { glazeId: upload.topGlazeId || "", coats: upload.topCoats ?? null },
  ];
}

// ---------------------------------------------------------------------------
// Piece glaze plan rows
// ---------------------------------------------------------------------------

type LegacyPlanRow = Partial<PieceGlaze> & {
  glazeId?: string;
  coats?: number;
  overGlazeId?: string;
  overCoats?: number;
};

/** A plan row's layers, from `layers` or the legacy glazeId/overGlazeId pair. */
export function planRowLayers(row: LegacyPlanRow): PlanLayer[] {
  if (Array.isArray(row.layers) && row.layers.length) {
    return row.layers.map((layer) => ({
      glazeId: layer.glazeId,
      ...(layer.coats != null && { coats: layer.coats }),
    }));
  }
  const layers: PlanLayer[] = [];
  if (row.glazeId) layers.push({ glazeId: row.glazeId, ...(row.coats != null && { coats: row.coats }) });
  if (row.overGlazeId) layers.push({ glazeId: row.overGlazeId, ...(row.overCoats != null && { coats: row.overCoats }) });
  return layers;
}

/** A plan row in the current shape: zone, layers, notes (legacy fields dropped). */
export function normalizePlanRow(row: LegacyPlanRow): PieceGlaze {
  return {
    ...(row.label && { label: row.label }),
    layers: planRowLayers(row),
    ...(row.notes != null && row.notes !== "" && { notes: row.notes }),
  };
}

/** Same glazes in the same order: the identity of a layering. */
export function sameLayerGlazes(a: readonly { glazeId: string }[], b: readonly { glazeId: string }[]): boolean {
  return a.length === b.length && a.every((layer, i) => layer.glazeId === b[i].glazeId);
}

/** The combination id a plan row would publish under (or its glaze for one layer). */
export function planRowComboId(row: PieceGlaze): string {
  return comboIdForGlazes(row.layers.map((layer) => layer.glazeId));
}

// ---------------------------------------------------------------------------
// Links: /upload?layers=… (and the old ?top=&bottom= / ?single=1 forms)
// ---------------------------------------------------------------------------

/**
 * `layers=base*2,middle*1,top*2` in application order; `*coats` is optional.
 * Glaze ids never contain `,` or `*`.
 */
export function layersToParam(layers: readonly PlanLayer[]): string {
  return layers.map((layer) => (layer.coats ? `${layer.glazeId}*${layer.coats}` : layer.glazeId)).join(",");
}

/**
 * The layers a share link prefills, base first. Reads the current `layers`
 * param, and the older `top`/`bottom` (layered) and `top`/`single=1` forms.
 * Caps at MAX_LAYERS; empty when the link names no glaze.
 */
export function layersFromParams(params: URLSearchParams): PlanLayer[] {
  const list = params.get("layers");
  if (list) {
    return list
      .split(",")
      .map((part) => {
        const [glazeId, coatsText] = part.trim().split("*");
        const coats = coatsText ? parseInt(coatsText, 10) : NaN;
        return { glazeId, ...(Number.isInteger(coats) && coats > 0 && { coats }) };
      })
      .filter((layer) => layer.glazeId)
      .slice(0, MAX_LAYERS);
  }
  const top = params.get("top") || "";
  const bottom = params.get("bottom") || "";
  if (params.get("single") === "1") return top ? [{ glazeId: top }] : [];
  if (!top && !bottom) return [];
  // The old layered form: whichever of the pair is missing stays to be chosen.
  return [{ glazeId: bottom }, { glazeId: top }];
}
