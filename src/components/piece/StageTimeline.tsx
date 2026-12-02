/**
 * The piece's progress: greenware → bisqueware → fired as a vertical stepper.
 * Each step carries its photos and notes (StagePhotoUpload); the next step
 * offers the one "advance" action.
 */

import { Link, useNavigate } from "react-router-dom";
import { Button, Menu, Status, formatDate } from "@tatious/ui";
import { ArrowRightIcon, CheckIcon, UploadIcon } from "@tatious/icons";
import { useGlazes } from "../../hooks/useGlazeData";
import { planPublish } from "../../lib/piecePublish";
import { layersText } from "../../lib/comboLayers";
import { StagePhotoUpload } from "./StagePhotoUpload";
import { STAGE_LABELS } from "../../lib/pieceStages";
import type { PieceStage, PotteryPiece } from "../../types/models";

const STAGE_ORDER: PieceStage[] = ["greenware", "bisqueware", "fired"];

type StepState = "done" | "current" | "next" | "later";

interface StageTimelineProps {
  piece: PotteryPiece;
  canEdit: boolean;
  onUpdated: (piece: PotteryPiece) => void;
  onAdvance: (stage: PieceStage) => void;
  advancingTo: PieceStage | null;
}

export function StageTimeline({ piece, canEdit, onUpdated, onAdvance, advancingTo }: StageTimelineProps) {
  const currentIdx = STAGE_ORDER.indexOf(piece.currentStage);

  return (
    <ol className="pieces-stages">
      {STAGE_ORDER.map((stage, idx) => {
        // Reaching the final stage completes the timeline, so `fired` as the
        // current stage reads as done rather than sitting forever "current".
        const isTerminal = idx === STAGE_ORDER.length - 1;
        const isDone = currentIdx > idx || (isTerminal && currentIdx === idx);
        const state: StepState = isDone
          ? "done"
          : idx === currentIdx
            ? "current"
            : idx === currentIdx + 1
              ? "next"
              : "later";
        const record = piece.stageRecords.find((r) => r.stage === stage);
        const hasContent = !!record && (record.photos.length > 0 || !!record.notes);
        const showStageContent = hasContent || (canEdit && (state === "done" || state === "current"));

        return (
          <li
            key={stage}
            className="pieces-stage"
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="pieces-stage__marker" aria-hidden="true">
              {isDone ? <CheckIcon size={14} /> : idx + 1}
            </span>
            <div className="pieces-stage__body">
              <div className="pieces-stage__head">
                <h3 className="pieces-stage__title">
                  {state === "done" && <span className="ds-visually-hidden">Done: </span>}
                  {STAGE_LABELS[stage]}
                </h3>
                {record?.date && (
                  <span className="pieces-stage__date">
                    {formatDate(record.date)}
                  </span>
                )}
              </div>

              {showStageContent && (
                <StagePhotoUpload
                  piece={piece}
                  stage={stage}
                  onUploaded={onUpdated}
                  canEdit={canEdit}
                />
              )}

              {stage === "fired" && isDone && canEdit && piece.glazes.length > 0 &&
                (record?.photos.length ?? 0) > 0 && <ShareResult piece={piece} />}

              {canEdit && state === "next" && (
                <div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={advancingTo === stage}
                    loadingLabel={<>Advancing…<ArrowRightIcon aria-hidden="true" /></>}
                    onClick={() => onAdvance(stage)}
                  >
                    Advance to {STAGE_LABELS[stage]}
                    <ArrowRightIcon aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The end of a fired piece: post it to the library. One plan row links to
 * the prefilled Share results form (naming the combination it posts to);
 * several open a menu to pick one. A shared row becomes "Shared · View result".
 */
function ShareResult({ piece }: { piece: PotteryPiece }) {
  const navigate = useNavigate();
  const { data: glazes } = useGlazes();
  const nameOf = (id: string) => glazes?.find((glaze) => glaze.id === id)?.displayName ?? id;
  const rows = piece.glazes.map((row, index) => ({
    id: `plan-${index}`,
    label: layersText(row.layers.map((layer) => ({ name: nameOf(layer.glazeId) }))),
    ...planPublish(piece, row),
  }));

  if (rows.length === 1) {
    const [row] = rows;
    return row.publishedHref ? (
      <div className="pieces-share">
        <Status tone="ok">Shared</Status>
        <span className="pieces-share__text">
          <strong>{row.label}</strong> is in the library.
        </span>
        <Link to={row.publishedHref} className="ds-button ds-button--secondary ds-button--sm">
          View result
        </Link>
      </div>
    ) : (
      <div className="pieces-share">
        <Link to={row.shareHref} className="ds-button ds-button--primary ds-button--sm">
          <UploadIcon aria-hidden="true" />
          Share result
        </Link>
        <span className="pieces-share__text">
          Posts to <strong>{row.label}</strong>
        </span>
      </div>
    );
  }

  const shared = rows.filter((row) => row.publishedHref).length;
  return (
    <div className="pieces-share">
      <Menu
        label="Share result"
        title="Share result"
        description="Choose the glaze plan to post"
        triggerLabel={
          <>
            <UploadIcon aria-hidden="true" />
            Share result
          </>
        }
        variant="primary"
        size="sm"
        items={rows.map((row) => {
          const href = row.publishedHref ?? row.shareHref;
          return {
            id: row.id,
            label: row.label,
            description: row.publishedHref ? "Shared · View result" : undefined,
            href,
            onSelect: () => navigate(href),
          };
        })}
      />
      <span className="pieces-share__text">
        {rows.length} glaze plans{shared ? ` · ${shared} shared` : ""}
      </span>
    </div>
  );
}
