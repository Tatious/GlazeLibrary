/**
 * Glazes Page
 * List all glazes with ownership management
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, EmptyState, PageHeader, useIsCompact, useLoadingGate } from "@tatious/ui";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  useGlazes,
  useCombinations,
  useMyGlazes,
  useToggleGlazeOwned,
  useToggleGlazeFavorite,
} from "../hooks/useGlazeData";
import { useHistorySearch } from "../hooks/useHistorySearch";
import { useFilterStorage } from "../hooks/useFilterStorage";
import { useGridColumns, type ColumnMap } from "../hooks/useGridColumns";
import { useBatchSelect, type SelectionStore } from "../hooks/useBatchSelect";
import { useAuth } from "../hooks/useAuth";
import {
  GlazeFilterBar,
  type GlazesBrandFilter,
  type GlazesOwnershipFilter,
  type GlazesSortOption,
} from "../components/glazes/GlazeFilterBar";
import { matchesBrand } from "../components/glazes/filterOptions";
import { GlazeCard } from "../components/glazes/GlazeCard";
import { PageLayout } from "../components/PageLayout";
import { BatchAddBar } from "../components/BatchAddBar";
import { ShopIcon, ShuffleIcon } from "@tatious/icons";
import type { Glaze, MyGlazesConfig } from "../types/models";
import { getPrimaryImage, splitSeries } from "../utils/glazeUtils";
import { GLAZE_FILTER_DEFAULTS } from "../components/glazes/filterOptions";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { STORAGE_KEYS } from "../config/storageKeys";
import { startSurpriseJourney } from "../utils/surpriseJourney";

export function GlazesPage() {
  const navigate = useNavigate();
  const { data: glazes = [], isLoading: glazesLoading } = useGlazes();
  const { data: combinations = [] } = useCombinations();
  const myGlazes = useMyGlazes();
  const toggleOwned = useToggleGlazeOwned();
  const toggleFavorite = useToggleGlazeFavorite();
  // Auth gates: Select needs any signed-in user (it batch-adds to collections
  // or pieces, both of which require a user); the per-card Favorite button
  // needs a user too; the per-card Inventory button is admin-only since
  // inventory is a shared studio-wide list.
  const { user, isAdmin } = useAuth();

  const [search, setSearch] = useHistorySearch();
  const [ownershipFilter, setOwnershipFilter] =
    useFilterStorage<GlazesOwnershipFilter>(STORAGE_KEYS.GLAZE_FILTER, "owned");
  const [showFavoritesOnly, setShowFavoritesOnly] =
    useFilterStorage<boolean>(STORAGE_KEYS.GLAZE_FAVES, false);
  const [brandFilter, setBrandFilter] =
    useFilterStorage<GlazesBrandFilter>(STORAGE_KEYS.GLAZE_BRAND, "all");
  const [sortBy, setSortBy] =
    useFilterStorage<GlazesSortOption>(STORAGE_KEYS.GLAZE_SORT, "name");
  const [sortAsc, setSortAsc] =
    useFilterStorage<boolean>(STORAGE_KEYS.GLAZE_SORT_ASC, true);

  const batch = useBatchSelect();
  const isCompact = useIsCompact();

  // No pinned-mode override: the default ownership filter is already "owned"
  // via useFilterStorage's seed, but a user pinned to a piece can still flip
  // to All / Unowned to add aspirational inspo — the backend doesn't gate
  // piece inspo on inventory.

  // Stable per-glaze callbacks for the memoized card. Wrapped with
  // `useCallback` so every <GlazeCard> sees identical handler refs across
  // renders — critical for `React.memo` to actually skip the ~600 cards we
  // aren't touching.
  const handleToggleOwned = useCallback(
    (glazeId: string) => {
      void toggleOwned(glazeId);
    },
    [toggleOwned],
  );
  const handleToggleFavorite = useCallback(
    (glazeId: string) => {
      void toggleFavorite(glazeId);
    },
    [toggleFavorite],
  );

  // Count combinations per glaze (once per combination, whichever layers it's in)
  const combinationCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    combinations.forEach((combo) => {
      for (const glazeId of new Set(combo.layers.map((layer) => layer.glazeId))) {
        counts[glazeId] = (counts[glazeId] ?? 0) + 1;
      }
    });

    return counts;
  }, [combinations]);

  // Filter and sort glazes
  const filteredGlazes = useMemo(() => {
    let result = [...glazes];

    // Text search
    if (search) {
      const searchLower = search.toLowerCase();
      result = result.filter(
        (g) =>
          g.name.toLowerCase().includes(searchLower) ||
          g.code.toLowerCase().includes(searchLower) ||
          g.series.toLowerCase().includes(searchLower),
      );
    }

    // Filter by brand (use brand field, case-insensitive)
    if (brandFilter !== "all") {
      result = result.filter((g) => matchesBrand(g.brand, brandFilter));
    }

    // Filter by ownership status
    switch (ownershipFilter) {
      case "owned":
        result = result.filter((g) => myGlazes.glazes[g.id]?.owned);
        break;
      case "unowned":
        result = result.filter((g) => !myGlazes.glazes[g.id]?.owned);
        break;
    }

    // Filter by favorites
    if (showFavoritesOnly) {
      result = result.filter((g) => myGlazes.glazes[g.id]?.favorite);
    }

    // Sort
    result.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case "name":
          cmp = a.name.localeCompare(b.name);
          break;
        case "code":
          cmp = a.code.localeCompare(b.code);
          break;
        case "combinations":
          cmp = (combinationCounts[a.id] ?? 0) - (combinationCounts[b.id] ?? 0);
          break;
      }
      return sortAsc ? cmp : -cmp;
    });

    return result;
  }, [
    glazes,
    search,
    brandFilter,
    ownershipFilter,
    showFavoritesOnly,
    sortBy,
    sortAsc,
    myGlazes,
    combinationCounts,
  ]);

  // Group by series
  const groupedGlazes = useMemo(() => {
    const groups: Record<string, Glaze[]> = {};
    filteredGlazes.forEach((glaze) => {
      const series = glaze.series || "Other";
      if (!groups[series]) {
        groups[series] = [];
      }
      groups[series].push(glaze);
    });
    return groups;
  }, [filteredGlazes]);

  // Inspiration stays grounded in the studio inventory. Search and facets
  // narrow the pool, but switching the visible grid to All/Unowned must not
  // turn the random suggestion into an unowned-glaze recommendation — Shop is
  // the dedicated surface for those.
  const randomizableGlazes = useMemo(
    () => filteredGlazes.filter((g) => myGlazes.glazes[g.id]?.owned),
    [filteredGlazes, myGlazes.glazes],
  );

  const handleRandomGlaze = () => {
    const next = startSurpriseJourney(
      "glaze",
      randomizableGlazes.map((glaze) => glaze.id),
    );
    if (!next) return;
    navigate(`/glaze/${next.id}`, {
      state: { surprise: next.journey, fromList: "/glazes" },
    });
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(glazesLoading);
  if (pageGate.holding || glazesLoading) {
    return (
      <PageLayout maxWidth="wide">
        <PageHeader title="Glazes" />
        <CardsSkeleton label="Loading glazes" />
      </PageLayout>
    );
  }

  // Grid-level actions. Hidden in select mode (the batch bar takes over) and
  // when nothing matches, since every one acts on the visible results.
  const showActions = !batch.active && filteredGlazes.length > 0;
  // Phones move Select into the filter row so the header stays one line.
  const selectButton =
    user && showActions ? (
      <Button variant="secondary" onClick={batch.enable}>
        Select
      </Button>
    ) : null;

  return (
    <>
      <PageLayout maxWidth="wide" className={pageGate.settle ? "gl-page-arrive" : undefined}>
        <PageHeader
          title="Glazes"
          actions={
            showActions ? (
              <>
                {/* Inspiration respects the current search and facets but
                    only recommends something in inventory. */}
                {randomizableGlazes.length > 0 && (
                  <Button
                    variant="secondary"
                    onClick={handleRandomGlaze}
                    title={`Pick a random owned glaze from these ${randomizableGlazes.length} results`}
                  >
                    <ShuffleIcon />
                    Surprise me
                  </Button>
                )}
                {/* Shop ranks unowned glazes by how many new combos each
                    unlocks against the current inventory. */}
                <Link
                  to="/glazes/shop"
                  className="ds-button ds-button--secondary ds-button--md"
                >
                  <ShopIcon />
                  Shop
                </Link>
                {/* Select batch-adds glazes to a piece or collection; both
                    targets need a signed-in user. */}
                {!isCompact && selectButton}
              </>
            ) : undefined
          }
        />

        <GlazeFilterBar
          search={search}
          onSearchChange={setSearch}
          ownershipFilter={ownershipFilter}
          onOwnershipFilterChange={setOwnershipFilter}
          showFavoritesOnly={showFavoritesOnly}
          onShowFavoritesOnlyChange={setShowFavoritesOnly}
          brandFilter={brandFilter}
          onBrandFilterChange={setBrandFilter}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          sortAsc={sortAsc}
          onSortAscChange={setSortAsc}
          resultCount={filteredGlazes.length}
          totalCount={glazes.length}
          phoneAction={selectButton}
          onReset={() => {
            setOwnershipFilter(GLAZE_FILTER_DEFAULTS.ownership);
            setBrandFilter(GLAZE_FILTER_DEFAULTS.brand);
            setShowFavoritesOnly(false);
          }}
        >
          {filteredGlazes.length === 0 ? (
            <EmptyState
              centered
              title={search ? `No glazes match “${search}”` : "No glazes match these filters"}
              description={ownershipFilter === "owned" ? "Searched the glazes you own." : "Searched every glaze."}
              action={
                ownershipFilter !== "all" || brandFilter !== "all" || search || showFavoritesOnly ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setOwnershipFilter("all");
                      setBrandFilter("all");
                      setShowFavoritesOnly(false);
                    }}
                  >
                    {ownershipFilter !== "all" || brandFilter !== "all" || showFavoritesOnly ? "Clear filters" : "Clear search"}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <VirtualizedGlazeGrid
              groupedGlazes={groupedGlazes}
              myGlazes={myGlazes}
              combinationCounts={combinationCounts}
              showOwnedStatus={ownershipFilter !== "owned"}
              batchActive={batch.active}
              selectionStore={batch.store}
              showFavoriteBtn={!!user}
              showInventoryBtn={isAdmin}
              onToggleFavorite={handleToggleFavorite}
              onToggleOwned={handleToggleOwned}
            />
          )}
        </GlazeFilterBar>
      </PageLayout>

      {batch.active && (
        <BatchAddBar
          store={batch.store}
          itemType="glaze"
          pinned={batch.pinned}
          onCancel={batch.cancel}
          onAdded={batch.store.clear}
          onClearPinned={batch.clearPinned}
        />
      )}
    </>
  );
}

// ============================================================================
// VirtualizedGlazeGrid
// Flattens the series-grouped glazes into a single list of "rows" (header
// or card-row) and feeds them to `useWindowVirtualizer`, so only the rows
// in the viewport ( + overscan) are mounted. With ~650 glazes this drops
// the DOM from ~650 cards to ~10\u201320 at any time, and makes filter/sort
// reflows cheap.
// ============================================================================

type FlatRow =
  | { kind: "header"; series: string; count: number }
  | { kind: "cards"; glazes: Glaze[] };

interface VirtualizedGlazeGridProps {
  groupedGlazes: Record<string, Glaze[]>;
  myGlazes: MyGlazesConfig;
  combinationCounts: Record<string, number>;
  showOwnedStatus: boolean;
  batchActive: boolean;
  selectionStore: SelectionStore;
  showFavoriteBtn: boolean;
  showInventoryBtn: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleOwned: (id: string) => void;
}

// Matches the design system's card gap (--ds-space-5).
const GAP = 20;

const rowKey = (row: FlatRow, columnCount: number) =>
  row.kind === "header"
    ? `h:${row.series}`
    : `r:${columnCount}:${row.glazes.map((g) => g.id).join(",")}`;

// Row heights measured in earlier visits, keyed by viewport width and row.
// Remounting with exact sizes (instead of estimates) means rows above the
// restored scroll position don't re-measure and nudge it on Back.
const measuredRowSizes = new Map<string, number>();
const sizeKey = (key: unknown) => `${window.innerWidth}|${String(key)}`;

// Column tiers for the virtualized glaze grid (about the DS card minimum of
// 14rem per column on the wide page):
//   base → 2  (mobile portrait, smallest)
//   xs   → 3  (>=480w portrait)
//   xsl  → 4  (landscape phone)
//   md   → 4  (>=768w)
//   xl   → 5  (>=1280w)
//   2xl  → 6  (>=1536w)
const COLS: ColumnMap = { base: 2, xs: 3, xsl: 4, medium: 4, xl: 5, "2xl": 6 };

function VirtualizedGlazeGrid({
  groupedGlazes,
  myGlazes,
  combinationCounts,
  showOwnedStatus,
  batchActive,
  selectionStore,
  showFavoriteBtn,
  showInventoryBtn,
  onToggleFavorite,
  onToggleOwned,
}: VirtualizedGlazeGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columnCount = useGridColumns(COLS);

  // The grid's document offset: everything above it (header, toolbar) can
  // change height as it wraps, so re-measure whenever the page resizes.
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      setScrollMargin((prev) => (prev === top ? prev : top));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => observer.disconnect();
  }, []);

  // Flatten groups → [header, row, row, ..., header, row, row, ...]. Card
  // rows are chunked by `columnCount` so each row is one CSS grid line.
  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    for (const [series, list] of Object.entries(groupedGlazes).sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      rows.push({ kind: "header", series, count: list.length });
      for (let i = 0; i < list.length; i += columnCount) {
        rows.push({ kind: "cards", glazes: list.slice(i, i + columnCount) });
      }
    }
    return rows;
  }, [groupedGlazes, columnCount]);

  const getItemKey = useCallback(
    (index: number) => {
      const row = flatRows[index];
      return row ? rowKey(row, columnCount) : index;
    },
    [flatRows, columnCount],
  );

  const rowVirtualizer = useWindowVirtualizer({
    count: flatRows.length,
    getItemKey,
    estimateSize: useCallback(
      (index: number) =>
        measuredRowSizes.get(sizeKey(getItemKey(index))) ??
        (flatRows[index]?.kind === "header" ? 64 : 320),
      [flatRows, getItemKey],
    ),
    overscan: 4,
    gap: GAP,
    scrollMargin,
    // See CombinationGrid: ScrollManager owns the scroll position, so never start from a stale one.
    initialOffset: 0,
  });

  // When columnCount changes, the per-row layout changes — re-measure so
  // estimates don't drift while the virtualizer is rebuilding rows.
  useEffect(() => {
    rowVirtualizer.measure();
  }, [columnCount, rowVirtualizer]);

  useEffect(
    () => () => {
      for (const item of rowVirtualizer.takeSnapshot()) {
        measuredRowSizes.set(sizeKey(item.key), item.size);
      }
    },
    [rowVirtualizer],
  );

  const totalSize = rowVirtualizer.getTotalSize();
  const virtualItems = rowVirtualizer.getVirtualItems();
  const scrollOffset = rowVirtualizer.options.scrollMargin;

  return (
    <div
      ref={containerRef}
      className="glaze-grid"
      style={{ height: `${totalSize}px` }}
    >
      {virtualItems.map((virtualRow) => {
        const row = flatRows[virtualRow.index];
        if (!row) return null;
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={rowVirtualizer.measureElement}
            className="glaze-grid__row"
            style={{
              transform: `translateY(${virtualRow.start - scrollOffset}px)`,
            }}
          >
            {row.kind === "header" ? (
              <div
                className={`glaze-series${virtualRow.index === 0 ? " glaze-series--first" : ""}`}
              >
                <h2 className="glaze-series__title">
                  <SeriesTitle series={row.series} />
                </h2>
                <span className="glaze-series__count">
                  {row.count} glaze{row.count !== 1 ? "s" : ""}
                </span>
              </div>
            ) : (
              <div
                className="glaze-grid__cards"
                style={{
                  gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                  gap: `${GAP}px`,
                }}
              >
                {row.glazes.map((glaze) => (
                  <GlazeCard
                    key={glaze.id}
                    glaze={glaze}
                    isOwned={myGlazes.glazes[glaze.id]?.owned ?? false}
                    isFavorite={
                      myGlazes.glazes[glaze.id]?.favorite ?? false
                    }
                    showOwnedStatus={showOwnedStatus}
                    comboCount={combinationCounts[glaze.id] ?? 0}
                    thumbnail={getPrimaryImage(glaze)}
                    batchActive={batchActive}
                    selectionStore={selectionStore}
                    showFavoriteBtn={showFavoriteBtn}
                    showInventoryBtn={showInventoryBtn}
                    onToggleFavorite={onToggleFavorite}
                    onToggleOwned={onToggleOwned}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A series heading: the manufacturer code as a quiet prefix, then the name. */
function SeriesTitle({ series }: { series: string }) {
  const { code, name } = splitSeries(series);
  return (
    <>
      {code && <span className="glaze-series__code">{code}</span>}
      {name}
    </>
  );
}
