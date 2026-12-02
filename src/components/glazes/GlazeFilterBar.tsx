/**
 * Filter header of the Glazes page: describes its search, sort and filters
 * (ownership, brand, Favorites) for the shared `CatalogToolbar`, which lays
 * them out. Pure controlled UI: every value comes from the page (via
 * `useFilterStorage`).
 */

import type { ReactNode } from "react";
import { FavoriteIcon, SortAscendingIcon, SortDescendingIcon } from "@tatious/icons";
import { useAuth } from "../../hooks/useAuth";
import { CatalogToolbar } from "../filters/CatalogToolbar";
import type { CatalogFacet } from "../filters/catalogModel";
import {
  BRAND_OPTIONS,
  GLAZE_FILTER_DEFAULTS,
  GLAZE_SORT_OPTIONS,
  glazeSortValue,
  parseGlazeSort,
  type GlazesBrandFilter,
  type GlazesOwnershipFilter,
  type GlazesSortOption,
} from "./filterOptions";

export type { GlazesBrandFilter, GlazesOwnershipFilter, GlazesSortOption };

interface GlazeFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  ownershipFilter: GlazesOwnershipFilter;
  onOwnershipFilterChange: (value: GlazesOwnershipFilter) => void;
  showFavoritesOnly: boolean;
  onShowFavoritesOnlyChange: (value: boolean) => void;
  brandFilter: GlazesBrandFilter;
  onBrandFilterChange: (value: GlazesBrandFilter) => void;
  sortBy: GlazesSortOption;
  onSortByChange: (value: GlazesSortOption) => void;
  sortAsc: boolean;
  onSortAscChange: (value: boolean) => void;
  resultCount: number;
  totalCount: number;
  /** Puts every filter (and the sort) back to its default. */
  onReset: () => void;
  /** Phones: a page action that sits beside Filters (Select). */
  phoneAction?: ReactNode;
  /** The results (the facet sidebar layout sits beside them). */
  children: ReactNode;
}

const OWNERSHIP_OPTIONS = [
  { value: "all", label: "All" },
  { value: "owned", label: "Owned" },
  { value: "unowned", label: "Unowned" },
];

export function GlazeFilterBar({
  search,
  onSearchChange,
  ownershipFilter,
  onOwnershipFilterChange,
  showFavoritesOnly,
  onShowFavoritesOnlyChange,
  brandFilter,
  onBrandFilterChange,
  sortBy,
  onSortByChange,
  sortAsc,
  onSortAscChange,
  resultCount,
  totalCount,
  onReset,
  phoneAction,
  children,
}: GlazeFilterBarProps) {
  // Favorites are per-user — hide the filter for signed-out visitors.
  const { user } = useAuth();

  const facets: CatalogFacet[] = [
    {
      kind: "choice",
      id: "ownership",
      label: "Ownership",
      value: ownershipFilter,
      neutral: "all",
      initial: GLAZE_FILTER_DEFAULTS.ownership,
      options: OWNERSHIP_OPTIONS,
      onChange: (value) => onOwnershipFilterChange(value as GlazesOwnershipFilter),
    },
    {
      kind: "choice",
      id: "brand",
      label: "Brand",
      value: brandFilter,
      neutral: "all",
      initial: GLAZE_FILTER_DEFAULTS.brand,
      options: BRAND_OPTIONS.map((option) => ({ ...option, short: option.value === "all" ? "All" : option.label })),
      onChange: (value) => onBrandFilterChange(value as GlazesBrandFilter),
    },
    ...(user
      ? [
          {
            kind: "toggle" as const,
            id: "favorites",
            label: "Favorites",
            icon: <FavoriteIcon aria-hidden="true" size={16} />,
            on: showFavoritesOnly,
            onChange: onShowFavoritesOnlyChange,
          },
        ]
      : []),
  ];

  return (
    <CatalogToolbar
      label="Filter glazes"
      noun={["glaze", "glazes"]}
      search={{ value: search, onChange: onSearchChange, label: "Search glazes" }}
      sort={{
        label: "Sort glazes",
        value: glazeSortValue(sortBy, sortAsc),
        options: GLAZE_SORT_OPTIONS.map((option) => ({
          ...option,
          icon: option.asc ? (
            <SortAscendingIcon aria-hidden="true" size={16} />
          ) : (
            <SortDescendingIcon aria-hidden="true" size={16} />
          ),
        })),
        onChange: (value) => {
          const next = parseGlazeSort(value);
          onSortByChange(next.sortBy);
          onSortAscChange(next.sortAsc);
        },
      }}
      facets={facets}
      resultCount={resultCount}
      totalCount={totalCount}
      onReset={onReset}
      phoneAction={phoneAction}
    >
      {children}
    </CatalogToolbar>
  );
}
