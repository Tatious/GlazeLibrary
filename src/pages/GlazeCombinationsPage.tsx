/**
 * Glaze Combinations Page
 * Shows all combinations involving a specific glaze in any layer: on top (the
 * last layer applied) or under another layer. `?position=bottom` (the URL
 * value predates N layers) means under.
 */

import { useMemo } from "react";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  EmptyState,
  PageHeader,
  SegmentedControl,
  TextField,
  useLoadingGate,
} from "@tatious/ui";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { useGlaze, useCombinations, useMyGlazes } from "../hooks/useGlazeData";
import { useHistorySearch } from "../hooks/useHistorySearch";
import { CombinationGrid } from "../components/CombinationGrid";
import { PageLayout } from "../components/PageLayout";
import { SearchIcon } from "@tatious/icons";
import { getPrimaryImage, splitSeries } from "../utils/glazeUtils";
import { glazePosition, ownsEveryLayer, sortMakeableFirst } from "../lib/comboLayers";
import { NotFoundPage } from "../components/NotFoundPage";

type PositionFilter = "all" | "top" | "bottom";

export function GlazeCombinationsPage() {
  const { id: glazeId } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const { data: glaze, isLoading: glazeLoading } = useGlaze(glazeId || "");
  const { data: allCombinations = [], isLoading: combosLoading } =
    useCombinations();
  const myGlazes = useMyGlazes();

  // Filter state from URL params
  const positionFilter =
    (searchParams.get("position") as PositionFilter) || "all";

  // Search state - uses history state for back-navigation restoration only
  const [search, setSearch] = useHistorySearch();

  const isLoading = glazeLoading || combosLoading;

  // Get owned glaze IDs
  const ownedGlazeIds = useMemo(() => {
    return new Set(
      Object.entries(myGlazes.glazes)
        .filter(([, entry]) => entry.owned)
        .map(([id]) => id),
    );
  }, [myGlazes.glazes]);

  // Every combination with this glaze, narrowed by the position facet, with
  // the ones you can make first (the glaze page previews the same list).
  const positionCombos = useMemo(() => {
    if (!glazeId) return [];
    const inPosition = allCombinations.filter((combo) => {
      const { inCombo, top, under } = glazePosition(combo, glazeId);
      if (!inCombo) return false;
      if (positionFilter === "top" && !top) return false;
      if (positionFilter === "bottom" && !under) return false;
      return true;
    });
    return sortMakeableFirst(inPosition, (id) => ownedGlazeIds.has(id));
  }, [allCombinations, glazeId, positionFilter, ownedGlazeIds]);

  const makeableCount = useMemo(
    () => positionCombos.filter((combo) => ownsEveryLayer(combo, (id) => ownedGlazeIds.has(id))).length,
    [positionCombos, ownedGlazeIds],
  );

  const filteredCombinations = useMemo(() => {
    if (!search) return positionCombos;
    const searchLower = search.toLowerCase();
    return positionCombos.filter((combo) =>
      combo.layers.some((layer) => layer.displayName.toLowerCase().includes(searchLower)),
    );
  }, [positionCombos, search]);

  // Stats
  const stats = useMemo(() => {
    if (!glazeId) return { total: 0, asTop: 0, asBottom: 0 };

    const positions = allCombinations
      .map((c) => glazePosition(c, glazeId))
      .filter((position) => position.inCombo);

    return {
      total: positions.length,
      asTop: positions.filter((position) => position.top).length,
      asBottom: positions.filter((position) => position.under).length,
    };
  }, [allCombinations, glazeId]);

  const updateFilter = (key: string, value: string | null) => {
    const newParams = new URLSearchParams(searchParams);
    if (value === null || value === "all") {
      newParams.delete(key);
    } else {
      newParams.set(key, value);
    }
    setSearchParams(newParams, { replace: true });
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (pageGate.holding || isLoading) {
    return (
      <PageLayout maxWidth="wide">
        <PageHeader
          back={{ label: "Glazes", href: "/glazes", onSelect: () => navigate("/glazes") }}
          title="Combinations"
        />
        <CardsSkeleton label="Loading combinations" />
      </PageLayout>
    );
  }

  if (!glaze) {
    return <NotFoundPage title="Glaze not found" back={{ label: "Glazes", href: "/glazes" }} />;
  }

  const thumbnail = getPrimaryImage(glaze);
  const glazeHref = `/glaze/${glaze.id}`;

  return (
    <PageLayout maxWidth="wide" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <div className="glaze-combos__header">
        <Link
          to={glazeHref}
          className="glaze-combos__swatch"
          aria-label={`${glaze.displayName} details`}
        >
          {thumbnail ? (
            <img src={thumbnail} alt="" />
          ) : (
            <span aria-hidden="true">{glaze.code.split("-")[0]}</span>
          )}
        </Link>
        <PageHeader
          back={{
            label: glaze.displayName,
            href: glazeHref,
            onSelect: () => navigate(glazeHref),
          }}
          eyebrow={`${glaze.brand} · ${splitSeries(glaze.series).name}`}
          title={`${glaze.displayName} combinations`}
          description={makeableCount > 0 ? `You can make ${makeableCount} of these` : undefined}
        />
      </div>

      {/* Same toolbar grammar as /glazes and /combinations: search, facets,
          then the result count. */}
      <section className="glaze-toolbar" aria-label="Filter combinations">
        <TextField
          label="Search combinations"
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
            ariaLabel="Glaze position"
            value={positionFilter}
            onValueChange={(value) => updateFilter("position", value)}
            options={[
              { value: "all", label: `All (${stats.total})` },
              { value: "top", label: `Top (${stats.asTop})` },
              { value: "bottom", label: `Under (${stats.asBottom})` },
            ]}
          />
          <p className="glaze-toolbar__count" aria-live="polite">
            <strong>{filteredCombinations.length}</strong> of{" "}
            {positionCombos.length} combinations
          </p>
        </div>
      </section>

      {filteredCombinations.length > 0 ? (
        <CombinationGrid combinations={filteredCombinations} />
      ) : positionCombos.length === 0 ? (
        /* This glaze simply has no combinations for the chosen position. */
        <EmptyState
          centered
          title="No combinations yet"
          description={
            <>
              {glaze.displayName} doesn&rsquo;t appear{" "}
              {positionFilter === "top"
                ? "as the top glaze in any combination"
                : positionFilter === "bottom"
                  ? "under another glaze in any combination"
                  : "in any combinations"}{" "}
              yet.
            </>
          }
        />
      ) : (
        /* Combinations exist here, but the search text matched none of them. */
        <EmptyState
          centered
          title={`No combinations match “${search}”`}
          description={`Searched every ${glaze.displayName} combination.`}
          action={
            <Button variant="secondary" onClick={() => setSearch("")}>
              Clear search
            </Button>
          }
        />
      )}
    </PageLayout>
  );
}
