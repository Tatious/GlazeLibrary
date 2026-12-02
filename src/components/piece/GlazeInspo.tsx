/**
 * "Glaze inspo" panel on PieceDetailPage: glazes and combinations saved as
 * ideas for the piece (its attached inspo collection). It sits directly under
 * the Glaze plan. Each tile has "Add to plan" (with a quiet "In plan ×2"
 * when it is already planned; adding again makes another row), and the
 * whole tile also drags onto the plan (see useInspoDrag); a click or tap still
 * opens the glaze. The panel also imports a whole collection and links out to
 * the glaze grid, combo grid, and Discover to add more.
 */

import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ActionRow,
  Button,
  DialogBody,
  DialogHeader,
  DialogSurface,
  EmptyState,
  IconButton,
  Ledger,
  Panel,
  Skeleton,
  useLoadingGate,
  useSaveState,
} from "@tatious/ui";
import { getCollections } from "../../api/collectionsApi";
import { getPrimaryImage, prefixCdnUrl } from "../../utils/glazeUtils";
import { planCountOf, planEntryForInspo } from "../../lib/inspoPlan";
import { comboName } from "../../lib/comboLayers";
import { AddIcon, CollectionsIcon, CombinationsIcon, GlazeSwatchIcon, RemoveIcon } from "@tatious/icons";
import { RowSaveSlot } from "../RowSaveSlot";
import { LayerNames, type NamedLayer } from "../layers/Layers";
import { useInspoDrag } from "./useInspoDrag";
import type {
  Collection,
  CollectionItem,
  Glaze,
  GlazeCombination,
  PotteryPiece,
} from "../../types/models";

/** An inspo item on its way to the plan: what the plan shows in its drop slot. */
export interface InspoDrag {
  item: CollectionItem;
  label: string;
  thumbSrc: string | null;
  /** The pointer is over the plan. */
  over: boolean;
}

/** Where a new plan row comes from: the chip's box when dragged, null from the button. */
export interface InspoAddOrigin {
  label: string;
  thumbSrc: string | null;
  from: DOMRect | null;
}

const itemKey = (item: CollectionItem) => `${item.type}:${item.id}`;

interface InspoCardProps {
  item: CollectionItem;
  label: string;
  /** A combination's layers, named so a wrap falls between layers. */
  layers: NamedLayer[] | null;
  href: string;
  thumbSrc: string | null;
  isGlaze: boolean;
  /** Rows in the plan already using it (shown, never blocking). */
  plannedCount: number;
  canEdit: boolean;
  onAdd: (item: CollectionItem) => void;
  onRemove: (item: CollectionItem) => void;
}

/** One inspo tile: opens the glaze; "Add to plan" below. */
function InspoCard({ item, label, layers, href, thumbSrc, isGlaze, plannedCount, canEdit, onAdd, onRemove }: InspoCardProps) {
  return (
    <li className="ds-card pieces-inspo__card" data-inspo-key={canEdit ? itemKey(item) : undefined}>
      <Link to={href} className="pieces-inspo__link ds-card__target" draggable={false}>
        <span className="ds-card__media pieces-inspo__media">
          {thumbSrc ? (
            <img src={thumbSrc} alt="" loading="lazy" decoding="async" draggable={false} />
          ) : isGlaze ? (
            <GlazeSwatchIcon size={32} />
          ) : (
            <CombinationsIcon size={32} />
          )}
        </span>
        <span className="pieces-inspo__label">{layers?.length ? <LayerNames layers={layers} /> : label}</span>
        {canEdit && plannedCount > 0 && (
          <span className="pieces-inspo__planned">
            In plan{plannedCount > 1 ? ` ×${plannedCount}` : ""}
          </span>
        )}
      </Link>

      {canEdit && (
        <>
          <IconButton
            type="button"
            size="sm"
            className="pieces-inspo__remove"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove(item);
            }}
            label={`Remove ${label} from inspiration`}
          >
            <RemoveIcon />
          </IconButton>
          <div className="pieces-inspo__foot">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label={`Add ${label} to the glaze plan`}
              onClick={() => onAdd(item)}
            >
              <AddIcon />
              Add to plan
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

interface GlazeInspoProps {
  piece: PotteryPiece;
  canEdit: boolean;
  userId?: string;
  glazeMap: Record<string, Glaze>;
  comboMap: Record<string, GlazeCombination>;
  /** Adds the item to the plan as a new row; false when it is no longer in the catalog. */
  onAddToPlan: (item: CollectionItem, origin: InspoAddOrigin) => boolean;
  /** The drag in progress (null when none), for the plan's drop slot. */
  onDragChange: (drag: InspoDrag | null) => void;
  reducedMotion: boolean;
  onRemove: (item: CollectionItem) => void;
  onImport: (collection: Collection) => Promise<void>;
}

export function GlazeInspo({
  piece,
  canEdit,
  userId,
  glazeMap,
  comboMap,
  onAddToPlan,
  onDragChange,
  onRemove,
  onImport,
  reducedMotion,
}: GlazeInspoProps) {
  const [showImport, setShowImport] = useState(false);
  const [importProjects, setImportProjects] = useState<Collection[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const importGate = useLoadingGate(isLoadingProjects);
  const [importingId, setImportingId] = useState<string | null>(null);
  // The pressed row says "Importing…" in its slot (the one Glaze row treatment); the dialog then closes.
  const importSave = useSaveState({ retries: [] });

  const likes = piece.inspoLikes || [];
  // Only items that still exist in the catalog; unowned items stay visible
  // so the user can shop for them or swap them in once acquired.
  const visibleInspo = likes.filter((item) =>
    item.type === "glaze" ? !!glazeMap[item.id] : !!comboMap[item.id],
  );

  // Label and thumbnail per tile, for the drag chip and the plan's landing.
  const describe = (item: CollectionItem) => {
    const isGlaze = item.type === "glaze";
    const glaze = isGlaze ? glazeMap[item.id] : null;
    const combo = !isGlaze ? comboMap[item.id] : null;
    // Combos read top first: "A over B over C".
    const label = isGlaze
      ? (glaze?.displayName ?? item.id)
      : combo
        ? comboName(combo)
        : item.id;
    const thumbSrc = isGlaze && glaze
      ? (prefixCdnUrl(getPrimaryImage(glaze) ?? "") ?? null)
      : combo?.entries?.[0]?.photos?.[0]?.url
        ? (prefixCdnUrl(combo.entries[0].photos[0].url) ?? null)
        : null;
    const layers = combo ? combo.layers.map((layer) => ({ glazeId: layer.glazeId, name: layer.displayName })) : null;
    return { isGlaze, label, layers, thumbSrc, href: isGlaze ? `/glaze/${item.id}` : `/combination/${item.id}` };
  };
  const plannedCount = (item: CollectionItem) => {
    const entry = planEntryForInspo(item, { glazes: glazeMap, combos: comboMap });
    return entry ? planCountOf(piece.glazes, entry) : 0;
  };

  const listRef = useRef<HTMLUListElement>(null);
  const dragItem = useRef<InspoDrag | null>(null);
  const itemFor = (key: string) => visibleInspo.find((i) => itemKey(i) === key);
  useInspoDrag(listRef, {
    enabled: canEdit && visibleInspo.length > 0,
    reducedMotion,
    sourceFor: (key) => {
      const item = itemFor(key);
      if (!item) return undefined;
      const { label, thumbSrc } = describe(item);
      return { key, label, thumbSrc };
    },
    onStart: (key) => {
      const item = itemFor(key);
      if (!item) return;
      const { label, thumbSrc } = describe(item);
      dragItem.current = { item, label, thumbSrc, over: false };
      onDragChange(dragItem.current);
    },
    onOver: (_key, over) => {
      if (!dragItem.current) return;
      dragItem.current = { ...dragItem.current, over };
      onDragChange(dragItem.current);
    },
    onDrop: (_key, chipRect) => {
      const drag = dragItem.current;
      return !!drag && onAddToPlan(drag.item, { label: drag.label, thumbSrc: drag.thumbSrc, from: chipRect });
    },
    onEnd: () => {
      dragItem.current = null;
      onDragChange(null);
    },
  });

  const addFromButton = (item: CollectionItem) => {
    const { label, thumbSrc } = describe(item);
    onAddToPlan(item, { label, thumbSrc, from: null });
  };

  const openImport = async () => {
    setShowImport(true);
    setIsLoadingProjects(true);
    try {
      const data = await getCollections(userId);
      setImportProjects(data.filter((c) => c.id !== piece.inspoCollectionId));
    } catch (err) {
      console.error("[ImportCollection] failed to load projects:", err);
    } finally {
      setIsLoadingProjects(false);
    }
  };

  const importCollection = async (collection: Collection) => {
    if (importSave.pending) return;
    setImportingId(collection.id);
    try {
      await importSave.run(() => onImport(collection));
    } finally {
      setImportingId(null);
      setShowImport(false);
    }
  };

  // The ways to add more: the grid links pre-pin this piece via `?addTo=piece:{id}` so they open in
  // select mode targeting it; Discover opens the swipe deck on the piece's inspo collection so it
  // keeps its progress. One balanced group (ActionRow): never a lone button on its own line.
  const addLinks = (
    <>
      <Link
        to={`/glazes?addTo=piece:${piece.id}`}
        className="ds-button ds-button--secondary ds-button--sm"
      >
        <GlazeSwatchIcon />
        Glazes
      </Link>
      <Link
        to={`/combinations?addTo=piece:${piece.id}`}
        className="ds-button ds-button--secondary ds-button--sm"
      >
        <CombinationsIcon />
        Combos
      </Link>
      {piece.inspoCollectionId && (
        <Link
          to={`/discover/use?edit=${piece.inspoCollectionId}&returnTo=${encodeURIComponent(`/pieces/${piece.id}`)}`}
          className="ds-button ds-button--secondary ds-button--sm"
        >
          Discover
        </Link>
      )}
    </>
  );

  return (
    <Panel
      title="Glaze inspo"
      description={
        canEdit
          ? "Glazes and combos to consider. Add one to your plan, or drag it there."
          : "Glazes and combinations considered for this piece."
      }
      actions={
        canEdit ? (
          <Button size="sm" variant="secondary" onClick={() => void openImport()}>
            <CollectionsIcon />
            Import collection
          </Button>
        ) : undefined
      }
    >
      {visibleInspo.length > 0 ? (
        <ul ref={listRef} className="pieces-inspo" aria-label="Saved inspiration">
          {visibleInspo.map((item) => {
            const { isGlaze, label, layers, thumbSrc, href } = describe(item);
            return (
              <InspoCard
                key={itemKey(item)}
                item={item}
                label={label}
                layers={layers}
                href={href}
                thumbSrc={thumbSrc}
                isGlaze={isGlaze}
                plannedCount={plannedCount(item)}
                canEdit={canEdit}
                onAdd={addFromButton}
                onRemove={onRemove}
              />
            );
          })}
        </ul>
      ) : canEdit ? (
        <EmptyState
          title="Nothing saved yet"
          description="Pick glazes or combos from the grids, swipe through Discover, or import a collection."
          action={addLinks}
        />
      ) : null}

      {/* With nothing saved, the ways to add sit in the empty state; after that, under the list. */}
      {canEdit && likes.length > 0 && (
        <ActionRow role="group" aria-label="Add more inspiration">
          {addLinks}
        </ActionRow>
      )}

      <DialogSurface
        open={showImport}
        onClose={() => setShowImport(false)}
        tier="form"
        ariaLabelledBy="pieces-import-title"
        busy={importingId !== null}
      >
        <DialogHeader
          title="Import a collection"
          titleId="pieces-import-title"
          description="Adds its glazes and combos to this piece's inspo. Items already here are skipped."
          onClose={() => setShowImport(false)}
        />
        <DialogBody>
          {importGate.holding ? (
            <Skeleton variant="rows" count={3} label="Loading collections" />
          ) : importProjects.length === 0 ? (
            <EmptyState
              title="No collections yet"
              description="Create one on the Collections page, then import it here."
            />
          ) : (
            <Ledger
              ariaLabel="Collections"
              items={importProjects.map((project) => ({
                id: project.id,
                title: project.name,
                meta: (
                  <RowSaveSlot
                    meta={`${project.likes.length} item${project.likes.length === 1 ? "" : "s"}`}
                    savedLabel="Imported"
                    savingLabel="Importing…"
                    state={importingId === project.id ? importSave.state : "idle"}
                  />
                ),
                ariaLabel: `Import ${project.name}`,
                onSelect: () => void importCollection(project),
              }))}
            />
          )}
        </DialogBody>
      </DialogSurface>
    </Panel>
  );
}
