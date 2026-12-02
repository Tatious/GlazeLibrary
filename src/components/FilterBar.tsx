/**
 * Filter header of the Combinations catalog: describes its search and
 * filters (ownership, Favorites, Official, tags, top and base glaze) for the
 * shared `CatalogToolbar`, which lays them out. Top means the last layer
 * applied; base the first.
 */

import { useEffect, useState, type ReactNode } from "react";
import { FavoriteIcon, VerifiedIcon } from "@tatious/icons";
import type { CombinationFilters } from "../types/models";
import { useGlazes, useGlazeTags } from "../hooks/useGlazeData";
import { useAuth } from "../hooks/useAuth";
import { CatalogToolbar } from "./filters/CatalogToolbar";
import type { CatalogFacet } from "./filters/catalogModel";

export type CombinationsOwnershipFilter = "all" | "owned" | "unowned";

const OWNERSHIP_OPTIONS = [
  { value: "all", label: "All" },
  { value: "owned", label: "Owned" },
  { value: "unowned", label: "Unowned" },
];

interface FilterBarProps {
  filters: CombinationFilters;
  onFiltersChange: (filters: CombinationFilters) => void;
  resultCount: number;
  totalCount: number;
  /** The results (the facet sidebar layout sits beside them). */
  children: ReactNode;
}

export function FilterBar({ filters, onFiltersChange, resultCount, totalCount, children }: FilterBarProps) {
  const { data: glazes } = useGlazes();
  const tags = useGlazeTags();
  // Favorites are per-user — hide the filter for signed-out visitors.
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState(filters.search || "");

  // Sync searchInput when filters.search changes externally (e.g., back navigation)
  useEffect(() => {
    setSearchInput(filters.search || "");
  }, [filters.search]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== (filters.search || "")) {
        onFiltersChange({ ...filters, search: searchInput || undefined });
      }
    }, 300);
    return () => clearTimeout(timer);
    // Debounce intentionally keyed on searchInput only; including `filters`/
    // `onFiltersChange` would reset the timer on unrelated filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const set = (patch: Partial<CombinationFilters>) => onFiltersChange({ ...filters, ...patch });

  const facets: CatalogFacet[] = [
    {
      kind: "choice",
      id: "ownership",
      label: "Ownership",
      value: filters.ownership ?? "all",
      neutral: "all",
      initial: "owned",
      options: OWNERSHIP_OPTIONS,
      onChange: (value) =>
        set({ ownership: value === "all" ? undefined : (value as "owned" | "unowned") }),
    },
    ...(user
      ? [
          {
            kind: "toggle" as const,
            id: "favorites",
            label: "Favorites",
            icon: <FavoriteIcon aria-hidden="true" size={16} />,
            on: !!filters.onlyFavorite,
            onChange: (on: boolean) => set({ onlyFavorite: on || undefined }),
          },
        ]
      : []),
    {
      kind: "toggle",
      id: "official",
      label: "Official",
      icon: <VerifiedIcon aria-hidden="true" size={16} />,
      on: !!filters.onlyOfficial,
      onChange: (on) => set({ onlyOfficial: on || undefined }),
    },
    {
      kind: "glaze",
      id: "top",
      label: "Top glaze",
      chipPrefix: "Top",
      value: filters.topGlazeId ?? null,
      glazes,
      onChange: (glazeId) => set({ topGlazeId: glazeId ?? undefined }),
    },
    {
      kind: "glaze",
      id: "base",
      label: "Base glaze",
      chipPrefix: "Base",
      value: filters.bottomGlazeId ?? null,
      glazes,
      onChange: (glazeId) => set({ bottomGlazeId: glazeId ?? undefined }),
    },
    {
      kind: "tags",
      id: "tags",
      label: "Tags",
      available: tags,
      selected: filters.tags ?? [],
      onChange: (next) => set({ tags: next.length > 0 ? next : undefined }),
    },
  ];

  return (
    <CatalogToolbar
      label="Filter combinations"
      noun={["combination", "combinations"]}
      search={{ value: searchInput, onChange: setSearchInput, label: "Search combinations" }}
      facets={facets}
      resultCount={resultCount}
      totalCount={totalCount}
      // Back to the default surface: owned-only, nothing else (search stays).
      onReset={() => onFiltersChange({ ownership: "owned", search: filters.search })}
    >
      {children}
    </CatalogToolbar>
  );
}
