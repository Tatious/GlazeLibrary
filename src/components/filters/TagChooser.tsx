/**
 * Pick tags from the catalog's vocabulary: a search field, then the tags as
 * fixed-width filter chips, grouped by first letter (or in one wrap when
 * `compact`). Used live in the Filters sheet and the facet sidebar. Nothing
 * appears or disappears above the chips as tags are picked, so they never
 * move under the pointer.
 */

import { useId, useMemo, useState } from "react";
import { TextField } from "@tatious/ui";
import { FilterChip } from "./FilterChip";
import { tagLabel } from "./catalogModel";

interface TagChooserProps {
  available: string[];
  selected: string[];
  onToggle: (tag: string) => void;
  /** One wrap of chips without letter headings (narrow columns). */
  compact?: boolean;
}


export function TagChooser({ available, selected, onToggle, compact = false }: TagChooserProps) {
  const [search, setSearch] = useState("");
  const id = useId();

  const { groups, matches } = useMemo(() => {
    const query = search.toLowerCase();
    const filtered = available.filter((tag) => tag && tag.toLowerCase().includes(query));
    const grouped = filtered.reduce<Record<string, string[]>>((acc, tag) => {
      (acc[tag.charAt(0).toUpperCase()] ??= []).push(tag);
      return acc;
    }, {});
    return {
      groups: Object.keys(grouped)
        .sort()
        .map((letter) => ({ letter, tags: grouped[letter] })),
      matches: filtered,
    };
  }, [available, search]);

  const chip = (tag: string) => (
    <FilterChip key={tag} pressed={selected.includes(tag)} onPressedChange={() => onToggle(tag)}>
      {tagLabel(tag)}
    </FilterChip>
  );

  return (
    <div className={`gl-tag-chooser${compact ? " gl-tag-chooser--compact" : ""}`}>
      <TextField
        type="search"
        label="Find a tag"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoComplete="off"
      />
      {matches.length === 0 ? (
        <p className="gl-dialog-message">{search ? `No tags match “${search}”` : "No tags yet"}</p>
      ) : compact ? (
        <div className="gl-tag-group__chips" role="group" aria-label="Tags">
          {matches.map(chip)}
        </div>
      ) : (
        <div className="gl-tag-groups">
          {groups.map(({ letter, tags }) => (
            <section key={letter} className="gl-tag-group" aria-labelledby={`${id}-${letter}`}>
              <h3 id={`${id}-${letter}`}>{letter}</h3>
              <div className="gl-tag-group__chips">{tags.map(chip)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
