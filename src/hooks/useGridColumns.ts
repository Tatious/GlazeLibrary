/**
 * `useGridColumns`: column count for virtualized card grids.
 *
 * Tiers are em media queries, like the design system's breakpoints, so a
 * larger default text size switches columns at the same text-to-space ratio
 * as the shell does (200 % text at 1280 px is a phone layout, not 5 columns).
 * `compact` < 45em (the system's 720 px) and `wide` ≥ 68.75em (1100 px) are
 * the shell's own steps; `xs` 30em, `xl` 80em and `2xl` 96em add density on
 * either side.
 *
 * The `cols` map is keyed by tier; missing width tiers fall back to the
 * next-smaller defined width tier, then `base`. `xsl` (a short, landscape
 * phone: max-height 30em) is its own bucket, checked first, and never a
 * fallback for a width tier.
 */

import { useEffect, useState } from "react";

export type Tier = "base" | "xsl" | "xs" | "medium" | "wide" | "xl" | "2xl";

export type ColumnMap = Partial<Record<Tier, number>> & { base: number };

type WidthTier = Exclude<Tier, "base" | "xsl">;

/** Combination grids; matches `.gl-card-grid` in cards.css. */
export const COMBINATION_COLUMNS: ColumnMap = { base: 2, xsl: 4, medium: 3, wide: 4, xl: 5 };

const WIDTH_QUERIES: Array<[WidthTier, string]> = [
  ["2xl", "(min-width: 96em)"],
  ["xl", "(min-width: 80em)"],
  ["wide", "(min-width: 68.75em)"],
  ["medium", "(min-width: 45em)"],
  ["xs", "(min-width: 30em)"],
];

const SHORT_QUERY = "(max-height: 30em)";

const ORDER: WidthTier[] = WIDTH_QUERIES.map(([tier]) => tier);

export function resolveColumns(
  cols: ColumnMap,
  matches: (query: string) => boolean,
): number {
  if (cols.xsl !== undefined && matches(SHORT_QUERY)) return cols.xsl;
  const hit = WIDTH_QUERIES.find(([, query]) => matches(query));
  if (!hit) return cols.base;
  for (let i = ORDER.indexOf(hit[0]); i < ORDER.length; i++) {
    const value = cols[ORDER[i]];
    if (value !== undefined) return value;
  }
  return cols.base;
}

function compute(cols: ColumnMap): number {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return cols.base;
  }
  return resolveColumns(cols, (query) => window.matchMedia(query).matches);
}

export function useGridColumns(cols: ColumnMap): number {
  const [count, setCount] = useState(() => compute(cols));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const lists = [SHORT_QUERY, ...WIDTH_QUERIES.map(([, query]) => query)].map(
      (query) => window.matchMedia(query),
    );
    const onChange = () => setCount(compute(cols));
    lists.forEach((list) => list.addEventListener("change", onChange));
    onChange();
    return () => lists.forEach((list) => list.removeEventListener("change", onChange));
    // The cols map is a module constant at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return count;
}
