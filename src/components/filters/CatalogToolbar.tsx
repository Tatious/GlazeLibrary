/**
 * The search, sort and filter header of a catalog (Glazes, Combinations),
 * in one of three layouts drawn from the same `catalogModel` description, so
 * every function is in each and swapping layouts touches nothing else:
 *
 * - A · Search bar (shipped): search, the sort picker and one Filters button
 *   on a single row; the filters live in a sheet (side sheet on wide
 *   screens, bottom sheet on phones) and show under the row as removable
 *   chips beside the count.
 * - B · Inline row: search, each one-of-several filter as a picker trigger
 *   and the sort picker on one row; on/off filters and tags as a sideways
 *   scrolling chip rail.
 * - C · Facet sidebar: every filter in a column beside the results on wide
 *   screens (count and sort above the results); phones get A.
 *
 * The sort trigger shows the current order itself ("Name A–Z"), no label.
 * Results are passed as children so the sidebar can sit beside them.
 */

import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { SearchIcon } from "@tatious/icons";
import { Button, ChoiceSelect, TextField, useIsCompact } from "@tatious/ui";
import { FiltersSheet } from "../FiltersSheet";
import { studyOption } from "../../lib/studyOptions";
import {
  activeFilters,
  changedFromDefaults,
  tagLabel,
  type CatalogFacet,
  type CatalogSort,
  type ChoiceFacet,
  type GlazeFacet,
  type TagsFacet,
  type ToggleFacet,
} from "./catalogModel";
import { FacetPanel } from "./FacetPanel";
import { FilterChip, RemovableChip } from "./FilterChip";

/** Shipped option of the hub's `catalog-header` study. */
const SHIPPED_LAYOUT = "A" as const;
const LAYOUTS = ["A", "B", "C", "current"] as const;

// The pre-rework bars, for the study's "Current" only; never in production builds.
const LegacyBar = import.meta.env.DEV
  ? lazy(() => import("../studyLegacy/LegacyBars").then((module) => ({ default: module.LegacyBar })))
  : null;

export interface CatalogToolbarProps {
  /** Names the region: "Filter glazes". */
  label: string;
  /** ["glaze", "glazes"] for the count and the sheet's Show button. */
  noun: [string, string];
  search: { value: string; onChange: (value: string) => void; label: string };
  sort?: CatalogSort;
  facets: CatalogFacet[];
  resultCount: number;
  totalCount: number;
  /** Puts every filter back to the page's defaults. */
  onReset: () => void;
  /** Phones: a page action beside Filters (Select). */
  phoneAction?: ReactNode;
  /** The results; the sidebar layout sits beside them. */
  children: ReactNode;
}

/**
 * Marks the bar `data-stuck` while it is pinned under the top bar with the
 * page scrolled, so it can draw the scroll-edge rule over the grid, and
 * publishes its height as --gl-filterbar-size for the page's scroll padding.
 */
function useStuck(barRef: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || !enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const style = getComputedStyle(bar);
      const stuck =
        style.position === "sticky" &&
        window.scrollY > 0 &&
        Math.abs(bar.getBoundingClientRect().top - parseFloat(style.top)) < 1;
      bar.toggleAttribute("data-stuck", stuck);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--gl-filterbar-size", `${bar.offsetHeight}px`);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(bar);
    measure();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      root.style.removeProperty("--gl-filterbar-size");
    };
  }, [barRef, enabled]);
}

function SearchField({ search }: { search: CatalogToolbarProps["search"] }) {
  return (
    <TextField
      className="gl-catalog-bar__search"
      label={search.label}
      type="text"
      inputMode="search"
      enterKeyHint="search"
      autoComplete="off"
      leading={<SearchIcon />}
      value={search.value}
      onChange={(e) => search.onChange(e.target.value)}
      onKeyDown={(e) => {
        // Dismiss the touch keyboard on Enter.
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

/** The sort picker: a J3 picker trigger showing the current order. */
function SortPicker({ sort, size = "lg" }: { sort: CatalogSort; size?: "md" | "lg" }) {
  return (
    <ChoiceSelect
      className="gl-catalog-bar__sort"
      ariaLabel={sort.label}
      size={size}
      value={sort.value}
      onValueChange={sort.onChange}
      options={sort.options.map((option) => ({
        value: option.value,
        textValue: option.label,
        label: (
          <span className="gl-sort-option">
            {option.icon}
            {option.label}
          </span>
        ),
      }))}
    />
  );
}

/** A one-of-several filter as a picker trigger showing its value ("Owned"). */
function ChoicePicker({ facet }: { facet: ChoiceFacet }) {
  return (
    <ChoiceSelect
      className="gl-catalog-bar__picker"
      ariaLabel={facet.label}
      size="lg"
      value={facet.value}
      onValueChange={facet.onChange}
      options={facet.options.map((option) => ({ value: option.value, label: option.label }))}
    />
  );
}

/** A glaze position as a searchable picker ("Top glaze: any"). */
function GlazePicker({ facet }: { facet: GlazeFacet }) {
  const ANY = "__any__";
  const options = [
    { value: ANY, label: `${facet.label}: any` },
    ...[...(facet.glazes ?? [])]
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .map((glaze) => ({
        value: glaze.id,
        label: `${facet.chipPrefix}: ${glaze.displayName}`,
        textValue: `${glaze.displayName} ${glaze.code} ${glaze.brand}`,
        group: glaze.brand,
      })),
  ];
  return (
    <ChoiceSelect
      className="gl-catalog-bar__picker gl-catalog-bar__picker--glaze"
      ariaLabel={facet.label}
      size="lg"
      searchable
      searchPlaceholder="Search glazes"
      value={facet.value ?? ANY}
      onValueChange={(value) => facet.onChange(value === ANY ? null : value)}
      options={options}
    />
  );
}

function Count({ resultCount, totalCount, noun, short }: { resultCount: number; totalCount: number; noun: [string, string]; short?: boolean }) {
  return (
    <p className="gl-catalog-bar__count" aria-live="polite">
      <strong>{resultCount.toLocaleString()}</strong> of {totalCount.toLocaleString()}
      {short ? "" : ` ${noun[1]}`}
    </p>
  );
}

export function CatalogToolbar(props: CatalogToolbarProps) {
  const { label, noun, search, sort, facets, resultCount, totalCount, onReset, phoneAction, children } = props;
  const isCompact = useIsCompact();
  const chosen = studyOption("header", SHIPPED_LAYOUT, LAYOUTS);
  // The sidebar is a wide-screen layout; phones get the search bar and sheet.
  const layout = chosen === "C" && isCompact ? "A" : chosen;
  const barRef = useRef<HTMLElement>(null);
  useStuck(barRef, !isCompact && layout !== "C");

  if (chosen === "current" && LegacyBar) {
    return (
      <Suspense fallback={null}>
        <LegacyBar kind={noun[0] === "glaze" ? "glazes" : "combos"} search={search} facets={facets} sort={sort}
          resultCount={resultCount} totalCount={totalCount} phoneAction={phoneAction} onReset={onReset}>
          {children}
        </LegacyBar>
      </Suspense>
    );
  }

  const active = activeFilters(facets);
  const changed = changedFromDefaults(facets);
  // Phones: the footer's two buttons share the width, so the count goes alone ("Show 34").
  const showLabel = isCompact
    ? `Show ${resultCount.toLocaleString()}`
    : `Show ${resultCount.toLocaleString()} ${resultCount === 1 ? noun[0] : noun[1]}`;

  const filtersSheet = (
    <FiltersSheet
      // The badge counts the chips under the row (the default Owned included).
      activeCount={active.length}
      showLabel={showLabel}
      onReset={onReset}
      // `task`: a side sheet on wide screens; on phones the sheet opens
      // without focusing a text field (no keyboard over the facets).
      tier="task"
      size={isCompact ? "md" : "lg"}
      className="gl-catalog-bar__filters"
    >
      <FacetPanel facets={facets} layout="sheet" />
    </FiltersSheet>
  );
  const resetButton = changed > 0 && (
    <Button variant="ghost" size="sm" onClick={onReset}>
      Reset
    </Button>
  );
  const chips = active.length > 0 && (
    <ul className="gl-catalog-bar__chips" aria-label="Active filters">
      {active.map((filter) => (
        <li key={filter.key}>
          <RemovableChip label={filter.label} onRemove={filter.remove}>
            {filter.label}
          </RemovableChip>
        </li>
      ))}
    </ul>
  );

  if (layout === "C") {
    return (
      <div className="gl-catalog gl-catalog--sidebar">
        <aside className="gl-catalog__side" aria-label={label}>
          <SearchField search={search} />
          <FacetPanel facets={facets} layout="sidebar" />
          {resetButton && <div className="gl-catalog__reset">{resetButton}</div>}
        </aside>
        <div className="gl-catalog__main">
          <div className="gl-catalog__head">
            <Count resultCount={resultCount} totalCount={totalCount} noun={noun} />
            {sort && <SortPicker sort={sort} />}
          </div>
          {children}
        </div>
      </div>
    );
  }

  if (layout === "B") {
    const choices = facets.filter((facet): facet is ChoiceFacet => facet.kind === "choice");
    const glazes = facets.filter((facet): facet is GlazeFacet => facet.kind === "glaze");
    const toggles = facets.filter((facet): facet is ToggleFacet => facet.kind === "toggle");
    const tags = facets.find((facet): facet is TagsFacet => facet.kind === "tags");
    const toggleChips = toggles.map((toggle) => (
      <FilterChip key={toggle.id} pressed={toggle.on} onPressedChange={toggle.onChange} icon={toggle.icon}>
        {toggle.label}
      </FilterChip>
    ));
    // Chips keep their places when picked, so nothing moves under the pointer.
    const tagChips = tags
      ? tags.available.map((tag) => (
          <FilterChip
            key={tag}
            pressed={tags.selected.includes(tag)}
            onPressedChange={(on) =>
              tags.onChange(on ? [...tags.selected, tag] : tags.selected.filter((t) => t !== tag))
            }
          >
            {tagLabel(tag)}
          </FilterChip>
        ))
      : [];
    const pickers = (
      <>
        {choices.map((facet) => <ChoicePicker key={facet.id} facet={facet} />)}
        {glazes.map((facet) => <GlazePicker key={facet.id} facet={facet} />)}
        {sort && <SortPicker sort={sort} />}
      </>
    );
    const rail = (items: ReactNode[]) => (
      <div className="gl-catalog-bar__rail" role="group" aria-label={tags ? "Show only and tags" : "Show only"}>
        {items}
      </div>
    );
    return (
      <>
        <section ref={barRef} className="gl-catalog-bar" data-layout="B" aria-label={label}>
          {isCompact ? (
            <>
              <SearchField search={search} />
              <div className="gl-catalog-bar__rail gl-catalog-bar__rail--pickers">{pickers}</div>
              {(toggleChips.length > 0 || tagChips.length > 0) && rail([...toggleChips, ...tagChips])}
              <div className="gl-catalog-bar__summary">
                {phoneAction}
                {resetButton}
                <Count resultCount={resultCount} totalCount={totalCount} noun={noun} short />
              </div>
            </>
          ) : (
            <>
              <div className="gl-catalog-bar__row">
                <SearchField search={search} />
                {pickers}
                {!tags && toggleChips}
                <div className="gl-catalog-bar__end">
                  {resetButton}
                  <Count resultCount={resultCount} totalCount={totalCount} noun={noun} />
                </div>
              </div>
              {tags && rail([...toggleChips, <span key="sep" className="gl-catalog-bar__rule" aria-hidden="true" />, ...tagChips])}
            </>
          )}
        </section>
        {children}
      </>
    );
  }

  // A · search bar, sort, Filters; active filters as chips under it.
  return (
    <>
      <section ref={barRef} className="gl-catalog-bar" data-layout="A" aria-label={label}>
        <div className="gl-catalog-bar__row">
          <SearchField search={search} />
          {/* Phones: the page action (Select) sits beside the search, so the
              sort below keeps room for its longest order ("Fewest combos");
              with neither, Filters takes that place and saves a row. */}
          {isCompact && phoneAction && <div className="gl-catalog-bar__action">{phoneAction}</div>}
          {isCompact && !phoneAction && !sort && <div className="gl-catalog-bar__action">{filtersSheet}</div>}
          {!isCompact && sort && <SortPicker sort={sort} />}
          {!isCompact && filtersSheet}
        </div>
        {isCompact && (phoneAction || sort) && (
          <div className="gl-catalog-bar__row gl-catalog-bar__row--tools">
            {/* Phones: the tools share the buttons' height; the search keeps 48 px. */}
            {sort && <SortPicker sort={sort} size="md" />}
            {filtersSheet}
          </div>
        )}
        <div className="gl-catalog-bar__summary">
          {chips}
          {resetButton}
          <Count resultCount={resultCount} totalCount={totalCount} noun={noun} short={isCompact} />
        </div>
      </section>
      {children}
    </>
  );
}
