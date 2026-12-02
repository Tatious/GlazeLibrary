/**
 * One description of a catalog's search, sort and filters, rendered by every
 * toolbar layout (`CatalogToolbar`), so a layout can be swapped without
 * touching the pages and every function stays available in each.
 */

import type { ReactNode } from "react";
import type { Glaze } from "../../types/models";

export interface FacetOption {
  value: string;
  label: string;
  /** A shorter label where space is tight (the sidebar's tiles). */
  short?: string;
  icon?: ReactNode;
}

/** One of several (ownership, brand). */
export interface ChoiceFacet {
  kind: "choice";
  id: string;
  label: string;
  value: string;
  options: FacetOption[];
  /** The value that filters nothing ("all"). */
  neutral: string;
  /** The page's default (Glazes and Combinations start on Owned). */
  initial: string;
  onChange: (value: string) => void;
}

/** On or off (Favorites, Official). */
export interface ToggleFacet {
  kind: "toggle";
  id: string;
  label: string;
  icon?: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
}

/** Any of many (tags). */
export interface TagsFacet {
  kind: "tags";
  id: string;
  label: string;
  available: string[];
  selected: string[];
  onChange: (tags: string[]) => void;
}

/** A glaze in one position (the top glaze, the base glaze). */
export interface GlazeFacet {
  kind: "glaze";
  id: string;
  label: string;
  /** Names the active chip: "Top: PC-45 Dark Green". */
  chipPrefix: string;
  value: string | null;
  glazes: Glaze[] | undefined;
  onChange: (glazeId: string | null) => void;
}

export type CatalogFacet = ChoiceFacet | ToggleFacet | TagsFacet | GlazeFacet;

export interface SortOption {
  value: string;
  label: string;
  icon?: ReactNode;
}

export interface CatalogSort {
  /** Accessible name only; the trigger shows the current order. */
  label: string;
  value: string;
  options: SortOption[];
  onChange: (value: string) => void;
}

export const tagLabel = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);

export interface ActiveFilter {
  key: string;
  label: string;
  remove: () => void;
}

/** Every filter that narrows the results, as a removable chip. */
export function activeFilters(facets: CatalogFacet[]): ActiveFilter[] {
  return facets.flatMap((facet): ActiveFilter[] => {
    switch (facet.kind) {
      case "choice": {
        if (facet.value === facet.neutral) return [];
        const option = facet.options.find((o) => o.value === facet.value);
        return [{ key: facet.id, label: option?.label ?? facet.value, remove: () => facet.onChange(facet.neutral) }];
      }
      case "toggle":
        return facet.on ? [{ key: facet.id, label: facet.label, remove: () => facet.onChange(false) }] : [];
      case "tags":
        return facet.selected.map((tag) => ({
          key: `${facet.id}:${tag}`,
          label: tagLabel(tag),
          remove: () => facet.onChange(facet.selected.filter((t) => t !== tag)),
        }));
      case "glaze": {
        if (!facet.value) return [];
        const name = facet.glazes?.find((g) => g.id === facet.value)?.displayName ?? facet.value;
        return [{ key: facet.id, label: `${facet.chipPrefix}: ${name}`, remove: () => facet.onChange(null) }];
      }
    }
  });
}

/** How many filters differ from the page's defaults (the Filters badge). */
export function changedFromDefaults(facets: CatalogFacet[]): number {
  return facets.reduce((count, facet) => {
    switch (facet.kind) {
      case "choice":
        return count + (facet.value !== facet.initial ? 1 : 0);
      case "toggle":
        return count + (facet.on ? 1 : 0);
      case "tags":
        return count + (facet.selected.length ? 1 : 0);
      case "glaze":
        return count + (facet.value ? 1 : 0);
    }
  }, 0);
}
