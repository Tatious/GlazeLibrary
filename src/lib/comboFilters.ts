/**
 * Which combinations a set of filters keeps. Pure, so the catalog hook and
 * the unit tests share one definition. Every layer counts: search matches any
 * layer's name, tags come from every layer's glaze, and "owned" needs every
 * layer's glaze in the studio. Top means the last layer applied; bottom
 * (the base) the first.
 */

import type { CombinationFilters, GlazeCombination } from "../types/models";
import { baseLayer, comboName, ownsEveryLayer, topLayer } from "./comboLayers.ts";

export interface FilterContext {
  glazeTags: Map<string, string[]>;
  isOwned: (glazeId: string) => boolean;
  favoriteIds: readonly string[];
}

export function matchesCombinationFilters(
  combo: GlazeCombination,
  filters: CombinationFilters,
  context: FilterContext,
): boolean {
  if (filters.search) {
    const search = filters.search.toLowerCase();
    const allTags = [...(combo.tags || []), ...(combo.ai?.tags || [])];
    const matchesSearch =
      (combo.displayName || "").toLowerCase().includes(search) ||
      comboName(combo).toLowerCase().includes(search) ||
      combo.layers.some(
        (layer) =>
          layer.displayName.toLowerCase().includes(search) ||
          (layer.code ?? "").toLowerCase().includes(search),
      ) ||
      allTags.some((t) => t.toLowerCase().includes(search)) ||
      combo.ai?.finish?.toLowerCase().includes(search) ||
      combo.ai?.style?.toLowerCase().includes(search) ||
      combo.ai?.clayBody?.toLowerCase().includes(search);
    if (!matchesSearch) return false;
  }

  if (filters.topGlazeId && topLayer(combo)?.glazeId !== filters.topGlazeId) return false;
  if (filters.bottomGlazeId && baseLayer(combo)?.glazeId !== filters.bottomGlazeId) return false;

  if (filters.cone && !combo.entries?.some((e) => e.cone === filters.cone)) return false;

  // Tags (any match): every layer's glaze tags, entry tags and AI tags.
  if (filters.tags && filters.tags.length > 0) {
    const combined = [
      ...combo.layers.flatMap((layer) => context.glazeTags.get(layer.glazeId) || []),
      ...(combo.entries?.flatMap((e) => e.tags || []) || []),
      ...(combo.ai?.tags || []),
      ...(combo.ai?.colors || []),
      ...(combo.ai?.effects || []),
      combo.ai?.finish,
      combo.ai?.style,
    ]
      .filter(Boolean)
      .map((tag) => (tag as string).toLowerCase());
    if (!filters.tags.some((t) => combined.includes(t.toLowerCase()))) return false;
  }

  if (filters.source && combo.source !== filters.source) return false;

  if (filters.onlyOfficial && !(combo.entries?.some((e) => e.isOfficial) ?? false)) return false;

  // "owned": the studio has every layer's glaze; "unowned": at least one is missing.
  if (filters.ownership) {
    const ownsAll = ownsEveryLayer(combo, context.isOwned);
    if (filters.ownership === "owned" && !ownsAll) return false;
    if (filters.ownership === "unowned" && ownsAll) return false;
  }

  if (filters.onlyFavorite && !context.favoriteIds.includes(combo.id)) return false;

  return true;
}
