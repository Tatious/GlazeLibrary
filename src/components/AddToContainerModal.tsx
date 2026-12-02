/**
 * Generic "add this glaze/combo to a container" modal.
 *
 * Replaces the duplicated AddToCollectionModal + AddToPieceModal. A container
 * is anything the user can add inspo to — currently `"collection"` (saved
 * inspiration boards) or `"piece"` (active studio log entries).
 *
 * Behavior contract for each kind is declared once in `CONTAINER_BEHAVIORS`
 * below: how to load the list, decide if the item is already in a container,
 * toggle membership, and create a new one seeded with the item.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { AddIcon } from "@tatious/icons";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  EmptyState,
  OptionRow,
  Skeleton,
  Status,
  TextField,
  useLoadingGate,
  useSaveState,
  useToast,
  type StatusTone,
} from "@tatious/ui";
import { useAuth } from "../hooks/useAuth";
import { RowSaveSlot } from "./RowSaveSlot";
import {
  createCollection,
  getCollections,
  updateCollection,
} from "../api/collectionsApi";
import { createPiece, listPieces, getPiece } from "../api/piecesApi";
import { STAGE_LABELS } from "../lib/pieceStages";
import type {
  Collection,
  CollectionItem,
  PieceStage,
  PotteryPiece,
} from "../types/models";

/** Piece stages as DS statuses (greenware → bisque → fired). */
const STAGE_STATUS_TONE: Record<PieceStage, StatusTone> = {
  greenware: "neutral",
  bisqueware: "info",
  fired: "ok",
};

export function PieceStageStatus({ stage }: { stage: PieceStage }) {
  return <Status tone={STAGE_STATUS_TONE[stage]}>{STAGE_LABELS[stage]}</Status>;
}

// =============================================================================
// Public props
// =============================================================================

export type ContainerKind = "collection" | "piece";

export interface AddToContainerModalProps {
  kind: ContainerKind;
  isOpen: boolean;
  onClose: () => void;
  itemType: "glaze" | "combination";
  itemId: string;
  itemName: string;
  /**
   * Optional ref to the element that opened this surface; focus returns to
   * it on close. The picker is a form dialog (a bottom sheet on phones).
   */
  triggerRef?: RefObject<HTMLElement | null>;
}

// =============================================================================
// Behavior contract
// =============================================================================

interface ContainerBehavior<C> {
  /** Single, capitalized noun shown in the header. */
  label: string;
  /** Pluralized lowercase form. */
  plural: string;
  /** Whether the user can create a new empty container from the modal. */
  supportsCreate: boolean;
  /** Fetch all containers owned by the user. */
  load: (userId: string | undefined) => Promise<C[]>;
  /** Is `item` already on this container? */
  contains: (
    container: C,
    item: { type: "glaze" | "combination"; id: string },
  ) => boolean;
  /** Add or remove `item` from `container`. Returns the updated container. */
  toggle: (
    container: C,
    item: { type: "glaze" | "combination"; id: string; action: "add" | "remove" },
    userId: string,
  ) => Promise<C | null>;
  /** Create a new container with the given name (and optionally seed the item). */
  create?: (
    name: string,
    item: { type: "glaze" | "combination"; id: string },
    userId: string | undefined,
  ) => Promise<C>;
  /** Per-container row renderer (icon/badge + name + meta). */
  renderRow: (container: C) => { id: string; name: string; meta?: React.ReactNode };
}

// =============================================================================
// Concrete behaviors
// =============================================================================

const collectionBehavior: ContainerBehavior<Collection> = {
  label: "Collection",
  plural: "collections",
  supportsCreate: true,
  load: (userId) => getCollections(userId),
  contains: (c, item) =>
    c.likes.some((l) => l.type === item.type && l.id === item.id),
  toggle: async (c, item, userId) => {
    const next: CollectionItem[] =
      item.action === "add"
        ? [
            ...c.likes,
            { type: item.type, id: item.id, likedAt: new Date().toISOString() },
          ]
        : c.likes.filter((l) => !(l.type === item.type && l.id === item.id));
    return updateCollection(c.id, { likes: next }, userId);
  },
  create: (name, item, userId) =>
    createCollection(
      name,
      [{ type: item.type, id: item.id, likedAt: new Date().toISOString() }],
      undefined,
      userId,
    ),
  renderRow: (c) => ({
    id: c.id,
    name: c.name,
    meta: `${c.likes.length} item${c.likes.length !== 1 ? "s" : ""}`,
  }),
};

const pieceBehavior: ContainerBehavior<PotteryPiece> = {
  label: "Piece",
  plural: "pieces",
  supportsCreate: true,
  load: async (userId) => {
    if (!userId) return [];
    const all = await listPieces(userId);
    return all.filter((p) => !p.isArchived);
  },
  // The piece's `inspoLikes` is a denormalized read-only mirror of its
  // attached inspo collection's likes — inlined on every GET so this check
  // doesn't need a second request per row.
  contains: (p, item) =>
    (p.inspoLikes || []).some((i) => i.type === item.type && i.id === item.id),
  // Mutations go through the collections API on the piece's inspo
  // collection. We refetch the piece after writing so the next render sees
  // the updated `inspoLikes`.
  toggle: async (p, item, userId) => {
    if (!p.inspoCollectionId) return p;
    const current = p.inspoLikes || [];
    const next: CollectionItem[] =
      item.action === "add"
        ? current.some((l) => l.type === item.type && l.id === item.id)
          ? current
          : [
              ...current,
              {
                type: item.type,
                id: item.id,
                likedAt: new Date().toISOString(),
              },
            ]
        : current.filter((l) => !(l.type === item.type && l.id === item.id));
    await updateCollection(p.inspoCollectionId, { likes: next }, userId);
    return getPiece(p.id);
  },
  // Creates a name-only piece, then seeds its inspo collection with the
  // item. The server auto-provisions `inspoCollectionId` on piece create,
  // so the second step is a normal collection update.
  create: async (name, item, userId) => {
    const piece = await createPiece({ name });
    if (piece.inspoCollectionId && userId) {
      await updateCollection(
        piece.inspoCollectionId,
        {
          likes: [
            { type: item.type, id: item.id, likedAt: new Date().toISOString() },
          ],
        },
        userId,
      );
      return getPiece(piece.id);
    }
    return piece;
  },
  renderRow: (p) => ({
    id: p.id,
    name: p.name,
    meta: <PieceStageStatus stage={p.currentStage} />,
  }),
};

const BEHAVIORS = {
  collection: collectionBehavior,
  piece: pieceBehavior,
} as const;

// =============================================================================
// Component
// =============================================================================

export function AddToContainerModal({
  kind,
  isOpen,
  onClose,
  itemType,
  itemId,
  itemName,
  triggerRef,
}: AddToContainerModalProps) {
  const behavior = BEHAVIORS[kind] as ContainerBehavior<Collection | PotteryPiece>;
  const { user } = useAuth();
  const toast = useToast();
  const reactId = useId();
  const [containers, setContainers] = useState<Array<Collection | PotteryPiece>>([]);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  // One save treatment for every Glaze row: the row's meta slot says "Saving…"
  // after 300 ms, then "✓ Added" / "✓ Removed" for 2 s (the dialog stays open, so no toast).
  const rowSave = useSaveState({ retries: [] });
  const [toggling, setToggling] = useState<{ id: string; added: boolean } | null>(null);
  // The first load of each opening shows a skeleton by the loading rule; a reload keeps the list.
  const [loaded, setLoaded] = useState(false);
  const loadGate = useLoadingGate(isOpen && !loaded);
  // The list replaces the loading spinner after the dialog has placed its
  // initial focus, which removes the focused node. Once a load finishes, move
  // focus to the first actionable row (create, the first checkbox, or the
  // empty state's action) so keyboard and screen-reader users land inside.
  const bodyRef = useRef<HTMLDivElement>(null);
  const focusAfterLoad = useRef(false);
  const [loadCount, setLoadCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const list = await behavior.load(user?.uid);
      setContainers(list);
    } finally {
      setLoaded(true);
      setLoadCount((count) => count + 1);
    }
  }, [behavior, user?.uid]);

  useEffect(() => {
    if (!isOpen) return;
    setIsCreatingNew(false);
    setNewName("");
    setSearch("");
    setLoaded(false);
    focusAfterLoad.current = true;
    load();
  }, [isOpen, load]);

  useEffect(() => {
    if (!isOpen || !focusAfterLoad.current || loadGate.holding) return;
    focusAfterLoad.current = false;
    if (isCreatingNew) return;
    const first = bodyRef.current?.querySelector<HTMLElement>(
      "button:not([disabled]), input:not([disabled]):not([type='search'])",
    );
    first?.focus();
    // Runs once per finished load, after the list has replaced the skeleton.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCount, loadGate.holding]);

  const handleToggle = (container: Collection | PotteryPiece) => {
    if (!user || rowSave.pending) return;
    const already = behavior.contains(container, { type: itemType, id: itemId });
    setToggling({ id: container.id, added: !already });
    void rowSave.run(async () => {
      const updated = await behavior.toggle(
        container,
        { type: itemType, id: itemId, action: already ? "remove" : "add" },
        user.uid,
      );
      if (updated) {
        setContainers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      }
    });
  };

  const handleCreateAndAdd = async () => {
    if (!newName.trim() || !behavior.create || isCreating) return;
    setIsCreating(true);
    try {
      const created = await behavior.create(
        newName.trim(),
        { type: itemType, id: itemId },
        user?.uid,
      );
      const createdName =
        created && "name" in created
          ? (created as Collection | PotteryPiece).name
          : behavior.label.toLowerCase();
      toast({ message: `Created “${createdName}” and added`, duration: 2000 });
      await load();
      setIsCreatingNew(false);
      setNewName("");
    } finally {
      setIsCreating(false);
    }
  };

  const titleId = `add-to-container-${reactId}`;
  const descriptionId = `${titleId}-item`;
  const labelLower = behavior.label.toLowerCase();
  const showSearch = !loadGate.holding && !isCreatingNew && containers.length > 5;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return containers;
    return containers.filter((c) =>
      behavior.renderRow(c).name.toLowerCase().includes(q),
    );
  }, [containers, search, behavior]);

  const creating = isCreatingNew && behavior.supportsCreate;

  return (
    <DialogSurface
      open={isOpen}
      onClose={onClose}
      tier="form"
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
      returnFocusRef={triggerRef}
      busy={isCreating}
    >
      <DialogHeader
        title={creating ? `New ${labelLower}` : `Add to ${labelLower}`}
        titleId={titleId}
        description={itemName}
        descriptionId={descriptionId}
        onClose={onClose}
      />

      <DialogBody>
        <div ref={bodyRef} className="gl-dialog-body">
        {loadGate.holding ? (
          <Skeleton variant="rows" count={3} label={`Loading ${behavior.plural}`} />
        ) : creating ? (
          <TextField
            label={`${behavior.label} name`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCreateAndAdd();
              }
            }}
            autoFocus
            autoComplete="off"
            hint={`${itemName} is added to it straight away.`}
          />
        ) : containers.length === 0 ? (
          <EmptyState
            title={`No ${behavior.plural} yet`}
            action={
              behavior.supportsCreate ? (
                <Button onClick={() => setIsCreatingNew(true)}>
                  <AddIcon aria-hidden="true" />
                  Create your first {labelLower}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {showSearch && (
              <TextField
                type="search"
                label={`Search ${behavior.plural}`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            )}

            <div className="ds-option-list">
              {behavior.supportsCreate && (
                <button
                  type="button"
                  className="ds-option-row gl-option-action"
                  onClick={() => setIsCreatingNew(true)}
                >
                  <span className="ds-option-row__leading" aria-hidden="true">
                    <AddIcon />
                  </span>
                  <span className="ds-option-row__text">
                    <span className="ds-option-row__label">
                      Create new {labelLower}
                    </span>
                  </span>
                </button>
              )}

              {filtered.length === 0 ? (
                <p className="gl-dialog-message">
                  No {behavior.plural} match “{search}”
                </p>
              ) : (
                filtered.map((container) => {
                  const row = behavior.renderRow(container);
                  const added = behavior.contains(container, {
                    type: itemType,
                    id: itemId,
                  });
                  // Rows stay enabled while one saves (handleToggle ignores
                  // repeat presses), so the ticked checkbox keeps focus.
                  return (
                    <div key={container.id} className={["gl-option-slot", loadGate.arriveClass].filter(Boolean).join(" ")}>
                      <OptionRow
                        control="checkbox"
                        label={row.name}
                        meta={
                          <RowSaveSlot
                            meta={row.meta}
                            savedLabel={toggling?.added === false ? "Removed" : "Added"}
                            state={toggling?.id === container.id ? rowSave.state : "idle"}
                          />
                        }
                        // The change applies at once; a failed save puts it back.
                        selected={toggling?.id === container.id && rowSave.pending ? toggling.added : added}
                        onSelectedChange={() => handleToggle(container)}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
        </div>
      </DialogBody>

      <DialogFooter>
        {creating ? (
          <>
            <Button
              variant="secondary"
              disabled={isCreating}
              onClick={() => {
                setIsCreatingNew(false);
                setNewName("");
              }}
            >
              Back
            </Button>
            <Button
              onClick={handleCreateAndAdd}
              disabled={!newName.trim()}
              loading={isCreating}
              loadingLabel="Creating…"
            >
              Create &amp; add
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        )}
      </DialogFooter>
    </DialogSurface>
  );
}

