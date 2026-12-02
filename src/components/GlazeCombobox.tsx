/**
 * Glaze-specialised `<Combobox>` — the picker most of the app uses.
 *
 * Pre-wires the generic primitive with:
 *   - `getLabel`           → `g.displayName`
 *   - `getSearchHaystack`  → code + name + series + brand + tags (case-insensitive)
 *   - `groupBy`            → brand (alpha sections in the panel)
 *   - sort                 → `displayName.localeCompare` within each section
 *   - row renderer         → thumbnail | name (+ mobile subtitle) | brand label | check
 *   - trigger renderer     → 20px thumbnail | displayName | brand label
 *
 * Thumbnails sit on the system's stage colour, so a missing or broken glaze
 * image reads as an empty swatch.
 */

import { useMemo } from "react";
import { CheckIcon } from "@tatious/icons";
import type { Glaze } from "../types/models";
import { getPrimaryImage } from "../utils/glazeUtils";
import { Combobox, type ComboboxProps } from "./Combobox";

type GlazeComboboxProps = Omit<
  ComboboxProps<Glaze>,
  | "items"
  | "getLabel"
  | "getSearchHaystack"
  | "groupBy"
  | "renderRow"
  | "renderTriggerValue"
> & {
  glazes: Glaze[] | undefined;
};

function GlazeThumb({
  glaze,
  size = 24,
}: {
  glaze: Glaze;
  size?: 20 | 24 | 32;
}) {
  const src = getPrimaryImage(glaze);
  const sizeClass =
    size === 20 ? "w-5 h-5" : size === 24 ? "w-6 h-6" : "w-8 h-8";
  return (
    <span className={`gl-glaze-thumb ${sizeClass}`} aria-hidden>
      {src && (
        <img
          src={src}
          alt=""
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      )}
    </span>
  );
}

function BrandLabel({ brand }: { brand: string }) {
  return (
    <span className="gl-brand-label hidden medium:inline">{shortBrand(brand)}</span>
  );
}

/** Compact label for the brand label / section header.
 *  Falls back to the raw value so any future brand still renders, just uppercase. */
function shortBrand(brand: string): string {
  const b = brand?.toLowerCase() ?? "";
  if (b.includes("seattle")) return "SPS";
  if (b.includes("amaco")) return "AMACO";
  if (b.includes("mayco")) return "MAYCO";
  return brand;
}

function renderGlazeRow(
  glaze: Glaze,
  state: { isSelected: boolean; isActive: boolean },
) {
  return (
    <>
      {/* Mobile uses the larger thumbnail + two text lines. */}
      <span className="medium:hidden inline-flex">
        <GlazeThumb glaze={glaze} size={32} />
      </span>
      <span className="hidden medium:inline-flex">
        <GlazeThumb glaze={glaze} size={24} />
      </span>
      <div className="flex-1 min-w-0">
        <p className="gl-glaze-option__name">{glaze.displayName}</p>
        <p className="gl-glaze-option__meta medium:hidden">
          {shortBrand(glaze.brand)} · {glaze.code}
          {glaze.series ? ` · ${glaze.series}` : ""}
        </p>
      </div>
      <BrandLabel brand={glaze.brand} />
      {state.isSelected && <CheckIcon aria-hidden="true" />}
    </>
  );
}

function renderGlazeTrigger(selectedItems: Glaze[]) {
  if (selectedItems.length === 0) return null;
  if (selectedItems.length === 1) {
    const glaze = selectedItems[0];
    return (
      <>
        <GlazeThumb glaze={glaze} size={20} />
        <span className="gl-combobox__text">{glaze.displayName}</span>
        <BrandLabel brand={glaze.brand} />
      </>
    );
  }
  // Multi-select trigger: show count + first 3 thumbnails.
  return (
    <>
      <span className="gl-glaze-thumb-stack">
        {selectedItems.slice(0, 3).map((g) => (
          <GlazeThumb key={g.id} glaze={g} size={20} />
        ))}
      </span>
      <span className="gl-combobox__text">{selectedItems.length} glazes</span>
    </>
  );
}

export function GlazeCombobox({
  glazes,
  placeholder = "Select glaze…",
  searchPlaceholder = "Search glazes…",
  ariaLabel = "Glaze picker",
  emptyMessage = (q) => `No glazes match "${q}"`,
  noItemsMessage = "No glazes loaded yet.",
  ...rest
}: GlazeComboboxProps) {
  const sorted = useMemo(
    () =>
      [...(glazes ?? [])].sort((a, b) =>
        a.displayName.localeCompare(b.displayName),
      ),
    [glazes],
  );

  return (
    <Combobox<Glaze>
      items={sorted}
      getLabel={(g) => g.displayName}
      getSearchHaystack={(g) =>
        // Keep both the full brand and the short alias so users can type either.
        `${g.code ?? ""} ${g.displayName} ${g.series ?? ""} ${g.brand} ${shortBrand(g.brand)} ${(g.tags ?? []).join(" ")}`
      }
      groupBy={(g) => shortBrand(g.brand)}
      renderRow={renderGlazeRow}
      renderTriggerValue={renderGlazeTrigger}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      ariaLabel={ariaLabel}
      emptyMessage={emptyMessage}
      noItemsMessage={noItemsMessage}
      {...rest}
    />
  );
}
