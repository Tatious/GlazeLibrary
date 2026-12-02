/** Filter vocabulary shared by the Glazes and Shop toolbars. */

export type GlazesBrandFilter = "all" | "amaco" | "mayco" | "sps";
export type GlazesOwnershipFilter = "all" | "owned" | "unowned";

/** The Glazes page's defaults; the phone Filters badge counts what differs. */
export const GLAZE_FILTER_DEFAULTS: {
  ownership: GlazesOwnershipFilter;
  brand: GlazesBrandFilter;
} = { ownership: "owned", brand: "all" };

export const BRAND_OPTIONS = [
  { value: "all", label: "All brands" },
  { value: "amaco", label: "AMACO" },
  { value: "mayco", label: "Mayco" },
  { value: "sps", label: "SPS" },
] as const;

/** Brand filter match on the glaze's `brand` field (case-insensitive). */
export function matchesBrand(brand: string | undefined, filter: GlazesBrandFilter) {
  if (filter === "all") return true;
  const value = brand?.toLowerCase() || "";
  if (filter === "sps") return value.includes("seattle");
  return value === filter;
}

export type GlazesSortOption = "name" | "code" | "combinations";

/**
 * Every order as one choice, so the sort picker's trigger shows the current
 * one ("Name A–Z"); no separate direction toggle or "Sort" label.
 */
export const GLAZE_SORT_OPTIONS: { value: string; label: string; asc: boolean }[] = [
  { value: "name-asc", label: "Name A–Z", asc: true },
  { value: "name-desc", label: "Name Z–A", asc: false },
  { value: "code-asc", label: "Code A–Z", asc: true },
  { value: "code-desc", label: "Code Z–A", asc: false },
  { value: "combinations-desc", label: "Most combos", asc: false },
  { value: "combinations-asc", label: "Fewest combos", asc: true },
];

export function glazeSortValue(sortBy: GlazesSortOption, sortAsc: boolean): string {
  return `${sortBy}-${sortAsc ? "asc" : "desc"}`;
}

export function parseGlazeSort(value: string): { sortBy: GlazesSortOption; sortAsc: boolean } {
  const [key, direction] = value.split("-");
  const sortBy: GlazesSortOption = key === "code" || key === "combinations" ? key : "name";
  return { sortBy, sortAsc: direction !== "desc" };
}
