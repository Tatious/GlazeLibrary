/**
 * "Glaze plan" panel on PieceDetailPage.
 *
 * A piece's glaze plan is a list of `PieceGlaze` rows (one glaze, or up to
 * MAX_LAYERS layered in the order they're applied, each with its coats; plus
 * a zone label and notes). This panel
 * lists the rows, provides an add / edit form, and lets the user remove or
 * swap rows or jump to the upload page pre-filled to publish that result.
 *
 * It is also the drop target for Glaze inspo (directly below it): while an
 * item is dragged it shows a slot where the row will go, and a new row
 * arrives with the settle motion (planSettle.ts). The same glaze can be
 * planned more than once (different parts of the piece, or layered later).
 *
 * Owns: form state. Does NOT own piece state: the parent owns the piece and
 * is notified of mutations via `onUpdated`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Menu,
  Panel,
  TextAreaField,
  TextField,
  useToast,
  type ChoiceOption,
  type MenuEntry,
} from "@tatious/ui";
import { useGlazes } from "../../hooks/useGlazeData";
import { updatePiece } from "../../api/piecesApi";
import { planPublish } from "../../lib/piecePublish";
import type { PieceGlaze, PotteryPiece } from "../../types/models";
import { AddIcon, ChevronRightIcon, EditIcon, RemoveIcon, SwapIcon, UploadIcon } from "@tatious/icons";
import { LayerNames, LayerStackEditor, LayerSwatches } from "../layers/Layers";
import { editorLayer, type EditorLayer } from "../layers/layerModel";
import { settlePlanRow } from "./planSettle";

/** An inspo item being dragged toward the plan. */
export interface PlanDrop {
  label: string;
  thumbSrc: string | null;
  /** The pointer is over the plan. */
  over: boolean;
}

/** A row just added from inspo, to bring into view and settle. */
export interface PlanLanding {
  id: number;
  index: number;
  label: string;
  thumbSrc: string | null;
  /** The drag chip's box at the drop; null when added with the button. */
  from: DOMRect | null;
}

interface GlazesSectionProps {
  piece: PotteryPiece;
  onUpdated: (updated: PotteryPiece) => void;
  canEdit?: boolean;
  /** An inspo drag in progress: show the drop slot. */
  drop?: PlanDrop | null;
  /** A row just added from inspo. */
  landing?: PlanLanding | null;
  reducedMotion?: boolean;
}

export function GlazesSection({
  piece,
  onUpdated,
  canEdit = true,
  drop = null,
  landing = null,
  reducedMotion = false,
}: GlazesSectionProps) {
  const toast = useToast();
  const { data: allGlazes } = useGlazes();
  const [isAdding, setIsAdding] = useState(false);
  const [label, setLabel] = useState("");
  // Application order: the base first, the top last.
  const [layers, setLayers] = useState<EditorLayer[]>(() => [editorLayer()]);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  // When non-null, the form edits this existing row instead of adding a new one.
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  // The latest piece, for undoing a removal after later edits.
  const latestPiece = useRef(piece);
  useEffect(() => {
    latestPiece.current = piece;
  }, [piece]);

  const glazeById = useMemo(
    () => new Map((allGlazes ?? []).map((glaze) => [glaze.id, glaze])),
    [allGlazes],
  );
  const glazeOptions = useMemo<ChoiceOption<string>[]>(
    () =>
      [...(allGlazes ?? [])]
        .sort((a, b) => a.brand.localeCompare(b.brand) || a.displayName.localeCompare(b.displayName))
        .map((glaze) => ({
          value: glaze.id,
          label: glaze.displayName,
          textValue: `${glaze.displayName} ${glaze.code ?? ""} ${glaze.series ?? ""} ${(glaze.tags ?? []).join(" ")}`,
          description: glaze.series || undefined,
          group: glaze.brand,
        })),
    [allGlazes],
  );

  const resetForm = () => {
    setIsAdding(false);
    setEditingIndex(null);
    setLabel("");
    setLayers([editorLayer()]);
    setNotes("");
  };

  // Populate the form from an existing row and switch it into edit mode.
  const startEdit = (idx: number) => {
    const row = piece.glazes[idx];
    setEditingIndex(idx);
    setIsAdding(false);
    setLabel(row.label || "");
    setLayers(row.layers.length ? row.layers.map((layer) => editorLayer(layer.glazeId, layer.coats)) : [editorLayer()]);
    setNotes(row.notes || "");
  };

  // Every layer needs its glaze; an empty extra layer blocks saving.
  const formComplete = layers.length > 0 && layers.every((layer) => layer.glazeId);

  // Append a new row, or replace the row being edited when editingIndex is set.
  const handleSubmit = async () => {
    if (!formComplete || isSaving) return;
    setIsSaving(true);
    const entry: PieceGlaze = {
      ...(label.trim() && { label: label.trim() }),
      layers: layers.map((layer) => ({ glazeId: layer.glazeId, coats: layer.coats })),
      ...(notes.trim() && { notes: notes.trim() }),
    };
    try {
      const nextGlazes =
        editingIndex !== null
          ? piece.glazes.map((g, i) => (i === editingIndex ? entry : g))
          : [...piece.glazes, entry];
      const updated = await updatePiece(piece.id, { glazes: nextGlazes });
      onUpdated(updated);
      resetForm();
    } catch (err) {
      console.error("Failed to save glaze:", err);
      toast({ message: "Glaze plan not saved", tone: "danger", action: { label: "Try again", onAction: () => void handleSubmit() } });
    }
    setIsSaving(false);
  };

  const handleRemove = async (idx: number) => {
    const removed = piece.glazes[idx];
    try {
      const updated = await updatePiece(piece.id, {
        glazes: piece.glazes.filter((_, i) => i !== idx),
      });
      onUpdated(updated);
      toast({
        message: "Removed from the glaze plan",
        action: {
          label: "Undo",
          onAction: () => {
            const current = latestPiece.current;
            const restored = [...current.glazes];
            restored.splice(Math.min(idx, restored.length), 0, removed);
            updatePiece(current.id, { glazes: restored })
              .then(onUpdated)
              .catch((err) => {
                console.error("Failed to restore glaze:", err);
                toast({ message: "Glaze not restored. Check your connection.", tone: "danger" });
              });
          },
        },
      });
    } catch (err) {
      console.error("Failed to remove glaze:", err);
      toast({ message: "Glaze not removed", tone: "danger", action: { label: "Try again", onAction: () => void handleRemove(idx) } });
    }
  };

  // Reverse an existing layered row's order of application (with each
  // layer's coats), then persist. Single-glaze rows have nothing to swap.
  const handleSwap = async (idx: number) => {
    const row = piece.glazes[idx];
    if (row.layers.length < 2) return;
    const swapped: PieceGlaze = { ...row, layers: [...row.layers].reverse() };
    try {
      const updated = await updatePiece(piece.id, {
        glazes: piece.glazes.map((g, i) => (i === idx ? swapped : g)),
      });
      onUpdated(updated);
    } catch (err) {
      console.error("Failed to swap glaze layers:", err);
      toast({ message: "Layers not swapped", tone: "danger", action: { label: "Try again", onAction: () => void handleSwap(idx) } });
    }
  };

  const nameOf = (glazeId: string) => glazeById.get(glazeId)?.displayName ?? glazeId;

  // The add / edit form. Rendered in place of a row while editing it, or at
  // the foot of the list when adding a new entry.
  const renderForm = () => (
    <form
      className="ds-inset pieces-plan-form"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <TextField
        label="Zone"
        hint="Optional, e.g. inside or rim"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />

      <LayerStackEditor
        layers={layers}
        onChange={setLayers}
        options={glazeOptions}
        min={1}
        nameOf={nameOf}
        idPrefix="plan-layer"
      />

      <TextAreaField
        label="Glaze plan notes"
        hint="Optional: application details, ideas"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
      />

      <div className="pieces-actions">
        <Button type="submit" size="sm" disabled={!formComplete} loading={isSaving} loadingLabel={editingIndex !== null ? "Saving…" : "Adding…"}>
          {editingIndex !== null ? "Save changes" : "Add to plan"}
        </Button>
        <Button type="button" size="sm" variant="dismiss" disabled={isSaving} onClick={resetForm}>
          Cancel
        </Button>
      </div>
    </form>
  );

  const showAdd = canEdit && !isAdding && editingIndex === null;

  // A row added from inspo lands once it is rendered (the add is optimistic).
  const listRef = useRef<HTMLUListElement>(null);
  const settled = useRef<number | null>(null);
  const rowCount = piece.glazes.length;
  useLayoutEffect(() => {
    if (!landing || settled.current === landing.id) return;
    const row = listRef.current?.children[landing.index];
    if (!(row instanceof HTMLElement)) return;
    settled.current = landing.id;
    return settlePlanRow(row, { ...landing, reducedMotion });
  }, [landing, rowCount, reducedMotion]);

  return (
    <div className="pieces-plan-drop" data-inspo-drop={canEdit ? "" : undefined}>
      <Panel
        title="Glaze plan"
        actions={
          showAdd ? (
            <Button size="sm" variant="secondary" onClick={() => setIsAdding(true)}>
              <AddIcon />
              Add
            </Button>
          ) : undefined
        }
      >
        {piece.glazes.length === 0 && !isAdding && !drop && (
          <p className="pieces-muted">
            {canEdit
              ? "No glaze plan yet. Add a glaze or combination, or add one from your inspo."
              : "No glaze plan has been added."}
          </p>
        )}

        {piece.glazes.length > 0 && (
          <ul ref={listRef} className="pieces-plan" aria-label="Planned glazes">
            {piece.glazes.map((g, i) => {
              if (editingIndex === i) {
                return (
                  <li key={i} className="pieces-plan__row pieces-plan__row--editing">
                    {renderForm()}
                  </li>
                );
              }
              const isCombo = g.layers.length > 1;
              const rowName = g.layers.map((layer) => nameOf(layer.glazeId)).reverse().join(" over ");
              const { shareHref, publishedHref } = planPublish(piece, g);

              const menuItems: MenuEntry[] = [
                { id: "edit", label: "Edit", icon: <EditIcon />, onSelect: () => startEdit(i) },
                ...(isCombo
                  ? [{
                      id: "swap",
                      label: g.layers.length === 2 ? "Swap base and top" : "Reverse layer order",
                      icon: <SwapIcon />,
                      onSelect: () => void handleSwap(i),
                    }]
                  : []),
                { id: "sep", separator: true as const },
                { id: "remove", label: "Remove from plan", icon: <RemoveIcon />, tone: "danger" as const, onSelect: () => void handleRemove(i) },
              ];

              return (
                <li key={i} className="pieces-plan__row">
                  <LayerSwatches glazeIds={g.layers.map((layer) => layer.glazeId)} className="pieces-plan__thumbs" />

                  <div className="pieces-plan__text">
                    {g.label && <span className="pieces-plan__zone">{g.label}</span>}
                    <p className="pieces-plan__names">
                      <LayerNames
                        linkGlazes
                        layers={g.layers.map((layer) => ({
                          glazeId: layer.glazeId,
                          name: nameOf(layer.glazeId),
                          coats: layer.coats,
                        }))}
                      />
                    </p>
                    {g.notes && <p className="pieces-plan__notes">{g.notes}</p>}
                  </div>

                  <div className="pieces-plan__actions">
                    {publishedHref ? (
                      <Link
                        to={publishedHref}
                        className="ds-icon-button ds-icon-button--ghost ds-icon-button--sm"
                        aria-label="View published result"
                        title="View published result"
                      >
                        <ChevronRightIcon />
                      </Link>
                    ) : canEdit ? (
                      <Link
                        to={shareHref}
                        className="ds-icon-button ds-icon-button--ghost ds-icon-button--sm"
                        aria-label="Publish result"
                        title="Publish result"
                      >
                        <UploadIcon />
                      </Link>
                    ) : null}
                    {canEdit && (
                      <Menu
                        label={`Plan actions for ${rowName}`}
                        size="sm"
                        items={menuItems}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Where a dragged inspo item will land: always a new row. */}
        {canEdit && drop && (
          <div className="pieces-plan-slot" data-over={drop.over ? "" : undefined} aria-hidden="true">
            <span className="pieces-plan-slot__thumb">
              {drop.over && drop.thumbSrc ? <img src={drop.thumbSrc} alt="" /> : null}
            </span>
            <span className="pieces-plan-slot__text">{drop.over ? drop.label : "Drop here to add"}</span>
          </div>
        )}

        {canEdit && isAdding && renderForm()}
      </Panel>
    </div>
  );
}
