/**
 * Pieces Page
 * The user's pottery pieces grouped by stage, plus invitations to edit
 * other people's pieces and the pieces shared with them.
 */

import { useState, useEffect, useId } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Avatar,
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  Disclosure,
  EmptyState,
  Ledger,
  Notice,
  PageHeader,
  Panel,
  SegmentedControl,
  TextField,
  useLoadingGate,
} from "@tatious/ui";
import { describeFailure } from "../lib/failure";
import { useRequireAuth } from "../hooks/useRequireAuth";
import {
  useCreatePiece,
  useMyPieces,
  useRespondToPieceInvitation,
} from "../hooks/usePieces";
import { PageLayout } from "../components/PageLayout";
import { PieceCard } from "../components/piece/PieceCard";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { LoadError } from "../components/LoadError";
import { AddIcon, GlazeVesselIcon, KilnFlameIcon, PeopleIcon, WetClayIcon } from "@tatious/icons";
import type { PotteryPiece, PieceStage } from "../types/models";
import { STAGE_LABELS } from "../lib/pieceStages";

const STAGE_ORDER: PieceStage[] = ["greenware", "bisqueware", "fired"];
type StageFilter = "all" | PieceStage;

function isStageFilter(value: string | null): value is StageFilter {
  return value === "all" || STAGE_ORDER.includes(value as PieceStage);
}

function StageIcon({ stage, size = 16 }: { stage: PieceStage; size?: number }) {
  if (stage === "greenware") return <WetClayIcon size={size} />;
  if (stage === "bisqueware") return <KilnFlameIcon size={size} />;
  // Fired: sparkles for the glazed, finished surface.
  return <GlazeVesselIcon size={size} />;
}

function PieceGroup({
  title,
  icon,
  pieces,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  pieces: number;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="pieces-group" aria-labelledby={headingId}>
      <div className="pieces-group__header">
        {icon}
        <h2 id={headingId}>{title}</h2>
        <span className="pieces-group__count">{pieces}</span>
      </div>
      <ul className="ds-cards pieces-cards">{children}</ul>
    </section>
  );
}

export function PiecesPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // React Query caches the list, so navigating back renders instantly from
  // cache instead of re-fetching + flashing a spinner every visit.
  const { data: pieceData, isLoading, isError, refetch, isRefetching } = useMyPieces();
  const pieces = pieceData?.owned ?? [];
  const sharedPieces = pieceData?.shared ?? [];
  const invitations = pieceData?.invitations ?? [];
  const createPiece = useCreatePiece();
  const respondToInvitation = useRespondToPieceInvitation();
  const [showNewPieceModal, setShowNewPieceModal] = useState(
    () => (location.state as { openNewPieceModal?: boolean } | null)?.openNewPieceModal === true
  );
  const [newPieceName, setNewPieceName] = useState("");
  const [newPieceClayBody, setNewPieceClayBody] = useState("");
  const [newPieceWeight, setNewPieceWeight] = useState("");
  const [newPieceStage, setNewPieceStage] = useState<PieceStage>("greenware");
  const [createError, setCreateError] = useState<string | null>(null);
  // Which invitation is being answered, and how: only the pressed button
  // shows busy (and keeps focus); its sibling is the one that's disabled.
  const [responding, setResponding] = useState<{
    pieceId: string;
    action: "accept" | "reject";
  } | null>(null);
  const [invitationError, setInvitationError] = useState<string | null>(null);
  const stageParam = searchParams.get("stage");
  const stageFilter: StageFilter = isStageFilter(stageParam) ? stageParam : "all";

  useEffect(() => {
    if ((location.state as { openNewPieceModal?: boolean } | null)?.openNewPieceModal) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const setStageFilter = (next: StageFilter) => {
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("stage");
    else params.set("stage", next);
    setSearchParams(params, { replace: true });
  };

  const closeNewPiece = () => {
    setShowNewPieceModal(false);
    setNewPieceName("");
    setNewPieceClayBody("");
    setNewPieceWeight("");
    setNewPieceStage("greenware");
    setCreateError(null);
  };

  const handleCreatePiece = async () => {
    if (!newPieceName.trim() || createPiece.isPending || !user) return;
    setCreateError(null);
    try {
      const piece = await createPiece.mutateAsync({
        name: newPieceName.trim(),
        clayBody: newPieceClayBody.trim() || null,
        weight: newPieceWeight.trim() || null,
        currentStage: newPieceStage,
      });
      closeNewPiece();
      navigate(`/pieces/${piece.id}`);
    } catch (err) {
      setCreateError(describeFailure(err, "Your entries are still here. Check your connection and try again."));
    }
  };

  const handleInvitation = async (pieceId: string, action: "accept" | "reject") => {
    if (responding) return;
    setResponding({ pieceId, action });
    setInvitationError(null);
    try {
      await respondToInvitation.mutateAsync({ id: pieceId, action });
    } catch (error) {
      setInvitationError(describeFailure(error));
    } finally {
      setResponding(null);
    }
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(authLoading || isLoading);
  if (pageGate.holding || authLoading || isLoading) {
    return (
      <PageLayout maxWidth="wide">
        <PageHeader title="Pieces" />
        <CardsSkeleton count={6} label="Loading pieces" />
      </PageLayout>
    );
  }

  // A failed load is an error with Try again, never "No pieces yet".
  if (isError && !pieceData) {
    return (
      <PageLayout maxWidth="wide">
        <PageHeader title="Pieces" />
        <LoadError
          title="Pieces not loaded"
          onRetry={() => void refetch()}
          retrying={isRefetching}
        />
      </PageLayout>
    );
  }

  const activePieces = pieces.filter((p) => !p.isArchived);
  const archivedPieces = pieces.filter((p) => p.isArchived);

  const grouped: Record<PieceStage, PotteryPiece[]> = {
    greenware: [],
    bisqueware: [],
    fired: [],
  };
  for (const piece of activePieces) {
    grouped[piece.currentStage].push(piece);
  }

  const visibleStages = STAGE_ORDER.filter(
    (stage) => grouped[stage].length > 0 && (stageFilter === "all" || stageFilter === stage),
  );
  const isEmpty =
    activePieces.length === 0 && sharedPieces.length === 0 && invitations.length === 0;
  // The subtitle is live state: how many pieces, and how many are fired.
  const piecesSummary = [
    activePieces.length > 0 && `${activePieces.length} piece${activePieces.length === 1 ? "" : "s"}`,
    grouped.fired.length > 0 && `${grouped.fired.length} fired`,
  ]
    .filter(Boolean)
    .join(" · ");

  const newPieceButton = (label: string) => (
    <Button onClick={() => setShowNewPieceModal(true)}>
      <AddIcon />
      {label}
    </Button>
  );

  return (
    <PageLayout maxWidth="wide" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        title="Pieces"
        description={piecesSummary || undefined}
        actions={isEmpty ? undefined : newPieceButton("New piece")}
      />

      {invitations.length > 0 && (
        <Panel title="Invitations" flush>
          {invitationError && (
            <Notice tone="danger" title="Invitation not answered" className="pieces-panel-notice">{invitationError}</Notice>
          )}
          <Ledger
            ariaLabel="Piece invitations"
            items={invitations.map(({ piece, owner }) => {
              const busy = responding?.pieceId === piece.id ? responding.action : null;
              return {
                id: piece.id,
                leading: (
                  <Avatar name={owner.displayName} src={owner.photoDataUrl ?? undefined} size="md" />
                ),
                title: piece.name,
                meta: `${owner.displayName} invited you to edit`,
                actions: (
                  <span className="pieces-actions">
                    <Button
                      size="sm"
                      loading={busy === "accept"}
                      loadingLabel="Accepting…"
                      disabled={busy === "reject"}
                      onClick={() => void handleInvitation(piece.id, "accept")}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busy === "reject"}
                      loadingLabel="Declining…"
                      disabled={busy === "accept"}
                      onClick={() => void handleInvitation(piece.id, "reject")}
                    >
                      Decline
                    </Button>
                  </span>
                ),
              };
            })}
          />
        </Panel>
      )}

      {isEmpty && (
        <Panel className="pieces-empty">
          <EmptyState
            centered
            title="No pieces yet"
            description="Log your first piece to track it through greenware, bisqueware, and the final firing."
            action={newPieceButton("Log your first piece")}
          />
        </Panel>
      )}

      {activePieces.length > 0 && (
        <div className="pieces-list">
          <SegmentedControl<StageFilter>
            ariaLabel="Show pieces at stage"
            className="pieces-filter"
            value={stageFilter}
            onValueChange={setStageFilter}
            options={[
              { value: "all", label: "All" },
              ...STAGE_ORDER.map((stage) => ({
                value: stage,
                label: STAGE_LABELS[stage],
                icon: <StageIcon stage={stage} />,
              })),
            ]}
          />

          {visibleStages.map((stage) => (
            <PieceGroup
              key={stage}
              title={STAGE_LABELS[stage]}
              icon={<StageIcon stage={stage} size={20} />}
              pieces={grouped[stage].length}
            >
              {grouped[stage].map((piece) => (
                <PieceCard key={piece.id} piece={piece} />
              ))}
            </PieceGroup>
          ))}

          {visibleStages.length === 0 && stageFilter !== "all" && (
            <EmptyState
              title={`Nothing at ${STAGE_LABELS[stageFilter].toLowerCase()} right now`}
              description="Pieces show up here when they reach this stage."
              action={
                <Button variant="secondary" size="sm" onClick={() => setStageFilter("all")}>
                  Show all pieces
                </Button>
              }
            />
          )}
        </div>
      )}

      {sharedPieces.length > 0 && (
        <PieceGroup title="Shared with you" icon={<PeopleIcon />} pieces={sharedPieces.length}>
          {sharedPieces.map(({ piece, owner }) => (
            <PieceCard key={piece.id} piece={piece} owner={owner} showStage />
          ))}
        </PieceGroup>
      )}

      {archivedPieces.length > 0 && (
        <Disclosure summary="Archived" meta={archivedPieces.length} className="pieces-archived">
          <ul className="ds-cards pieces-cards">
            {archivedPieces.map((piece) => (
              <PieceCard key={piece.id} piece={piece} archived />
            ))}
          </ul>
        </Disclosure>
      )}

      <DialogSurface
        open={showNewPieceModal}
        onClose={closeNewPiece}
        tier="task"
        ariaLabelledBy="new-piece-title"
        busy={createPiece.isPending}
      >
        <DialogHeader
          title="New piece"
          titleId="new-piece-title"
          description="Add photos and glazes as it goes."
          onClose={closeNewPiece}
        />
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreatePiece();
          }}
        >
          <DialogBody>
            {createError && <Notice tone="danger" title="Piece not created">{createError}</Notice>}
            <TextField
              label="Name"
              placeholder="e.g. Tall mug, small bowl"
              value={newPieceName}
              onChange={(e) => setNewPieceName(e.target.value)}
              required
              autoFocus
            />
            <div className="np-stage">
              <span className="np-stage__label" id="new-piece-stage-label">
                Stage
              </span>
              <SegmentedControl<PieceStage>
                ariaLabelledBy="new-piece-stage-label"
                fill
                value={newPieceStage}
                onValueChange={setNewPieceStage}
                options={STAGE_ORDER.map((stage) => ({
                  value: stage,
                  label: STAGE_LABELS[stage],
                  icon: <StageIcon stage={stage} />,
                }))}
              />
              {newPieceStage !== "greenware" && (
                <span className="np-stage__hint">
                  Earlier stages count as done, without a date.
                </span>
              )}
            </div>
            <TextField
              label="Clay body"
              hint="Optional, e.g. stoneware or porcelain"
              value={newPieceClayBody}
              onChange={(e) => setNewPieceClayBody(e.target.value)}
            />
            <TextField
              label="Weight"
              hint="Optional, in grams or ounces, e.g. 250g or 8 oz"
              value={newPieceWeight}
              onChange={(e) => setNewPieceWeight(e.target.value)}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="dismiss"
              disabled={createPiece.isPending}
              onClick={closeNewPiece}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!newPieceName.trim()} loading={createPiece.isPending} loadingLabel="Creating…">
              Create piece
            </Button>
          </DialogFooter>
        </form>
      </DialogSurface>
    </PageLayout>
  );
}
