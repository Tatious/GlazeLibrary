/**
 * Combinations catalog (/combinations): page header with Surprise / Select,
 * the shared FilterBar, then the virtualized CombinationGrid.
 */

import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { FilterBar } from "../components/FilterBar";
import { CombinationGrid } from "../components/CombinationGrid";
import { PageLayout } from "../components/PageLayout";
import { BatchAddBar } from "../components/BatchAddBar";
import {
  useFilteredCombinations,
  useCombinations,
  useMyGlazes,
} from "../hooks/useGlazeData";
import { useHistorySearch } from "../hooks/useHistorySearch";
import { useFilterStorage } from "../hooks/useFilterStorage";
import { useBatchSelect } from "../hooks/useBatchSelect";
import { useAuth } from "../hooks/useAuth";
import type { CombinationFilters } from "../types/models";
import { STORAGE_KEYS } from "../config/storageKeys";
import { Button, EmptyState, PageHeader, LoadingRegion } from "@tatious/ui";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { SelectModeIcon, ShuffleIcon } from "@tatious/icons";
import { startSurpriseJourney } from "../utils/surpriseJourney";
import { ownsEveryLayer } from "../lib/comboLayers";

type BaseFilters = Omit<CombinationFilters, "search">;

// Default to owned-only; the rest of the filter state is whatever the
// user left behind last time.
const DEFAULT_BASE_FILTERS: BaseFilters = { ownership: "owned" };

export function HomePage() {
  const navigate = useNavigate();
  const [historySearch, setHistorySearch] = useHistorySearch();
  const [baseFilters, setBaseFilters] = useFilterStorage<BaseFilters>(
    STORAGE_KEYS.COMBO_FILTERS,
    DEFAULT_BASE_FILTERS,
  );

  const filters: CombinationFilters = {
    ...baseFilters,
    search: historySearch || undefined,
  };

  const handleFiltersChange = useCallback(
    (newFilters: CombinationFilters) => {
      const { search, ...rest } = newFilters;
      setHistorySearch(search || "");
      setBaseFilters(rest);
    },
    [setHistorySearch, setBaseFilters],
  );

  const batch = useBatchSelect();

  // Select → batch-add to a piece/collection, both of which need a user.
  const { user } = useAuth();

  // No pinned-mode override: the default filter is already "owned" via
  // useFilterStorage's seed, but a user pinned to a piece can still flip
  // to All / Unowned to add aspirational inspo — the backend doesn't gate
  // piece inspo on inventory.

  const { data: allCombinations, isLoading } = useCombinations();
  const { data: filteredCombinations } = useFilteredCombinations(filters);
  const myGlazes = useMyGlazes();

  // Surprise is a recommendation, so it remains inventory-only even when the
  // visible grid is temporarily set to All or Unowned. Shop is the one place
  // where the app intentionally recommends glazes the studio does not own.
  const randomizableCombinations = useMemo(
    () =>
      (filteredCombinations ?? []).filter(
        (combo) => ownsEveryLayer(combo, (id) => myGlazes.glazes[id]?.owned ?? false),
      ),
    [filteredCombinations, myGlazes.glazes],
  );

  const handleRandomCombination = () => {
    const next = startSurpriseJourney(
      "combination",
      randomizableCombinations.map((combo) => combo.id),
    );
    if (!next) return;
    navigate(`/combination/${next.id}`, {
      state: { surprise: next.journey },
    });
  };

  const resultCount = filteredCombinations?.length ?? 0;
  const totalCount = allCombinations?.length ?? 0;

  return (
    <>
      <PageLayout maxWidth="wide" className="gl-combos">
        <PageHeader
          title="Combinations"
          actions={
            !batch.active && resultCount > 0 ? (
              <>
                {randomizableCombinations.length > 0 && (
                  <Button
                    variant="secondary"
                    onClick={handleRandomCombination}
                    title={`Pick a random owned combination from these ${randomizableCombinations.length} results`}
                  >
                    <ShuffleIcon aria-hidden="true" />
                    Surprise me
                  </Button>
                )}
                {user && (
                  <Button variant="secondary" onClick={batch.enable}>
                    <SelectModeIcon aria-hidden="true" />
                    Select
                  </Button>
                )}
              </>
            ) : undefined
          }
        />

        <FilterBar
          filters={filters}
          onFiltersChange={handleFiltersChange}
          resultCount={resultCount}
          totalCount={totalCount}
        >
          <LoadingRegion loading={isLoading} skeleton={<CardsSkeleton label="Loading combinations" />}>
            {resultCount === 0 ? (
              <EmptyState
                centered
                title={filters.search ? `No combinations match “${filters.search}”` : "No combinations match these filters"}
                description={
                  filters.ownership === "owned"
                    ? "Searched the combinations you can make."
                    : "Searched every combination."
                }
                action={
                  <Button
                    variant="secondary"
                    onClick={() => handleFiltersChange({})}
                  >
                    Show all combinations
                  </Button>
                }
              />
            ) : (
              <CombinationGrid
                combinations={filteredCombinations ?? []}
                selectionMode={batch.active}
                selectionStore={batch.store}
              />
            )}
          </LoadingRegion>
        </FilterBar>
      </PageLayout>

      {batch.active && (
        <BatchAddBar
          store={batch.store}
          itemType="combination"
          pinned={batch.pinned}
          onCancel={batch.cancel}
          onAdded={batch.store.clear}
          onClearPinned={batch.clearPinned}
        />
      )}
    </>
  );
}
