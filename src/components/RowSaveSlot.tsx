/**
 * A row's meta slot that becomes its save mark while the row saves: the one
 * "this row is saving" treatment in Glaze. "Saving…" (or the row's own words,
 * "Adding…", "Importing…") shows after 300 ms, then "✓ Saved" for 2 s
 * (`useSaveState`). The slot keeps the mark's width, so nothing shifts.
 */
import type { ReactNode } from "react";
import { RowSaveMark, type SaveState } from "@tatious/ui";

export function RowSaveSlot({
  state,
  meta,
  savingLabel,
  savedLabel,
}: {
  state: SaveState;
  meta?: ReactNode;
  savingLabel?: ReactNode;
  savedLabel?: ReactNode;
}) {
  return (
    <span className="gl-row-save-slot">
      {state === "idle" ? meta : <RowSaveMark savedLabel={savedLabel} savingLabel={savingLabel} state={state} />}
    </span>
  );
}
