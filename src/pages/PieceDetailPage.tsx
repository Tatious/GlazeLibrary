/**
 * Piece Detail Page
 * A single pottery piece: its progress through the stages (with photos and
 * notes), glaze plan, glaze inspo, details, and (for the owner) people.
 * Public pieces render read-only for anyone with the link.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Button,
  ConfirmDialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  Notice,
  PageHeader,
  Panel,
  TextAreaField,
  TextField,
  useMediaQuery,
  useToast,
  type MenuEntry,
  useLoadingGate,
  formatDate,
} from "@tatious/ui";
import { ArchiveIcon, DeleteIcon, EditIcon, UnarchiveIcon, UndoIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import { useGlazes, useCombinations } from "../hooks/useGlazeData";
import { updateCollection } from "../api/collectionsApi";
import { deletePiece, getPiece, updatePiece } from "../api/piecesApi";
import { PageLayout } from "../components/PageLayout";
import { StageTimeline } from "../components/piece/StageTimeline";
import { GlazesSection, type PlanDrop, type PlanLanding } from "../components/piece/GlazesSection";
import { GlazeInspo, type InspoAddOrigin, type InspoDrag } from "../components/piece/GlazeInspo";
import { PieceCollaborators } from "../components/piece/PieceCollaborators";
import { LoadError } from "../components/LoadError";
import { STAGE_LABELS } from "../lib/pieceStages";
import { planEntryForInspo, withoutAddedEntry } from "../lib/inspoPlan";
import type {
  Collection,
  CollectionItem,
  PieceGlaze,
  PieceStage,
  PotteryPiece,
} from "../types/models";
import { mergeLikes } from "../lib/inspoImport";
import { RequestError } from "../lib/failure";
import { NotFoundPage } from "../components/NotFoundPage";
import { PageSkeleton } from "../components/PageSkeleton";

export function PieceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [piece, setPiece] = useState<PotteryPiece | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editClayBody, setEditClayBody] = useState("");
  const [editWeight, setEditWeight] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [advancingTo, setAdvancingTo] = useState<PieceStage | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  // The latest piece, for an Undo that runs after later edits.
  const pieceRef = useRef<PotteryPiece | null>(null);
  useEffect(() => {
    pieceRef.current = piece;
  }, [piece]);

  // Glaze inspo → Glaze plan: the drag in progress (for the plan's drop
  // slot) and the row that just arrived.
  const [inspoDrag, setInspoDrag] = useState<InspoDrag | null>(null);
  const [planLanding, setPlanLanding] = useState<PlanLanding | null>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const loadPiece = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setLoadError(false);
    setNotFound(false);
    try {
      const p = await getPiece(id);
      setPiece(p);
    } catch (err: unknown) {
      // 404: piece missing or deleted; the page says so (never a silent
      // redirect). Anything else is an error with Try again.
      if ((err instanceof RequestError && err.status === 404) || (err instanceof Error && err.message === "Piece not found")) {
        setNotFound(true);
      } else {
        console.error("Failed to load piece:", err);
        setLoadError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    loadPiece();
  }, [authLoading, user?.uid, loadPiece]);

  const openEdit = () => {
    if (!piece) return;
    setEditName(piece.name);
    setEditClayBody(piece.clayBody || "");
    setEditWeight(piece.weight || "");
    setEditNotes(piece.notes || "");
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!piece || !user || !editName.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const updated = await updatePiece(piece.id, {
        name: editName.trim(),
        clayBody: editClayBody.trim() || null,
        weight: editWeight.trim() || null,
        notes: editNotes.trim() || null,
      });
      setPiece(updated);
      setIsEditing(false);
    } catch (err) {
      console.error("Failed to save:", err);
      toast({ message: "Details not saved", tone: "danger", action: { label: "Try again", onAction: () => void handleSaveEdit() } });
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchive = async (archive: boolean) => {
    if (!piece || !user) return;
    try {
      const updated = await updatePiece(piece.id, {
        isArchived: archive,
      });
      setPiece(updated);
      toast({ message: archive ? "Piece archived" : "Piece moved back to your active pieces" });
    } catch (err) {
      console.error("Failed to archive:", err);
      toast({ message: archive ? "Piece not archived" : "Piece not unarchived", tone: "danger", action: { label: "Try again", onAction: () => void handleArchive(archive) } });
    }
  };

  const handleDelete = async () => {
    if (!piece || !user) return;
    setIsDeleting(true);
    try {
      await deletePiece(piece.id);
      setShowDeleteConfirm(false);
      toast({ message: "Piece deleted" });
      navigate("/pieces");
    } catch (err) {
      console.error("Failed to delete:", err);
      toast({ message: "Piece not deleted", tone: "danger", action: { label: "Try again", onAction: () => void handleDelete() } });
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * Moves the piece back from `from` to `to`, dropping the `from` stage's
   * record when this page created it and it is still empty (no photos or
   * notes added since), so nothing anyone added is lost.
   */
  const moveBack = async (from: PieceStage, to: PieceStage, dropRecord: boolean) => {
    const current = pieceRef.current;
    if (!current || current.currentStage !== from) return;
    const stageRecords = current.stageRecords.filter(
      (r) => !(dropRecord && r.stage === from && r.photos.length === 0 && !r.notes),
    );
    try {
      const updated = await updatePiece(current.id, { currentStage: to, stageRecords });
      setPiece(updated);
    } catch (err) {
      console.error("Failed to move the piece back:", err);
      toast({ message: "Piece not moved back", tone: "danger", action: { label: "Try again", onAction: () => void moveBack(from, to, dropRecord) } });
    }
  };

  const handleAdvanceStage = async (stage: PieceStage) => {
    if (!piece || !user || advancingTo) return;
    const previousStage = piece.currentStage;
    const existingRecord = piece.stageRecords.find((r) => r.stage === stage);
    const updatedRecords = existingRecord
      ? piece.stageRecords
      : [...piece.stageRecords, { stage, date: new Date().toISOString(), photos: [], notes: null }];
    setAdvancingTo(stage);
    try {
      const updated = await updatePiece(piece.id, {
        currentStage: stage,
        stageRecords: updatedRecords,
      });
      setPiece(updated);
      toast({
        message: `Moved to ${STAGE_LABELS[stage]}`,
        action: {
          label: "Undo",
          onAction: () => void moveBack(stage, previousStage, !existingRecord),
        },
      });
    } catch (err) {
      console.error("Failed to advance stage:", err);
      toast({ message: `Not moved to ${STAGE_LABELS[stage]}`, tone: "danger", action: { label: "Try again", onAction: () => void handleAdvanceStage(stage) } });
    } finally {
      setAdvancingTo(null);
    }
  };

  // Glaze inspo helpers. Source of truth is the piece's attached inspo
  // collection; `piece.inspoLikes` on the response is a denormalized mirror,
  // refreshed by refetching the piece after any write.
  const { data: glazeList = [] } = useGlazes();
  const { data: comboList = [] } = useCombinations();
  const glazeMap = Object.fromEntries(glazeList.map((g) => [g.id, g]));
  const comboMap = Object.fromEntries(comboList.map((c) => [c.id, c]));

  const handleRemoveInspo = async (item: CollectionItem) => {
    if (!piece || !user || !piece.inspoCollectionId) return;
    try {
      const next = (piece.inspoLikes || []).filter(
        (i) => !(i.type === item.type && i.id === item.id),
      );
      await updateCollection(piece.inspoCollectionId, { likes: next }, user.uid);
      // Refetch so `piece.inspoLikes` (denormalized on the server) is in sync.
      const refreshed = await getPiece(piece.id);
      setPiece(refreshed);
    } catch (err) {
      console.error("Failed to remove inspo:", err);
      toast({ message: "Inspo not removed", tone: "danger", action: { label: "Try again", onAction: () => void handleRemoveInspo(item) } });
    }
  };

  // Plan writes from inspo run one after another, so a quick second add or
  // an Undo never lands before the write it follows.
  const planWrites = useRef<Promise<unknown>>(Promise.resolve());
  const savePlan = (
    pieceId: string,
    glazes: PieceGlaze[],
    rollback: (current: PieceGlaze[]) => PieceGlaze[],
    failure: string,
  ) => {
    const write = planWrites.current.then(() => updatePiece(pieceId, { glazes }));
    planWrites.current = write.catch(() => undefined);
    return write.then(
      (updated) => {
        setPiece(updated);
        return true;
      },
      (err) => {
        console.error(failure, err);
        setPiece((p) => (p && p.id === pieceId ? { ...p, glazes: rollback(p.glazes) } : p));
        toast({ message: failure, tone: "danger" });
        return false;
      },
    );
  };
  const applyPlan = (next: PotteryPiece) => {
    pieceRef.current = next;
    setPiece(next);
  };

  // Add an inspo item to the Glaze plan (its "Add to plan" button or a drop):
  // a glaze becomes a single-glaze row, a combination a layered row. The row
  // appears at once and settles in; the toast offers Undo, which removes it
  // through the same plan update. Every add is a new row: the same glaze can
  // be planned for several parts, or become the base of a layering later.
  // Returns false only when the item is no longer in the catalog.
  const handleAddInspoToPlan = (item: CollectionItem, origin: InspoAddOrigin): boolean => {
    const current = pieceRef.current;
    if (!current || !user) return false;
    const entry = planEntryForInspo(item, { glazes: glazeMap, combos: comboMap });
    if (!entry) return false;
    const index = current.glazes.length;
    const glazes = [...current.glazes, entry];
    applyPlan({ ...current, glazes });
    setPlanLanding({ id: Date.now(), index, label: origin.label, thumbSrc: origin.thumbSrc, from: origin.from });
    void savePlan(
      current.id,
      glazes,
      (now) => withoutAddedEntry(now, entry, index),
      `${origin.label} not added to the plan. Check your connection.`,
    ).then((saved) => {
      if (!saved) return;
      toast({
        message: `Added ${origin.label} to the glaze plan`,
        action: {
          label: "Undo",
          onAction: () => {
            const latest = pieceRef.current;
            if (!latest) return;
            const next = withoutAddedEntry(latest.glazes, entry, index);
            if (next === latest.glazes) return;
            applyPlan({ ...latest, glazes: next });
            void savePlan(latest.id, next, (now) => [...now.slice(0, index), entry, ...now.slice(index)], "Undo not saved. Check your connection.");
          },
        },
      });
    });
    return true;
  };

  const handleImportCollection = async (project: Collection) => {
    if (!piece || !user || !piece.inspoCollectionId) return;
    const { likes, added } = mergeLikes(piece.inspoLikes || [], project.likes);
    if (added === 0) {
      toast({ message: "Everything in that collection is already here" });
      return;
    }
    try {
      const saved = await updateCollection(piece.inspoCollectionId, { likes }, user.uid);
      if (!saved) throw new Error("Inspo not saved");
      const refreshed = await getPiece(piece.id);
      setPiece(refreshed);
      toast({ message: `Imported ${added} item${added === 1 ? "" : "s"}` });
    } catch (err) {
      console.error("[ImportCollection] error:", err);
      toast({
        message: "Collection not imported",
        tone: "danger",
        action: { label: "Try again", onAction: () => void handleImportCollection(project) },
      });
    }
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(authLoading || isLoading);
  if (pageGate.holding || authLoading || isLoading) {
    return (
      <PageSkeleton
        back={{ label: "Pieces", href: "/pieces", onSelect: () => navigate("/pieces") }}
        label="Loading piece"
        variant="lines"
      />
    );
  }

  if (!piece) {
    if (notFound) return <NotFoundPage title="Piece not found" back={{ label: "Pieces", href: "/pieces" }} />;
    return loadError ? (
      <PageLayout>
        <PageHeader
          back={{ label: "Pieces", href: "/pieces", onSelect: () => navigate("/pieces") }}
          title="Piece"
        />
        <LoadError title="Piece not loaded" onRetry={() => void loadPiece()} />
      </PageLayout>
    ) : null;
  }

  const isOwner = piece.viewerAccess === "owner" || user?.uid === piece.userId;
  const canEdit = isOwner || piece.viewerAccess === "editor";
  const showInspo = canEdit || (piece.inspoLikes || []).length > 0;

  const headerStatus = [piece.isArchived && "Archived", !canEdit && "View only"]
    .filter(Boolean)
    .join(" · ");

  const ownerMenu: MenuEntry[] = piece.isArchived
    ? [
        {
          id: "unarchive",
          label: "Unarchive piece",
          icon: <UnarchiveIcon aria-hidden="true" />,
          onSelect: () => void handleArchive(false),
        },
        { id: "sep", separator: true },
        {
          id: "delete",
          label: "Delete permanently…",
          icon: <DeleteIcon aria-hidden="true" />,
          tone: "danger",
          onSelect: () => setShowDeleteConfirm(true),
        },
      ]
    : [
        {
          id: "archive",
          label: "Archive piece",
          icon: <ArchiveIcon aria-hidden="true" />,
          onSelect: () => void handleArchive(true),
        },
      ];

  // Correct a stage advanced by mistake (Undo covers just the last one).
  const stageOrder: PieceStage[] = ["greenware", "bisqueware", "fired"];
  const stageIndex = stageOrder.indexOf(piece.currentStage);
  const previousStage = stageIndex > 0 ? stageOrder[stageIndex - 1] : null;
  const headerMenu: MenuEntry[] = [
    ...(canEdit && previousStage && !piece.isArchived
      ? [
          {
            id: "move-back",
            label: `Move back to ${STAGE_LABELS[previousStage]}`,
            icon: <UndoIcon aria-hidden="true" />,
            onSelect: () => void moveBack(piece.currentStage, previousStage, true),
          },
        ]
      : []),
    ...(canEdit && previousStage && !piece.isArchived && isOwner
      ? [{ id: "sep-stage", separator: true as const }]
      : []),
    ...(isOwner ? ownerMenu : []),
  ];

  // The plan's drop slot while an inspo item is dragged.
  const planDrop: PlanDrop | null =
    canEdit && inspoDrag
      ? { label: inspoDrag.label, thumbSrc: inspoDrag.thumbSrc, over: inspoDrag.over }
      : null;

  const headerMeta = [
    piece.clayBody,
    `Started ${formatDate(piece.createdAt)}`,
    piece.weight,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PageLayout className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        back={{ label: "Pieces", href: "/pieces", onSelect: () => navigate("/pieces") }}
        title={piece.name}
        status={headerStatus || undefined}
        description={headerMeta}
        actions={
          canEdit ? (
            <Button variant="secondary" onClick={openEdit}>
              <EditIcon />
              Edit details
            </Button>
          ) : undefined
        }
        menu={
          headerMenu.length
            ? {
                label: "More piece actions",
                title: piece.name,
                description: `Piece · ${piece.isArchived ? "Archived" : STAGE_LABELS[piece.currentStage]}`,
                items: headerMenu,
              }
            : undefined
        }
      />

      {piece.isArchived && isOwner && (
        <Notice
          tone="warning"
          title="This piece is archived"
          action={
            <Button size="sm" variant="secondary" onClick={() => void handleArchive(false)}>
              Unarchive
            </Button>
          }
        >
          It's hidden from your active pieces. Unarchive it to bring it back, or delete it
          permanently from the piece menu.
        </Notice>
      )}

      {/* Wide screens: Progress and Notes in the wide column; the Glaze plan
          with the inspo directly under it (adding is a short move up) and
          People in the side column. Narrower: progress, plan, inspo, notes, people. */}
      <div className="pieces-detail">
        <div className="pieces-detail__column pieces-detail__column--main">
          <Panel title="Progress" className="pieces-detail__progress">
            <StageTimeline
              piece={piece}
              canEdit={canEdit}
              onUpdated={setPiece}
              onAdvance={(stage) => void handleAdvanceStage(stage)}
              advancingTo={advancingTo}
            />
          </Panel>

          {piece.notes && (
            <Panel title="Notes" className="pieces-detail__notes">
              <p className="pieces-prewrap">{piece.notes}</p>
            </Panel>
          )}
        </div>

        <div className="pieces-detail__column pieces-detail__column--side">
          <div className="pieces-detail__plan">
            <GlazesSection
              piece={piece}
              onUpdated={setPiece}
              canEdit={canEdit}
              drop={planDrop}
              landing={planLanding}
              reducedMotion={reducedMotion}
            />
          </div>

          {showInspo && (
            <div className="pieces-detail__inspo">
              <GlazeInspo
                piece={piece}
                canEdit={canEdit}
                userId={user?.uid}
                glazeMap={glazeMap}
                comboMap={comboMap}
                onAddToPlan={handleAddInspoToPlan}
                onDragChange={setInspoDrag}
                onRemove={(item) => void handleRemoveInspo(item)}
                onImport={handleImportCollection}
                reducedMotion={reducedMotion}
              />
            </div>
          )}

          {isOwner && (
            <div className="pieces-detail__people">
              <PieceCollaborators pieceId={piece.id} />
            </div>
          )}
        </div>
      </div>

      {canEdit && (
        <DialogSurface
          open={isEditing}
          onClose={() => setIsEditing(false)}
          tier="task"
          ariaLabelledBy="piece-edit-title"
          busy={isSaving}
        >
          <DialogHeader
            title="Edit details"
            titleId="piece-edit-title"
            description="Name, clay, weight and notes for this piece."
            onClose={() => setIsEditing(false)}
          />
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveEdit();
            }}
          >
            <DialogBody>
              <TextField
                label="Piece name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                autoFocus
              />
              <TextField
                label="Clay body"
                hint="Optional, e.g. stoneware"
                value={editClayBody}
                onChange={(e) => setEditClayBody(e.target.value)}
              />
              <TextField
                label="Weight"
                hint="Optional, in grams or ounces, e.g. 250g or 8 oz"
                value={editWeight}
                onChange={(e) => setEditWeight(e.target.value)}
              />
              <TextAreaField
                label="Notes"
                hint="Optional"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={3}
              />
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="dismiss" onClick={() => setIsEditing(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" disabled={!editName.trim()} loading={isSaving} loadingLabel="Saving…">
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogSurface>
      )}

      {isOwner && (
        <ConfirmDialog
          open={showDeleteConfirm}
          tone="danger"
          title="Delete this piece?"
          description={`“${piece.name}” and its photos, notes and glaze plan are deleted. This can't be undone.`}
          confirmLabel="Delete piece"
          busy={isDeleting}
          busyLabel="Deleting…"
          onConfirm={() => void handleDelete()}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </PageLayout>
  );
}
