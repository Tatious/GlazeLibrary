/**
 * BatchAddBar — the design system's sticky action bar (`.ds-sticky-action`)
 * that appears when the user is in grid-selection mode on a list page
 * (Glazes, Combinations). It sits in the page flow at the end of the list
 * and sticks above the phone tab bar, so it reserves its own room.
 *
 * Two visual modes:
 *
 * - **Free-form**: the user entered select mode manually. Bar shows the
 *   selection count and two trigger buttons: "Add to piece" / "Add to
 *   collection", each opening a small popover with a searchable list of
 *   targets.
 *
 * - **Pinned**: the user landed here from a piece/collection detail page
 *   via `?addTo=piece:{id}`. Bar shows the target's name and a single
 *   "Add N to {name}" button — no picker needed.
 *
 * After a successful add: a DS toast, then clear the selection. If
 * pinned, also navigate back to the detail page.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { createCollection, getCollections, updateCollection } from "../api/collectionsApi";
import { createPiece, getPiece, listPieces } from "../api/piecesApi";
import { AddIcon } from "@tatious/icons";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  TextField,
  useToast,
  Skeleton,
  useLoadingGate,
  useSaveState,
} from "@tatious/ui";
import { PieceStageStatus } from "./AddToContainerModal";
import { RowSaveSlot } from "./RowSaveSlot";
import type {
  Collection,
  CollectionItem,
  PotteryPiece,
} from "../types/models";
import type { PinnedTarget, SelectionStore } from "../hooks/useBatchSelect";
import { useSelectedItems } from "../hooks/useBatchSelect";

type ItemType = "glaze" | "combination";

/** A single selected item, derived from a canonical `${type}:${id}` key. */
export interface SelectedItem {
  type: ItemType;
  id: string;
}

export interface BatchAddBarProps {
  /** Selection store (ref-stable). The bar subscribes internally so it
   *  re-renders on every selection change without re-rendering the parent
   *  page's grid of cards. */
  store: SelectionStore;
  /** Which kind of items this bar is operating on. */
  itemType: ItemType;
  /** Pinned target from the URL, if any (single-button mode). */
  pinned: PinnedTarget | null;
  /** Cancel button — clear selection and exit select mode. */
  onCancel: () => void;
  /** After a successful add, called to clear the selection but stay in mode. */
  onAdded: () => void;
  /** Called when the pinned target is consumed (drops `addTo` from URL). */
  onClearPinned: () => void;
}

export function BatchAddBar({
  store,
  itemType,
  pinned,
  onCancel,
  onAdded,
  onClearPinned,
}: BatchAddBarProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [picker, setPicker] = useState<"piece" | "collection" | null>(null);
  const [pieces, setPieces] = useState<PotteryPiece[] | null>(null);
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  // The row that was pressed shows "Adding…" in its meta slot (RowSaveSlot,
  // the one Glaze row treatment); the others ignore presses meanwhile.
  const [pressedId, setPressedId] = useState<string | null>(null);
  const rowSave = useSaveState({ retries: [] });
  // The picker's first load holds a skeleton by the loading rule.
  const loadGate = useLoadingGate(loading);
  const toast = useToast();
  // Inline "+ New {kind}" UX: when the user clicks the footer in either
  // picker, we swap that footer for a name input + Create button. State is
  // shared across pickers (only one is ever open) and reset every time the
  // popover opens/closes.
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  // Per-trigger refs so the PickerSurface can anchor (desktop) under the
  // exact button that opened it. On mobile the surface collapses to a
  // bottom sheet and the ref is ignored.
  const pieceTriggerRef = useRef<HTMLButtonElement>(null);
  const collectionTriggerRef = useRef<HTMLButtonElement>(null);

  // Live selection — subscribing here (not in the page) keeps the page's
  // grid of cards out of the re-render path on every toggle.
  const items = useSelectedItems(store, itemType);
  const count = items.length;

  // Reset the inline-create UI whenever the picker opens/closes or swaps
  // between piece/collection — nothing more annoying than a stale draft.
  useEffect(() => {
    setCreating(false);
    setNewName("");
  }, [picker]);

  // Lazy-load targets when a picker opens.
  useEffect(() => {
    if (!picker || !user?.uid) return;
    setLoading(true);
    (async () => {
      try {
        if (picker === "piece" && pieces === null) {
          const all = await listPieces(user.uid);
          setPieces(all.filter((p) => !p.isArchived));
        }
        if (picker === "collection" && collections === null) {
          setCollections(await getCollections(user.uid));
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [picker, user?.uid, pieces, collections]);

  const showToast = useCallback(
    (msg: string) => toast({ message: msg, duration: 2500 }),
    [toast],
  );
  // "<Thing> not <done>", with Try again as the one action (x-patterns-01).
  const itemNoun = itemType === "glaze" ? "Glaze" : "Combination";
  const showFailure = useCallback(
    (message: string, retry: () => void) =>
      toast({ tone: "danger", message, action: { label: "Try again", onAction: retry } }),
    [toast],
  );

  // Merge `items` into a piece's inspo collection (dedup, preserve order).
  // The piece's `inspoCollectionId` is the source of truth; the piece's
  // `inspoLikes` field is a denormalized read-only mirror, so we refetch
  // after the write to keep callers (and the picker) consistent.
  const addToPiece = useCallback(
    async (pieceId: string, pieceName: string, fromRow = false) => {
      if (!user || busy || count === 0) return;
      setBusy(true);
      try {
        const piece = await getPiece(pieceId);
        const inspoId = piece.inspoCollectionId;
        if (!inspoId) {
          // Should never happen post-backfill, but bail rather than silently
          // dropping the add.
          throw new Error(`Piece ${pieceId} has no inspo collection`);
        }
        const current = piece.inspoLikes ?? [];
        const existing = new Set(current.map((i) => `${i.type}:${i.id}`));
        const toAdd: CollectionItem[] = items
          .filter((it) => !existing.has(`${it.type}:${it.id}`))
          .map((it) => ({
            type: it.type,
            id: it.id,
            likedAt: new Date().toISOString(),
          }));
        if (toAdd.length > 0) {
          await updateCollection(
            inspoId,
            { likes: [...current, ...toAdd] },
            user.uid,
          );
        }
        const skipped = count - toAdd.length;
        showToast(
          toAdd.length === 0
            ? `Already in ${pieceName}`
            : skipped > 0
              ? `Added ${toAdd.length} to ${pieceName} (${skipped} already there)`
              : `Added ${toAdd.length} to ${pieceName}`,
        );
        // Drop the cached piece list so the next picker open reflects the
        // updated inspo counts (the picker reads `piece.inspoLikes`).
        setPieces(null);
        setPicker(null);
        onAdded();
        if (pinned?.kind === "piece" && pinned.id === pieceId) {
          onClearPinned();
          // Bounce back so the user sees the inspo they just added.
          navigate(`/pieces/${pieceId}`);
        }
      } catch (err) {
        console.error("Batch add to piece failed:", err);
        // A row says "Not saved" where it was pressed; the pinned button uses a toast.
        if (fromRow) throw err;
        showFailure(`${itemNoun}${count === 1 ? "" : "s"} not added`, () => void addToPiece(pieceId, pieceName));
      } finally {
        setBusy(false);
      }
    },
    [busy, count, items, user, pinned, onAdded, onClearPinned, navigate, showToast, showFailure, itemNoun],
  );

  // Merge `items` into a collection's likes (dedup).
  const addToCollection = useCallback(
    async (collectionId: string, collectionName: string, fromRow = false) => {
      if (!user || busy || count === 0) return;
      const target = collections?.find((c) => c.id === collectionId);
      if (!target) return;
      setBusy(true);
      try {
        const existing = new Set(target.likes.map((l) => `${l.type}:${l.id}`));
        const toAdd: CollectionItem[] = items
          .filter((it) => !existing.has(`${it.type}:${it.id}`))
          .map((it) => ({
            type: it.type,
            id: it.id,
            likedAt: new Date().toISOString(),
          }));
        if (toAdd.length > 0) {
          await updateCollection(
            collectionId,
            { likes: [...target.likes, ...toAdd] },
            user.uid,
          );
          // Refresh the cached list so the next picker open shows the new counts.
          setCollections((prev) =>
            prev?.map((c) =>
              c.id === collectionId
                ? { ...c, likes: [...c.likes, ...toAdd] }
                : c,
            ) ?? null,
          );
        }
        const skipped = count - toAdd.length;
        showToast(
          toAdd.length === 0
            ? `Already in ${collectionName}`
            : skipped > 0
              ? `Added ${toAdd.length} to ${collectionName} (${skipped} already there)`
              : `Added ${toAdd.length} to ${collectionName}`,
        );
        setPicker(null);
        onAdded();
        if (pinned?.kind === "collection" && pinned.id === collectionId) {
          onClearPinned();
          navigate(`/collections/${collectionId}`);
        }
      } catch (err) {
        console.error("Batch add to collection failed:", err);
        if (fromRow) throw err;
        showFailure(`${itemNoun}${count === 1 ? "" : "s"} not added`, () => void addToCollection(collectionId, collectionName));
      } finally {
        setBusy(false);
      }
    },
    [
      showFailure,
      itemNoun,
      busy,
      count,
      items,
      user,
      collections,
      pinned,
      onAdded,
      onClearPinned,
      navigate,
      showToast,
    ],
  );

  // Create a brand-new piece with the selected items already attached as
  // inspo. Two round-trips: POST piece (server eagerly creates an empty
  // inspo collection), then PUT that collection's likes. Toast + close on
  // success. Failures roll back nothing because we never mutated local
  // state until the response arrived.
  const createPieceWithItems = useCallback(async () => {
    if (!user || busy || count === 0 || !newName.trim()) return;
    setBusy(true);
    try {
      const piece = await createPiece({ name: newName.trim() });
      const likes: CollectionItem[] = items.map((it) => ({
        type: it.type,
        id: it.id,
        likedAt: new Date().toISOString(),
      }));
      if (piece.inspoCollectionId) {
        await updateCollection(
          piece.inspoCollectionId,
          { likes },
          user.uid,
        );
      }
      // Bounce to the new piece — the destination is its own confirmation,
      // and the unmount cleans up select mode + the picker. Mirrors the
      // pinned-add path.
      onAdded();
      navigate(`/pieces/${piece.id}`);
    } catch (err) {
      console.error("Create piece + add failed:", err);
      setBusy(false);
      showFailure("Piece not created", () => void createPieceWithItems());
    }
  }, [user, busy, count, newName, items, onAdded, navigate, showFailure]);

  // Create a brand-new collection with the selected items already in its
  // `likes`. Single POST (createCollection accepts a `likes` array).
  const createCollectionWithItems = useCallback(async () => {
    if (!user || busy || count === 0 || !newName.trim()) return;
    setBusy(true);
    try {
      const likes: CollectionItem[] = items.map((it) => ({
        type: it.type,
        id: it.id,
        likedAt: new Date().toISOString(),
      }));
      const created = await createCollection(
        newName.trim(),
        likes,
        undefined,
        user.uid,
      );
      // Bounce to the new collection — same reasoning as the piece path.
      onAdded();
      navigate(`/collections/${created.id}`);
    } catch (err) {
      console.error("Create collection + add failed:", err);
      setBusy(false);
      showFailure("Collection not created", () => void createCollectionWithItems());
    }
  }, [user, busy, count, newName, items, onAdded, navigate, showFailure]);

  // Resolve the pinned target's display name once it's been loaded.
  const pinnedName = useMemo(() => {
    if (!pinned) return null;
    if (pinned.kind === "piece") {
      return pieces?.find((p) => p.id === pinned.id)?.name ?? null;
    }
    return collections?.find((c) => c.id === pinned.id)?.name ?? null;
  }, [pinned, pieces, collections]);

  // What's already in the pinned target: those cards read "In <name>" and
  // can't be picked again, so nothing is added twice.
  const pinnedKeys = useMemo(() => {
    if (!pinned) return null;
    const likes =
      pinned.kind === "piece"
        ? pieces?.find((p) => p.id === pinned.id)?.inspoLikes
        : collections?.find((c) => c.id === pinned.id)?.likes;
    return likes ? likes.map((like) => `${like.type}:${like.id}`) : null;
  }, [pinned, pieces, collections]);
  useEffect(() => {
    if (pinnedKeys && pinnedName) store.setLocked(pinnedKeys, pinnedName);
  }, [store, pinnedKeys, pinnedName]);
  useEffect(() => () => store.setLocked([], ""), [store]);

  // Picking for a piece or collection is a round trip: Cancel (or Done,
  // before anything is picked) goes back to it.
  const pinnedHref = pinned ? `/${pinned.kind === "piece" ? "pieces" : "collections"}/${pinned.id}` : null;
  const leave = pinnedHref ? () => navigate(pinnedHref) : onCancel;
  const leaveLabel = pinned && count === 0 ? "Done" : "Cancel";
  const pickNoun = itemType === "glaze" ? "glazes" : "combos";

  // Auto-load the pinned target's name on mount (so the button label reads
  // correctly before the user interacts with anything).
  useEffect(() => {
    if (!pinned || !user?.uid) return;
    (async () => {
      if (pinned.kind === "piece" && pieces === null) {
        const all = await listPieces(user.uid);
        setPieces(all.filter((p) => !p.isArchived));
      }
      if (pinned.kind === "collection" && collections === null) {
        setCollections(await getCollections(user.uid));
      }
    })();
  }, [pinned, user?.uid, pieces, collections]);

  const handlePinnedAdd = () => {
    if (!pinned) return;
    if (pinned.kind === "piece") {
      addToPiece(pinned.id, pinnedName ?? "piece");
    } else {
      addToCollection(pinned.id, pinnedName ?? "collection");
    }
  };

  const pickerTitleId = "batch-add-picker-title";
  const pickerLabel = picker === "piece" ? "piece" : "collection";
  const submitCreate = () => {
    if (picker === "piece") createPieceWithItems();
    else createCollectionWithItems();
  };
  const cancelCreate = () => {
    if (busy) return;
    setCreating(false);
    setNewName("");
  };

  return (
    <>
      <div
        className="ds-sticky-action gl-batchbar"
        role="region"
        aria-label="Selection"
      >
        <div className="gl-batchbar__inner">
          {/* Status row — count + cancel. Always visible so the user always
              knows they're in select mode and can leave it. */}
          <div className="gl-batchbar__status">
            <span aria-live="polite">
              {pinned ? (
                count === 0 ? (
                  <>Pick {pickNoun} for <strong>{pinnedName ?? `this ${pinned.kind}`}</strong></>
                ) : (
                  <>{count} selected for <strong>{pinnedName ?? `this ${pinned.kind}`}</strong></>
                )
              ) : count === 0 ? (
                "Select items"
              ) : (
                `${count} selected`
              )}
            </span>
            <Button variant="dismiss" size="sm" onClick={leave}>
              {leaveLabel}
            </Button>
          </div>

          {/* Action row. Hidden when nothing is selected so the user isn't
              staring at disabled buttons the moment they enter select mode. */}
          <div className="gl-batchbar__actions">
            <Button
              variant="dismiss"
              className="gl-batchbar__cancel"
              onClick={leave}
            >
              {leaveLabel}
            </Button>
            {count > 0 &&
              (pinned ? (
                <Button onClick={handlePinnedAdd} loading={busy} loadingLabel="Adding…">
                  {`Add ${count} to ${pinnedName ?? pinned.kind}`}
                </Button>
              ) : (
                <>
                  <Button
                    ref={collectionTriggerRef}
                    variant="secondary"
                    aria-haspopup="dialog"
                    onClick={() => {
                      if (!busy) setPicker((p) => (p === "collection" ? null : "collection"));
                    }}
                  >
                    Add to collection
                  </Button>
                  <Button
                    ref={pieceTriggerRef}
                    aria-haspopup="dialog"
                    onClick={() => {
                      if (!busy) setPicker((p) => (p === "piece" ? null : "piece"));
                    }}
                  >
                    Add to piece
                  </Button>
                </>
              ))}
          </div>
        </div>
      </div>

      {/* Target picker — a form dialog (bottom sheet on phones) with scrim,
          Esc-to-close, focus trap and focus return to its trigger. */}
      {!pinned && (
        <DialogSurface
          open={picker !== null}
          onClose={() => setPicker(null)}
          tier="form"
          ariaLabelledBy={pickerTitleId}
          returnFocusRef={
            picker === "piece" ? pieceTriggerRef : collectionTriggerRef
          }
          busy={busy && creating}
        >
          <DialogHeader
            title={
              creating
                ? `New ${pickerLabel}`
                : `Add ${count} ${count === 1 ? "item" : "items"} to ${
                    picker === "piece" ? "a piece" : "a collection"
                  }`
            }
            titleId={pickerTitleId}
            description={
              creating
                ? `The ${count === 1 ? "selected item is" : `${count} selected items are`} added to it.`
                : undefined
            }
            onClose={() => setPicker(null)}
          />

          <DialogBody>
            {loadGate.holding ? (
              <Skeleton variant="rows" count={3} label={`Loading ${pickerLabel}s`} />
            ) : creating ? (
              <TextField
                label={picker === "piece" ? "Piece name" : "Collection name"}
                autoFocus
                autoComplete="off"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitCreate();
                  } else if (e.key === "Escape") {
                    // Escape leaves the form, not the whole picker.
                    e.preventDefault();
                    e.stopPropagation();
                    cancelCreate();
                  }
                }}
              />
            ) : (
              <div className="ds-option-list">
                <button
                  type="button"
                  className="ds-option-row gl-option-action"
                  onClick={() => setCreating(true)}
                >
                  <span className="ds-option-row__leading" aria-hidden="true">
                    <AddIcon />
                  </span>
                  <span className="ds-option-row__text">
                    <span className="ds-option-row__label">
                      Create new {pickerLabel}
                    </span>
                  </span>
                </button>
                {picker === "piece" ? (
                  (pieces?.length ?? 0) === 0 ? (
                    <p className="gl-dialog-message">No active pieces yet.</p>
                  ) : (
                    pieces!.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="ds-option-row gl-option-action"
                        onClick={() => {
                          if (busy || rowSave.pending) return;
                          setPressedId(p.id);
                          void rowSave.run(() => addToPiece(p.id, p.name, true));
                        }}
                      >
                        <span className="ds-option-row__text">
                          <span className="ds-option-row__label">{p.name}</span>
                        </span>
                        <span className="ds-option-row__meta">
                          <RowSaveSlot
                            meta={<PieceStageStatus stage={p.currentStage} />}
                            savedLabel="Added"
                            savingLabel="Adding…"
                            state={pressedId === p.id ? rowSave.state : "idle"}
                          />
                        </span>
                      </button>
                    ))
                  )
                ) : (collections?.length ?? 0) === 0 ? (
                  <p className="gl-dialog-message">No collections yet.</p>
                ) : (
                  collections!.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="ds-option-row gl-option-action"
                      onClick={() => {
                        if (busy || rowSave.pending) return;
                        setPressedId(c.id);
                        void rowSave.run(() => addToCollection(c.id, c.name, true));
                      }}
                    >
                      <span className="ds-option-row__text">
                        <span className="ds-option-row__label">{c.name}</span>
                      </span>
                      <span className="ds-option-row__meta">
                        <RowSaveSlot
                          meta={<>{c.likes.length} item{c.likes.length === 1 ? "" : "s"}</>}
                          savedLabel="Added"
                          savingLabel="Adding…"
                          state={pressedId === c.id ? rowSave.state : "idle"}
                        />
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </DialogBody>

          {creating && (
            <DialogFooter>
              <Button variant="dismiss" disabled={busy} onClick={cancelCreate}>
                Back
              </Button>
              <Button
                onClick={submitCreate}
                disabled={!newName.trim()}
                loading={busy}
                loadingLabel="Creating…"
              >
                Create &amp; add
              </Button>
            </DialogFooter>
          )}
        </DialogSurface>
      )}
    </>
  );
}
