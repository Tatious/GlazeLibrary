/**
 * A collection becomes a piece (glaze-flows-09): "Add to a piece…" copies the
 * collection's picks into a piece's inspo (the same merge as the piece's
 * Import collection), and "New piece from these…" starts a piece with them.
 * Both land on the piece with an Undo toast; Undo puts things back and
 * returns to the collection.
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  Skeleton,
  TextField,
  useToast,
} from "@tatious/ui";
import { createPiece, deletePiece, getPiece, listPieces } from "../api/piecesApi";
import { updateCollection } from "../api/collectionsApi";
import { mergeLikes } from "../lib/inspoImport";
import { PieceStageStatus } from "./AddToContainerModal";
import type { Collection, PotteryPiece } from "../types/models";

export type CollectionToPieceMode = "existing" | "new";

interface CollectionToPieceDialogProps {
  mode: CollectionToPieceMode | null;
  collection: Collection;
  userId: string;
  onClose: () => void;
}

export function CollectionToPieceDialog({ mode, collection, userId, onClose }: CollectionToPieceDialogProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [pieces, setPieces] = useState<PotteryPiece[] | null>(null);
  const [name, setName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const count = collection.likes.length;
  const picks = `${count} pick${count === 1 ? "" : "s"}`;
  const backToCollection = `/collections/${collection.id}`;

  useEffect(() => {
    if (mode !== "existing" || pieces) return;
    let live = true;
    listPieces(userId)
      .then((all) => live && setPieces(all.filter((piece) => !piece.isArchived)))
      .catch(() => live && setPieces([]));
    return () => {
      live = false;
    };
  }, [mode, pieces, userId]);

  useEffect(() => {
    if (mode === null) {
      setName("");
      setBusyId(null);
    }
  }, [mode]);

  const addToPiece = async (piece: PotteryPiece) => {
    if (busyId) return;
    setBusyId(piece.id);
    try {
      const fresh = await getPiece(piece.id);
      if (!fresh.inspoCollectionId) throw new Error("Piece has no inspo");
      const previous = fresh.inspoLikes ?? [];
      const { likes, added } = mergeLikes(previous, collection.likes);
      if (added > 0 && !(await updateCollection(fresh.inspoCollectionId, { likes }, userId))) {
        throw new Error("Inspo not saved");
      }
      onClose();
      navigate(`/pieces/${piece.id}`);
      toast({
        message: added === 0 ? `Everything is already in ${piece.name}` : `Added ${added} to ${piece.name}`,
        action:
          added === 0
            ? undefined
            : {
                label: "Undo",
                onAction: () => {
                  void updateCollection(fresh.inspoCollectionId!, { likes: previous }, userId).then((ok) => {
                    if (ok) navigate(backToCollection);
                    else toast({ tone: "danger", message: "Picks not removed. Check your connection." });
                  });
                },
              },
      });
    } catch (err) {
      console.error("Add collection to piece failed:", err);
      setBusyId(null);
      toast({
        tone: "danger",
        message: `Picks not added to ${piece.name}`,
        action: { label: "Try again", onAction: () => void addToPiece(piece) },
      });
    }
  };

  const createFromPicks = async () => {
    const pieceName = name.trim();
    if (!pieceName || busyId) return;
    setBusyId("new");
    try {
      const piece = await createPiece({ name: pieceName });
      if (piece.inspoCollectionId) {
        const { likes } = mergeLikes([], collection.likes);
        if (!(await updateCollection(piece.inspoCollectionId, { likes }, userId))) {
          await deletePiece(piece.id).catch(() => {});
          throw new Error("Inspo not saved");
        }
      }
      onClose();
      navigate(`/pieces/${piece.id}`);
      toast({
        message: `${piece.name} created with ${picks}`,
        action: {
          label: "Undo",
          onAction: () => {
            deletePiece(piece.id)
              .then(() => navigate(backToCollection))
              .catch(() => toast({ tone: "danger", message: `${piece.name} not deleted. Check your connection.` }));
          },
        },
      });
    } catch (err) {
      console.error("New piece from collection failed:", err);
      setBusyId(null);
      toast({
        tone: "danger",
        message: "Piece not created",
        action: { label: "Try again", onAction: () => void createFromPicks() },
      });
    }
  };

  const titleId = "collection-to-piece-title";

  return (
    <DialogSurface
      open={mode !== null}
      onClose={onClose}
      tier="form"
      ariaLabelledBy={titleId}
      busy={busyId !== null}
    >
      <DialogHeader
        title={mode === "new" ? "New piece from these" : "Add to a piece"}
        titleId={titleId}
        description={
          mode === "new"
            ? `Its ${picks} become the piece's inspo.`
            : `Copy its ${picks} to a piece's inspo.`
        }
        onClose={onClose}
      />
      {mode === "new" ? (
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            void createFromPicks();
          }}
        >
          <DialogBody>
            <TextField
              label="Piece name"
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="dismiss" disabled={busyId !== null} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()} loading={busyId === "new"} loadingLabel="Creating…">
              Create piece
            </Button>
          </DialogFooter>
        </form>
      ) : (
        <DialogBody>
          {pieces === null ? (
            <Skeleton variant="rows" count={3} label="Loading pieces" />
          ) : pieces.length === 0 ? (
            <p className="gl-dialog-message">No active pieces yet.</p>
          ) : (
            <div className="ds-option-list">
              {pieces.map((piece) => (
                <button
                  key={piece.id}
                  type="button"
                  className="ds-option-row gl-option-action"
                  onClick={() => void addToPiece(piece)}
                >
                  <span className="ds-option-row__text">
                    <span className="ds-option-row__label">{piece.name}</span>
                  </span>
                  <span className="ds-option-row__meta">
                    {busyId === piece.id ? "Adding…" : <PieceStageStatus stage={piece.currentStage} />}
                  </span>
                </button>
              ))}
            </div>
          )}
        </DialogBody>
      )}
    </DialogSurface>
  );
}
