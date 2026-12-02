/**
 * Stage photos and notes inside the piece's progress stepper.
 *
 * Owns: the file input, the "uploading" state, the photo tiles, the inline
 * stage-notes editor, and photo delete via the fullscreen lightbox.
 *
 * Does NOT own: piece state. The parent owns the `piece` and is notified via
 * `onUploaded` whenever the photo set or stage notes change.
 */

import { useRef, useState } from "react";
import { Button, Notice, TextAreaField, useToast } from "@tatious/ui";
import {
  deleteStagePhoto,
  updatePiece,
  uploadStagePhoto,
} from "../../api/piecesApi";
import { STAGE_LABELS } from "../../lib/pieceStages";
import type { PieceStage, PotteryPiece } from "../../types/models";
import { AddPhotoIcon, EditIcon } from "@tatious/icons";
import { describeFailure } from "../../lib/failure";
import { ImageLightbox } from "../ImageLightbox";

interface StagePhotoUploadProps {
  piece: PotteryPiece;
  stage: PieceStage;
  onUploaded: (updated: PotteryPiece) => void;
  canEdit?: boolean;
}

export function StagePhotoUpload({
  piece,
  stage,
  onUploaded,
  canEdit = true,
}: StagePhotoUploadProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stageNotes, setStageNotes] = useState(
    piece.stageRecords.find((r) => r.stage === stage)?.notes || "",
  );
  const [showNotesInput, setShowNotesInput] = useState(false);
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  // Index of the photo open in the fullscreen viewer, or null when closed.
  // Lives here (not on the parent) because each stage owns its own photos.
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const record = piece.stageRecords.find((r) => r.stage === stage);
  const stageLabel = STAGE_LABELS[stage];
  const photos = record?.photos ?? [];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setError(null);
    try {
      const { piece: updated } = await uploadStagePhoto(piece.id, {
        file,
        stage,
      });
      onUploaded(updated);
    } catch (err) {
      setError(describeFailure(err, "Check your connection, then add the photo again."));
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveNotes = async () => {
    setIsSavingNotes(true);
    try {
      const stageRecord = piece.stageRecords.find((r) => r.stage === stage);
      const updatedRecords = stageRecord
        ? piece.stageRecords.map((r) =>
            r.stage === stage ? { ...r, notes: stageNotes || null } : r,
          )
        : [
            ...piece.stageRecords,
            {
              stage,
              date: new Date().toISOString(),
              photos: [],
              notes: stageNotes || null,
            },
          ];
      const updated = await updatePiece(piece.id, {
        stageRecords: updatedRecords,
      });
      onUploaded(updated);
      setShowNotesInput(false);
    } catch (err) {
      console.error("Failed to save notes", err);
      toast({ message: "Notes not saved", tone: "danger", action: { label: "Try again", onAction: () => void handleSaveNotes() } });
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleDeletePhoto = async (photoUrl: string) => {
    try {
      const updated = await deleteStagePhoto(piece.id, { stage, photoUrl });
      onUploaded(updated);
      // After delete, keep the viewer on the next photo if any remain, or
      // close it. Use the updated record so we never index past the end.
      const remaining = updated.stageRecords.find((r) => r.stage === stage)?.photos.length ?? 0;
      if (remaining === 0) setViewerIndex(null);
      else setViewerIndex((i) => (i === null ? null : Math.min(i, remaining - 1)));
    } catch (err) {
      console.error("Failed to delete photo:", err);
      toast({ message: "Photo not deleted", tone: "danger", action: { label: "Try again", onAction: () => void handleDeletePhoto(photoUrl) } });
    }
  };

  return (
    <div className="pieces-stage__content">
      {canEdit && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          hidden
        />
      )}

      {/* Photos sit on the neutral stage at their native aspect (never
          cropped). One photo is a large hero; more become a square grid.
          Tapping any photo opens the fullscreen lightbox. */}
      {photos.length > 0 && (
        <div className={`pieces-photos${photos.length === 1 ? " pieces-photos--single" : ""}`}>
          {photos.map((url, i) => (
            <button
              key={`${url}-${i}`}
              type="button"
              onClick={() => setViewerIndex(i)}
              className="pieces-photo"
              aria-label={`View ${stageLabel} photo ${i + 1}`}
            >
              <img
                src={url}
                alt={`${stageLabel} photo ${i + 1}`}
                loading="lazy"
                decoding="async"
              />
            </button>
          ))}
        </div>
      )}

      {error && <Notice tone="danger" title="Photo not uploaded">{error}</Notice>}

      {record?.notes && !showNotesInput && (
        <p className="pieces-stage__notes">{record.notes}</p>
      )}

      {canEdit && showNotesInput && (
        <form
          className="pieces-stage__notes-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSaveNotes();
          }}
        >
          <TextAreaField
            label={`${stageLabel} notes`}
            value={stageNotes}
            onChange={(e) => setStageNotes(e.target.value)}
            rows={3}
            autoFocus
          />
          <div className="pieces-actions">
            <Button type="submit" size="sm" loading={isSavingNotes} loadingLabel="Saving…">
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingNotes}
              variant="ghost"
              onClick={() => {
                setShowNotesInput(false);
                setStageNotes(record?.notes || "");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* Stage work (add photo, jot notes) is the page's most frequent
          activity, so it is never hidden behind an edit mode. The only
          destructive action (photo delete) lives in the lightbox. */}
      {canEdit && !showNotesInput && (
        <div className="pieces-actions">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            loading={isUploading}
            loadingLabel={<><AddPhotoIcon />Uploading…</>}
          >
            <AddPhotoIcon />
            Add photo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setShowNotesInput(true)}
          >
            <EditIcon />
            {record?.notes ? "Edit notes" : "Add notes"}
          </Button>
        </div>
      )}

      {/* Fullscreen viewer. Prev/next wrap, matching the other lightbox call
          sites (Glaze, Combination). The lightbox owns the two-tap delete. */}
      {photos.length > 0 && (
        <ImageLightbox
          isOpen={viewerIndex !== null}
          src={viewerIndex !== null ? photos[viewerIndex] : null}
          alt={`${stageLabel} photo ${(viewerIndex ?? 0) + 1}`}
          onClose={() => setViewerIndex(null)}
          onPrev={
            photos.length > 1
              ? () =>
                  setViewerIndex((i) =>
                    i === null ? null : (i - 1 + photos.length) % photos.length,
                  )
              : undefined
          }
          onNext={
            photos.length > 1
              ? () =>
                  setViewerIndex((i) => (i === null ? null : (i + 1) % photos.length))
              : undefined
          }
          onDelete={
            canEdit && viewerIndex !== null
              ? () => handleDeletePhoto(photos[viewerIndex])
              : undefined
          }
          footer={
            photos.length > 1 ? `${(viewerIndex ?? 0) + 1} / ${photos.length}` : null
          }
        />
      )}
    </div>
  );
}
