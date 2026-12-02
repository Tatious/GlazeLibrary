/**
 * A piece in the Pieces grid: a design-system card whose media is the
 * piece's latest stage photo. The whole card is one link to the piece.
 */

import { Link } from "react-router-dom";
import { Avatar, MediaFrame, Status, Tag } from "@tatious/ui";
import { CameraIcon } from "@tatious/icons";
import { STAGE_LABELS } from "../../lib/pieceStages";
import type { PotteryPiece, UserSummary } from "../../types/models";

interface PieceCardProps {
  piece: PotteryPiece;
  /** Shown on pieces someone else owns and shared with the viewer. */
  owner?: UserSummary;
  archived?: boolean;
  /** Show the stage tag; off when the grid is already grouped by stage. */
  showStage?: boolean;
}

export function PieceCard({ piece, owner, archived = false, showStage = false }: PieceCardProps) {
  const latestPhoto = piece.stageRecords.flatMap((record) => record.photos).slice(-1)[0];
  const glazeCount = piece.glazes.length;
  const meta = [
    piece.clayBody,
    piece.weight,
    glazeCount > 0 ? `${glazeCount} glaze${glazeCount === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li>
      <Link
        to={`/pieces/${piece.id}`}
        className={`ds-card pieces-card${archived ? " is-archived" : ""}`}
      >
        <MediaFrame className="ds-card__media ds-card__media--bleed pieces-card__media" aspect="1" src={latestPhoto ?? undefined}>
          <CameraIcon size={40} />
        </MediaFrame>
        <h3 className="ds-card__title pieces-card__title">{piece.name}</h3>
        {owner && (
          <span className="pieces-card__owner">
            <Avatar name={owner.displayName} src={owner.photoDataUrl ?? undefined} size="sm" />
            <span className="truncate">{owner.displayName}</span>
          </span>
        )}
        {/* A placeholder keeps titles and tags aligned across a row. */}
        <span className="ds-card__meta pieces-card__meta">{meta || "\u00a0"}</span>
        {(archived || showStage) && (
          <span className="pieces-card__tags">
            {archived ? (
              <Status>Archived</Status>
            ) : (
              <Tag>{STAGE_LABELS[piece.currentStage]}</Tag>
            )}
          </span>
        )}
      </Link>
    </li>
  );
}
