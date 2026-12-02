/**
 * Explore Page
 * Helps users discover which glazes would be most valuable to add to their collection
 * by showing how many new combinations each unowned glaze would unlock
 */

import { useState, useMemo, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Button,
  ChoiceSelect,
  EmptyState,
  Facts,
  IconButton,
  PageHeader,
  Panel,
  SegmentedControl,
  Skeleton,
  TextField,
  useLoadingGate,
} from "@tatious/ui";
import { useGlazes, useCombinations, useMyGlazes } from "../hooks/useGlazeData";
import { useHistorySearch } from "../hooks/useHistorySearch";
import { PageLayout } from "../components/PageLayout";
import { ChevronDownIcon, SearchIcon } from "@tatious/icons";
import {
  BRAND_OPTIONS,
  GLAZE_SORT_OPTIONS,
  glazeSortValue,
  matchesBrand,
  parseGlazeSort,
  type GlazesBrandFilter,
  type GlazesSortOption,
} from "../components/glazes/filterOptions";
import type { Glaze, GlazeCombination } from "../types/models";
import { getPrimaryImage, prefixCdnUrl, splitSeries } from "../utils/glazeUtils";
import { relativeLayers } from "../lib/comboLayers";
import { springs, expandCollapse } from "../config/animations";
import { STORAGE_KEYS } from "../config/storageKeys";

// Get/save expanded glaze from sessionStorage
function getSavedExpandedGlaze(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.EXPLORE_EXPANDED_GLAZE);
  } catch {
    return null;
  }
}

function saveExpandedGlaze(glazeId: string | null): void {
  try {
    if (glazeId) {
      sessionStorage.setItem(STORAGE_KEYS.EXPLORE_EXPANDED_GLAZE, glazeId);
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.EXPLORE_EXPANDED_GLAZE);
    }
  } catch {
    // Ignore storage errors
  }
}

type SortOption = GlazesSortOption;

// Shop leads with what each glaze unlocks; the picker shows the current order.
const SORT_OPTIONS = [
  ...GLAZE_SORT_OPTIONS.filter((option) => option.value.startsWith("combinations")),
  ...GLAZE_SORT_OPTIONS.filter((option) => !option.value.startsWith("combinations")),
];

const BACK_TO_GLAZES = { label: "Glazes", href: "/glazes" };

interface GlazeWithPotential {
  glaze: Glaze;
  potentialCombinations: GlazeCombination[];
  newCombinationsCount: number;
}

export function ExplorePage() {
  const navigate = useNavigate();
  const { data: glazes = [], isLoading: glazesLoading } = useGlazes();
  const { data: combinations = [], isLoading: combosLoading } =
    useCombinations();
  const myGlazes = useMyGlazes();

  const isLoading = glazesLoading || combosLoading;

  const [search, setSearch] = useHistorySearch();
  const [brandFilter, setBrandFilter] = useState<GlazesBrandFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("combinations");
  const [sortAsc, setSortAsc] = useState(false); // Default descending for combinations
  const [expandedGlaze, setExpandedGlaze] = useState<string | null>(() =>
    getSavedExpandedGlaze(),
  );

  const handleSort = (value: string) => {
    const next = parseGlazeSort(value);
    setSortBy(next.sortBy);
    setSortAsc(next.sortAsc);
  };

  // Persist expanded state
  useEffect(() => {
    saveExpandedGlaze(expandedGlaze);
  }, [expandedGlaze]);

  // Get set of owned glaze IDs for quick lookup
  const ownedGlazeIds = useMemo(() => {
    return new Set(
      Object.entries(myGlazes.glazes)
        .filter(([, entry]) => entry.owned)
        .map(([id]) => id),
    );
  }, [myGlazes.glazes]);

  // Calculate potential combinations for each unowned glaze
  const glazesWithPotential = useMemo(() => {
    if (!glazes.length || !combinations.length) return [];

    const results: GlazeWithPotential[] = [];

    for (const glaze of glazes) {
      // Skip if user already owns this glaze
      if (ownedGlazeIds.has(glaze.id)) continue;

      // Combinations this glaze is in (any layer) whose other layers the
      // studio already owns: buying it unlocks them.
      const potentialCombos = combinations.filter(
        (combo) =>
          combo.layers.some((layer) => layer.glazeId === glaze.id) &&
          combo.layers.every((layer) => layer.glazeId === glaze.id || ownedGlazeIds.has(layer.glazeId)),
      );

      // Only include glazes that would unlock at least 1 combination
      if (potentialCombos.length > 0) {
        results.push({
          glaze,
          potentialCombinations: potentialCombos,
          newCombinationsCount: potentialCombos.length,
        });
      }
    }

    return results;
  }, [glazes, combinations, ownedGlazeIds]);

  // Filter and sort
  const filteredAndSorted = useMemo(() => {
    let filtered = glazesWithPotential;

    // Search filter
    if (search) {
      const searchLower = search.toLowerCase();
      filtered = filtered.filter(
        ({ glaze }) =>
          glaze.displayName.toLowerCase().includes(searchLower) ||
          glaze.code.toLowerCase().includes(searchLower) ||
          glaze.name.toLowerCase().includes(searchLower),
      );
    }

    // Brand filter
    if (brandFilter !== "all") {
      filtered = filtered.filter(({ glaze }) => matchesBrand(glaze.brand, brandFilter));
    }

    // Sort
    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case "combinations":
          cmp = a.newCombinationsCount - b.newCombinationsCount;
          break;
        case "name":
          cmp = a.glaze.displayName.localeCompare(b.glaze.displayName);
          break;
        case "code":
          cmp = a.glaze.code.localeCompare(b.glaze.code);
          break;
      }
      return sortAsc ? cmp : -cmp;
    });

    return sorted;
  }, [glazesWithPotential, search, brandFilter, sortBy, sortAsc]);

  // Stats
  const totalPotentialCombos = useMemo(() => {
    return glazesWithPotential.reduce(
      (sum, g) => sum + g.newCombinationsCount,
      0,
    );
  }, [glazesWithPotential]);

  const back = { ...BACK_TO_GLAZES, onSelect: () => navigate("/glazes") };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (pageGate.holding || isLoading) {
    return (
      <PageLayout>
        <PageHeader back={back} title="Shop" />
        <Skeleton lines={8} label="Loading shop" />
      </PageLayout>
    );
  }

  if (ownedGlazeIds.size === 0) {
    return (
      <PageLayout>
        <PageHeader back={back} title="Shop" />
        <EmptyState
          centered
          title="Start your collection"
          description="Mark some glazes as owned on Glazes first, then come back to see which glazes would add the most combinations."
          action={
            <Link to="/glazes" className="ds-button ds-button--primary ds-button--md">
              Go to Glazes
            </Link>
          }
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader back={back} title="Shop" />

      <Panel title="Your studio" className="shop-stats">
        <Facts
          columns={3}
          items={[
            { label: "Glazes owned", value: ownedGlazeIds.size },
            { label: "Glazes to explore", value: filteredAndSorted.length },
            { label: "Potential new combos", value: totalPotentialCombos },
          ]}
        />
      </Panel>

      <section className="glaze-toolbar" aria-label="Filter shop">
        <TextField
          label="Search glazes"
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          leading={<SearchIcon />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <div className="glaze-toolbar__row glaze-toolbar__row--split">
          <SegmentedControl
            ariaLabel="Brand"
            value={brandFilter}
            options={BRAND_OPTIONS}
            onValueChange={setBrandFilter}
          />
          <ChoiceSelect
            className="glaze-toolbar__sort"
            ariaLabel="Sort glazes"
            value={glazeSortValue(sortBy, sortAsc)}
            options={SORT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            onValueChange={handleSort}
          />
        </div>
      </section>

      {filteredAndSorted.length === 0 ? (
        <EmptyState
          centered
          title={search ? `No glazes match “${search}”` : "No glazes match this brand"}
          description={
            brandFilter === "all"
              ? "Searched every brand you don't own yet."
              : `Searched ${BRAND_OPTIONS.find((option) => option.value === brandFilter)?.label ?? "this brand"}.`
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (search) setSearch("");
                else setBrandFilter("all");
              }}
            >
              {search ? "Clear search" : "Show every brand"}
            </Button>
          }
        />
      ) : (
        // A ranked ledger: rank, swatch, name and series, then the figure
        // that ranks it; the chevron previews combinations under the row.
        <Panel title="Glazes to explore" flush>
        <ol className="shop-list" aria-label="Glazes to explore">
          {filteredAndSorted.map(
            ({ glaze, potentialCombinations, newCombinationsCount }, rank) => {
              const thumbnail = getPrimaryImage(glaze);
              const isExpanded = expandedGlaze === glaze.id;
              const previewId = `shop-preview-${glaze.id}`;

              return (
                <li key={glaze.id} className="shop-card">
                  <div className="shop-card__head">
                    <span className="shop-card__rank ds-figures" aria-hidden="true">
                      {rank + 1}
                    </span>
                    <div className="shop-card__thumb">
                      {thumbnail ? (
                        <img src={thumbnail} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <span aria-hidden="true">{glaze.code.split("-")[0]}</span>
                      )}
                    </div>

                    <div className="shop-card__info">
                      <h3 className="ds-card__title shop-card__title">
                        <Link
                          to={`/glaze/${glaze.id}`}
                          state={{ fromList: "/glazes/shop" }}
                          className="shop-card__link"
                        >
                          {glaze.displayName}
                        </Link>
                      </h3>
                      <p className="ds-card__meta shop-card__meta">
                        {glaze.brand} · {splitSeries(glaze.series).name}
                      </p>
                    </div>

                    <p className="shop-card__unlocks">
                      <strong className="ds-figures">+{newCombinationsCount}</strong>
                      <span>combo{newCombinationsCount !== 1 ? "s" : ""}</span>
                    </p>

                    <div className="shop-card__actions">
                      <IconButton
                        variant="ghost"
                        label={isExpanded ? "Hide preview" : "Show preview"}
                        aria-expanded={isExpanded}
                        aria-controls={previewId}
                        onClick={() =>
                          setExpandedGlaze(isExpanded ? null : glaze.id)
                        }
                      >
                        <ChevronDownIcon
                          className={`shop-card__chevron${isExpanded ? " is-open" : ""}`}
                        />
                      </IconButton>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        id={previewId}
                        initial="collapsed"
                        animate="expanded"
                        exit="collapsed"
                        variants={expandCollapse}
                        transition={springs.snappy}
                        className="shop-card__preview-wrap"
                      >
                        <div className="shop-card__preview">
                          <p className="shop-card__preview-title">
                            Sample combinations with your glazes
                          </p>
                          {/* Two rows at every width: 3 + See all on phones,
                              7 from medium, 9 from wide. */}
                          <ul className="shop-tiles grid grid-cols-2 short:grid-cols-4 medium:grid-cols-4 wide:grid-cols-5">
                            {potentialCombinations.slice(0, 9).map((combo, index) => {
                              const hideClasses =
                                index >= 3
                                  ? index >= 7
                                    ? "hidden wide:block"
                                    : "hidden medium:block"
                                  : "";
                              const coverPhoto =
                                combo.entries?.[0]?.photos?.find((p) => p.isCover) ||
                                combo.entries?.[0]?.photos?.[0];
                              // "over B" when this glaze is on top, else "under" the layers above it.
                              const relation = relativeLayers(combo, glaze.id);

                              return (
                                <li key={combo.id} className={hideClasses}>
                                  <Link to={`/combination/${combo.id}`} className="shop-tile">
                                    <span className="shop-tile__photo">
                                      {coverPhoto ? (
                                        <img
                                          src={prefixCdnUrl(coverPhoto.url)}
                                          alt=""
                                          loading="lazy"
                                        />
                                      ) : null}
                                    </span>
                                    <span className="shop-tile__label">
                                      {relation}
                                    </span>
                                  </Link>
                                </li>
                              );
                            })}
                            <li>
                              <Link
                                to={`/glaze/${glaze.id}/combinations`}
                                className="shop-tile shop-tile--all"
                              >
                                <span className="shop-tile__photo">
                                  <span className="shop-tile__total">
                                    {newCombinationsCount}
                                  </span>
                                  <span className="shop-tile__total-label">total</span>
                                </span>
                                <span className="shop-tile__label">See all</span>
                              </Link>
                            </li>
                          </ul>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            },
          )}
        </ol>
        </Panel>
      )}
    </PageLayout>
  );
}
