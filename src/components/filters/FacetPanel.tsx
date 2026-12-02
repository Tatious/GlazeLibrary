/**
 * Every facet of a catalog, stacked in sections: the Filters sheet's body and
 * the facet sidebar. Choices are segmented (tiles in the narrow sidebar),
 * on/off filters are chips, tags are the tag chooser, glaze positions are
 * glaze pickers. Changes apply as they're made.
 */

import { Button, SegmentedControl } from "@tatious/ui";
import { GlazeCombobox } from "../GlazeCombobox";
import type { CatalogFacet, GlazeFacet, ToggleFacet } from "./catalogModel";
import { FilterChip } from "./FilterChip";
import { TagChooser } from "./TagChooser";

interface FacetPanelProps {
  facets: CatalogFacet[];
  /** `sheet`: the Filters sheet; `sidebar`: the narrow facet column. */
  layout: "sheet" | "sidebar";
}

export function FacetPanel({ facets, layout }: FacetPanelProps) {
  const toggles = facets.filter((facet): facet is ToggleFacet => facet.kind === "toggle");
  const glazes = facets.filter((facet): facet is GlazeFacet => facet.kind === "glaze");
  const sidebar = layout === "sidebar";

  return (
    <div className={`gl-facets gl-facets--${layout}`}>
      {facets.map((facet) => {
        if (facet.kind === "choice") {
          return (
            <section key={facet.id} className="gl-facet" aria-label={facet.label}>
              <h3 className="gl-facet__title">{facet.label}</h3>
              <SegmentedControl
                ariaLabel={facet.label}
                value={facet.value}
                onValueChange={facet.onChange}
                fill
                columns={sidebar && facet.options.length > 3 ? 2 : undefined}
                options={facet.options.map((option) => ({
                  value: option.value,
                  label: sidebar ? (option.short ?? option.label) : option.label,
                  icon: option.icon,
                }))}
              />
            </section>
          );
        }
        if (facet.kind === "toggle" && facet === toggles[0]) {
          return (
            <section key="toggles" className="gl-facet" aria-label="Show only">
              <h3 className="gl-facet__title">Show only</h3>
              <div className="gl-facet__chips">
                {toggles.map((toggle) => (
                  <FilterChip key={toggle.id} pressed={toggle.on} onPressedChange={toggle.onChange} icon={toggle.icon}>
                    {toggle.label}
                  </FilterChip>
                ))}
              </div>
            </section>
          );
        }
        if (facet.kind === "tags") {
          return (
            <section key={facet.id} className="gl-facet" aria-label={facet.label}>
              {/* The head keeps its height whether or not Clear shows. */}
              <div className="gl-facet__head">
                <h3 className="gl-facet__title">
                  {facet.label}
                  {facet.selected.length > 0 && (
                    <span className="gl-facet__count">
                      {facet.selected.length}
                      <span className="ds-visually-hidden"> selected</span>
                    </span>
                  )}
                </h3>
                {facet.selected.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => facet.onChange([])}>
                    Clear tags
                  </Button>
                )}
              </div>
              <TagChooser
                compact={sidebar}
                available={facet.available}
                selected={facet.selected}
                onToggle={(tag) =>
                  facet.onChange(
                    facet.selected.includes(tag)
                      ? facet.selected.filter((t) => t !== tag)
                      : [...facet.selected, tag],
                  )
                }
              />
            </section>
          );
        }
        if (facet.kind === "glaze" && facet === glazes[0]) {
          return (
            <section key="glazes" className="gl-facet" aria-label="By glaze">
              <h3 className="gl-facet__title">By glaze</h3>
              <div className="gl-facet__glazes">
                {glazes.map((glaze) => (
                  <GlazeCombobox
                    key={glaze.id}
                    glazes={glaze.glazes}
                    label={glaze.label}
                    placeholder="Any"
                    fullWidth
                    clearable
                    value={glaze.value}
                    onChange={(next) => glaze.onChange(typeof next === "string" && next ? next : null)}
                  />
                ))}
              </div>
            </section>
          );
        }
        return null;
      })}
    </div>
  );
}
