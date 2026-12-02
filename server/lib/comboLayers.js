/**
 * Layered glaze combinations: an ordered list of layers, each a glaze plus
 * its coats. Mirrored on the client in src/lib/comboLayers.ts (keep the
 * identity rules in sync; tests/unit/combo-layers.test.mjs checks both).
 *
 * Order is the order of application: `layers[0]` goes on first (the base),
 * the last layer goes on last (the top). Display reads top first
 * ("A over B over C"), so the combination id does too.
 *
 * Two layers stay the common case and keep their old ids, upload columns
 * (`top_*` = last layer, `bottom_*` = first layer) and plan fields
 * (`glazeId` = first layer, `overGlazeId` = second layer).
 */

import { randomUUID } from "crypto";

/** The most layers one combination or plan row can have. */
export const MAX_LAYERS = 4;
export const MIN_COATS = 1;
export const MAX_COATS = 10;
export const DEFAULT_COATS = 2;

const OVER = "-over-";

/**
 * The combination id for glazes in application order (base first). Reads top
 * first and drops the top glaze's brand prefix from the layers under it when
 * they share it, matching the scraped ids:
 *   ["amaco-c-47", "amaco-c-01"]               -> "amaco-c-01-over-c-47"
 *   ["amaco-c-47", "amaco-pc-20", "amaco-c-01"] -> "amaco-c-01-over-pc-20-over-c-47"
 * A single glaze is its own id.
 */
export function comboIdForGlazes(glazeIds) {
  const ids = (glazeIds || []).filter(Boolean);
  if (ids.length === 0) return `user-${randomUUID()}`;
  const [top, ...under] = [...ids].reverse();
  if (under.length === 0) return top;
  const brandMatch = top.match(/^(\w+)-/);
  const brand = brandMatch ? brandMatch[1] : null;
  const parts = under.map((id) =>
    brand && id.startsWith(`${brand}-`) ? id.slice(brand.length + 1) : id,
  );
  return [top, ...parts].join(OVER);
}

/** Legacy two-glaze form, kept for older callers. */
export function makeCombinationId(topGlazeId, bottomGlazeId) {
  if (!topGlazeId) return `user-${randomUUID()}`;
  return comboIdForGlazes(bottomGlazeId ? [bottomGlazeId, topGlazeId] : [topGlazeId]);
}

/**
 * Old clients built ids from the full glaze ids ("amaco-c-01-over-amaco-c-47");
 * fold the repeated brand away so both spellings name the same combination.
 */
export function normalizeComboId(id) {
  if (typeof id !== "string" || !id.includes(OVER)) return id;
  const [top, ...under] = id.split(OVER);
  const brandMatch = top.match(/^(\w+)-/);
  const brand = brandMatch ? brandMatch[1] : null;
  if (!brand) return id;
  return [top, ...under.map((part) => (part.startsWith(`${brand}-`) ? part.slice(brand.length + 1) : part))].join(OVER);
}

function toCoats(value) {
  if (value === undefined || value === null || value === "") return DEFAULT_COATS;
  const n = typeof value === "number" ? value : parseInt(String(value), 10);
  return Number.isInteger(n) ? n : NaN;
}

/**
 * Checks a layer list. Returns `{ layers }` (glaze ids trimmed, coats
 * defaulted to 2) or `{ error }` with a message for the person sharing.
 */
export function validateLayers(input, { allowEmptyGlaze = false } = {}) {
  if (!Array.isArray(input) || input.length === 0) {
    return { error: "Choose a glaze to share." };
  }
  if (input.length > MAX_LAYERS) {
    return { error: `A combination can have at most ${MAX_LAYERS} layers.` };
  }
  const layers = [];
  for (let i = 0; i < input.length; i++) {
    const raw = input[i] || {};
    const glazeId = typeof raw.glazeId === "string" ? raw.glazeId.trim() : "";
    if (!glazeId && !allowEmptyGlaze) {
      return { error: missingLayerMessage(i, input.length) };
    }
    const coats = toCoats(raw.coats);
    if (!Number.isInteger(coats) || coats < MIN_COATS || coats > MAX_COATS) {
      return { error: `Coats must be a whole number from ${MIN_COATS} to ${MAX_COATS}.` };
    }
    layers.push({ glazeId, coats });
  }
  return { layers };
}

/** "Choose the base glaze…", named the way the form names the layer. */
export function missingLayerMessage(index, count) {
  if (count === 1) return "Choose a glaze to share.";
  if (index === count - 1) return "Choose the top glaze to share.";
  if (index === 0) return "Choose the base glaze to share.";
  return `Choose the glaze for layer ${index + 1} to share.`;
}

/**
 * The layers an upload request describes. Current clients send `layers` (a
 * JSON array in application order); older ones send top/bottom fields, with
 * an empty bottom meaning a single glaze. Returns `{ layers }`, `{ error }`,
 * or `{ layers: null }` when the request says nothing about glazes (an edit
 * that keeps them).
 */
export function layersFromUploadBody(body = {}) {
  if (body.layers !== undefined && body.layers !== null && body.layers !== "") {
    let parsed = body.layers;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return { error: "Layers must be a list of glazes." };
      }
    }
    return validateLayers(parsed);
  }
  const { topGlazeId, bottomGlazeId, topCoats, bottomCoats } = body;
  if (topGlazeId === undefined && bottomGlazeId === undefined) return { layers: null };
  const flag = String(body.isSingleGlaze ?? "").toLowerCase();
  const single = flag === "true" || flag === "1";
  const layered = flag === "false" || flag === "0";
  if (!topGlazeId) {
    return { error: single ? "Choose a glaze to share." : "Choose the top glaze to share." };
  }
  if (layered && !bottomGlazeId) return { error: "Choose the bottom glaze to share." };
  const legacy = bottomGlazeId && !single
    ? [{ glazeId: bottomGlazeId, coats: bottomCoats }, { glazeId: topGlazeId, coats: topCoats }]
    : [{ glazeId: topGlazeId, coats: topCoats }];
  return validateLayers(legacy);
}

/**
 * An older (two-layer) client editing a 3+ layer result sends only its top
 * and bottom. When those are still the result's top and bottom glazes, keep
 * the middle layers it never showed and take just the new coats; otherwise
 * the edit really changes the glazes and stands as sent.
 */
export function keepHiddenUploadLayers(existing, sent, body = {}) {
  const sentLegacy = body.layers === undefined || body.layers === null || body.layers === "";
  if (!sentLegacy || !Array.isArray(existing) || existing.length <= 2 || sent?.length !== 2) {
    return sent;
  }
  const [base, top] = sent;
  const oldBase = existing[0];
  const oldTop = existing[existing.length - 1];
  if (base.glazeId !== oldBase.glazeId || top.glazeId !== oldTop.glazeId) return sent;
  return [{ ...oldBase, coats: base.coats }, ...existing.slice(1, -1), { ...oldTop, coats: top.coats }];
}

/** The legacy two-layer columns for a layer list (top = last, bottom = first). */
export function legacyUploadColumns(layers) {
  const list = layers || [];
  const top = list[list.length - 1];
  const bottom = list.length > 1 ? list[0] : null;
  return {
    topGlazeId: top?.glazeId || null,
    bottomGlazeId: bottom?.glazeId || null,
    topCoats: top?.coats ?? DEFAULT_COATS,
    bottomCoats: bottom?.coats ?? DEFAULT_COATS,
  };
}

/** Layers for a stored upload row: the new column, else the legacy columns. */
export function layersFromUploadRow(row) {
  if (row.layers_json) {
    try {
      const parsed = JSON.parse(row.layers_json);
      if (Array.isArray(parsed) && parsed.length) {
        return parsed.map((layer) => ({ glazeId: layer.glazeId ?? null, coats: layer.coats ?? DEFAULT_COATS }));
      }
    } catch {
      // Fall through to the legacy columns.
    }
  }
  if (!row.top_glaze_id && !row.bottom_glaze_id) return [];
  if (!row.bottom_glaze_id) return [{ glazeId: row.top_glaze_id, coats: row.top_coats ?? DEFAULT_COATS }];
  return [
    { glazeId: row.bottom_glaze_id, coats: row.bottom_coats ?? DEFAULT_COATS },
    { glazeId: row.top_glaze_id || null, coats: row.top_coats ?? DEFAULT_COATS },
  ];
}

// ---------------------------------------------------------------------------
// Piece glaze plan rows
// ---------------------------------------------------------------------------

/** A plan row's layers, from `layers` or the legacy glazeId/overGlazeId pair. */
export function planRowLayers(row) {
  if (!row || typeof row !== "object") return [];
  if (Array.isArray(row.layers) && row.layers.length) {
    return row.layers.map((layer) => ({
      glazeId: layer?.glazeId ?? "",
      ...(layer?.coats != null && { coats: layer.coats }),
    }));
  }
  const layers = [];
  if (row.glazeId) layers.push({ glazeId: row.glazeId, ...(row.coats != null && { coats: row.coats }) });
  if (row.overGlazeId) layers.push({ glazeId: row.overGlazeId, ...(row.overCoats != null && { coats: row.overCoats }) });
  return layers;
}

/**
 * The stored shape of a plan row: zone, layers and notes, plus the legacy
 * fields mirrored from the first two layers so an older client (a cached
 * PWA) still reads a 2-layer row exactly as before.
 */
export function normalizePlanRow(row) {
  const layers = planRowLayers(row);
  const [base, over] = layers;
  return {
    ...(row?.label && { label: row.label }),
    layers,
    ...(row?.notes != null && row.notes !== "" && { notes: row.notes }),
    glazeId: base?.glazeId ?? "",
    ...(base?.coats != null && { coats: base.coats }),
    ...(over && { overGlazeId: over.glazeId }),
    ...(over?.coats != null && { overCoats: over.coats }),
  };
}

const sameCoats = (a, b) => (a ?? null) === (b ?? null);

/**
 * The layers a plan row from the request means. Current clients send only
 * `layers`. An older client (the classic design, a cached PWA) reads and
 * writes the mirrored glazeId/overGlazeId pair, and either
 *   - sends the stored row back with that pair edited (e.g. its "swap") and
 *     the untouched `layers` beside it: the pair wins, over the first two
 *     layers, keeping any further ones; or
 *   - replaces the row with a fresh pair-only row: when it names the same
 *     first two glazes as the stored row at that index, that row's further
 *     layers (which the older client never showed) are kept.
 */
function requestedPlanLayers(row, previousRow) {
  const hasLegacy = row.glazeId !== undefined || row.overGlazeId !== undefined;
  const legacy = hasLegacy
    ? planRowLayers({ glazeId: row.glazeId, coats: row.coats, overGlazeId: row.overGlazeId, overCoats: row.overCoats })
    : [];
  if (Array.isArray(row.layers) && row.layers.length) {
    const layers = planRowLayers(row);
    if (!hasLegacy) return layers;
    const [base, over] = layers;
    const unchanged =
      (row.glazeId ?? "") === (base?.glazeId ?? "") &&
      sameCoats(row.coats, base?.coats) &&
      (row.overGlazeId ?? "") === (over?.glazeId ?? "") &&
      (!row.overGlazeId || sameCoats(row.overCoats, over?.coats));
    return unchanged ? layers : [...legacy, ...layers.slice(2)];
  }
  const previous = previousRow ? planRowLayers(previousRow) : [];
  if (
    legacy.length === 2 &&
    previous.length > 2 &&
    legacy[0].glazeId === previous[0].glazeId &&
    legacy[1].glazeId === previous[1].glazeId
  ) {
    return [...legacy, ...previous.slice(2)];
  }
  return legacy;
}

/**
 * Validates a whole plan from a request; `{ glazes }` normalized, or
 * `{ error }`. `previous` is the stored plan, for older clients' edits.
 */
export function validatePlan(glazes, previous = []) {
  if (!Array.isArray(glazes)) return { error: "The glaze plan must be a list." };
  const out = [];
  for (const [index, row] of glazes.entries()) {
    if (!row || typeof row !== "object") return { error: "Each plan row must be an object." };
    const previousRow = Array.isArray(previous) ? previous[index] : undefined;
    const { layers, error } = validateLayers(requestedPlanLayers(row, previousRow));
    if (error) return { error: error.replace(" to share", "") };
    out.push(normalizePlanRow({ ...row, layers }));
  }
  return { glazes: out };
}
