/**
 * TEMPORARY (decision hub only, dev builds): the catalog headers as they were
 * before the rework, so the `catalog-header` study can show "Current" in the
 * same frame as A–C and its "try it live" link works. Delete with the study.
 */
import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, FavoriteIcon, SearchIcon, TagsIcon, VerifiedIcon } from "@tatious/icons";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  SegmentedControl,
  TextField,
  useIsCompact,
} from "@tatious/ui";
import { FiltersSheet } from "../FiltersSheet";
import { GlazeCombobox } from "../GlazeCombobox";
import { FacetPanel } from "../filters/FacetPanel";
import { TagChooser } from "../filters/TagChooser";
import {
  changedFromDefaults,
  type CatalogFacet,
  type CatalogSort,
  type ChoiceFacet,
  type GlazeFacet,
  type TagsFacet,
  type ToggleFacet,
} from "../filters/catalogModel";
import "./legacy.css";

/** Name / Code / Combos; the active one shows its direction and flips on re-press. */
function LegacySort({ sort, fill }: { sort: CatalogSort; fill?: boolean }) {
  const [key, direction] = sort.value.split("-");
  const arrow = <span aria-hidden="true">{direction === "asc" ? "↑" : "↓"}</span>;
  const options = [
    { value: "name", label: "Name" },
    { value: "code", label: "Code" },
    { value: "combinations", label: "Combos" },
  ].map((option) => ({ ...option, label: option.value === key ? <>{option.label}{arrow}</> : option.label }));
  return (
    <div className="glaze-toolbar__sort">
      <span className="glaze-toolbar__label">Sort</span>
      <SegmentedControl
        ariaLabel={sort.label}
        value={key}
        fill={fill}
        options={options}
        onValueChange={(next) =>
          sort.onChange(next === key ? `${key}-${direction === "asc" ? "desc" : "asc"}` : `${next}-asc`)
        }
      />
    </div>
  );
}

/** The old staged Tags dialog: pick, then Apply. */
function LegacyTags({ facet }: { facet: TagsFacet }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  return (
    <>
      <Button
        ref={triggerRef}
        variant="secondary"
        className="gl-filterbar__facet"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(facet.selected);
          setOpen(true);
        }}
      >
        <TagsIcon aria-hidden="true" />
        Tags{facet.selected.length > 0 ? ` (${facet.selected.length})` : ""}
      </Button>
      <DialogSurface open={open} onClose={() => setOpen(false)} tier="form" ariaLabelledBy={titleId} returnFocusRef={triggerRef}>
        <DialogHeader title="Tags" titleId={titleId} onClose={() => setOpen(false)} />
        <DialogBody>
          <TagChooser
            available={facet.available}
            selected={draft}
            onToggle={(tag) => setDraft((d) => (d.includes(tag) ? d.filter((t) => t !== tag) : [...d, tag]))}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setDraft([])}>Clear all</Button>
          <Button
            onClick={() => {
              facet.onChange(draft);
              setOpen(false);
            }}
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogSurface>
    </>
  );
}

export function LegacyBar({ kind, search, facets, sort, resultCount, totalCount, phoneAction, onReset, children }: {
  kind: "glazes" | "combos";
  search: { value: string; onChange: (v: string) => void; label: string };
  facets: CatalogFacet[];
  sort?: CatalogSort;
  resultCount: number;
  totalCount: number;
  phoneAction?: ReactNode;
  onReset: () => void;
  children: ReactNode;
}) {
  const isCompact = useIsCompact();
  const [byGlaze, setByGlaze] = useState(false);
  const choice = (id: string) => facets.find((f): f is ChoiceFacet => f.kind === "choice" && f.id === id);
  const toggle = (id: string) => facets.find((f): f is ToggleFacet => f.kind === "toggle" && f.id === id);
  const tags = facets.find((f): f is TagsFacet => f.kind === "tags");
  const glazes = facets.filter((f): f is GlazeFacet => f.kind === "glaze");
  const changed = changedFromDefaults(facets);
  const seg = (f: ChoiceFacet | undefined, fill?: boolean) => f && (
    <SegmentedControl ariaLabel={f.label} value={f.value} options={f.options.map((o) => ({ value: o.value, label: o.label }))} onValueChange={f.onChange} fill={fill} />
  );
  const pair = (t: ToggleFacet | undefined, all: string, icon: ReactNode) => t && (
    <SegmentedControl ariaLabel={t.label} value={t.on ? "on" : "all"} fill={isCompact}
      options={[{ value: "all", label: all }, { value: "on", label: t.label, icon }]} onValueChange={(v) => t.onChange(v === "on")} />
  );
  const field = (
    <TextField label={search.label} type="text" leading={<SearchIcon />} value={search.value} onChange={(e) => search.onChange(e.target.value)} />
  );
  const count = (short: boolean) => (
    <p className={kind === "glazes" ? "glaze-toolbar__count" : "gl-filterbar__count"} aria-live="polite">
      <strong>{resultCount.toLocaleString()}</strong> of {totalCount.toLocaleString()}{short ? "" : kind === "glazes" ? " glazes" : " combinations"}
    </p>
  );
  if (isCompact) {
    return (
      <div className="gl-legacy">
        <section className={kind === "glazes" ? "glaze-toolbar" : "gl-filterbar"}>
          <div className={kind === "glazes" ? "" : "gl-filterbar__inner"} style={kind === "glazes" ? { display: "contents" } : undefined}>
            {field}
            <div className="gl-filters-row">
              <FiltersSheet activeCount={changed} showLabel={`Show ${resultCount.toLocaleString()}`} onReset={onReset}>
                <FacetPanel facets={facets} layout="sheet" />
                {sort && <LegacySort sort={sort} fill />}
              </FiltersSheet>
              {phoneAction}
              {count(true)}
            </div>
          </div>
        </section>
        {children}
      </div>
    );
  }
  if (kind === "glazes") {
    return (
      <div className="gl-legacy">
        <section className="glaze-toolbar">
          {field}
          <div className="glaze-toolbar__row">{seg(choice("ownership"))}{seg(choice("brand"))}{pair(toggle("favorites"), "All glazes", <FavoriteIcon size={16} />)}</div>
          <div className="glaze-toolbar__row glaze-toolbar__row--split">{sort && <LegacySort sort={sort} />}{count(false)}</div>
        </section>
        {children}
      </div>
    );
  }
  return (
    <div className="gl-legacy">
      <section className="gl-filterbar">
        <div className="gl-filterbar__inner">
          {field}
          <div className="gl-filterbar__row">
            {seg(choice("ownership"))}
            {pair(toggle("favorites"), "All combos", <FavoriteIcon size={16} />)}
            {pair(toggle("official"), "All sources", <VerifiedIcon size={16} />)}
            {tags && <LegacyTags facet={tags} />}
            {glazes.length > 0 && (
              <Button variant="ghost" className="gl-filterbar__facet" aria-expanded={byGlaze} onClick={() => setByGlaze((o) => !o)}>
                By glaze<ChevronDownIcon aria-hidden="true" />
              </Button>
            )}
            <div className="gl-filterbar__summary">
              {changed > 0 && <Button variant="ghost" size="sm" onClick={onReset}>Clear</Button>}
              {count(false)}
            </div>
          </div>
          {byGlaze && (
            <div className="gl-filterbar__glazes">
              {glazes.map((g) => (
                <GlazeCombobox key={g.id} glazes={g.glazes} label={g.label} placeholder="Any" fullWidth clearable value={g.value}
                  onChange={(next) => g.onChange(typeof next === "string" && next ? next : null)} />
              ))}
            </div>
          )}
        </div>
      </section>
      {children}
    </div>
  );
}
