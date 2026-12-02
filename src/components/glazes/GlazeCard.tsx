/**
 * Glaze cards for the Glazes catalog: a DS ticket (`.ds-card`) led by a large,
 * square glaze photo.
 *
 * `GlazeCard` is memoized so toggling selection on one card doesn't re-render
 * the other ~600 cards in the grid. All props are stable refs (callbacks are
 * `useCallback`'d in the parent, glaze objects come from React Query and don't
 * change identity between renders).
 */

import { memo, type ReactNode, type Ref } from "react";
import { Link } from "react-router-dom";
import { MarkToggle, MediaFrame, Status } from "@tatious/ui";
import { useSelectionState, type SelectionStore } from "../../hooks/useBatchSelect";
import { CheckIcon } from "@tatious/icons";
import type { Glaze } from "../../types/models";
import {
  imageMorphId,
  captureImageMorph,
  useImageMorph,
} from "../../lib/imageMorph";

interface GlazeCardProps {
  glaze: Glaze;
  isOwned: boolean;
  isFavorite: boolean;
  /** Shows an "Owned" status; off when the grid only lists owned glazes. */
  showOwnedStatus: boolean;
  comboCount: number;
  thumbnail: string | null | undefined;
  batchActive: boolean;
  selectionStore: SelectionStore;
  showFavoriteBtn: boolean;
  showInventoryBtn: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleOwned: (id: string) => void;
}

const comboLabel = (count: number) =>
  `${count} combo${count !== 1 ? "s" : ""}`;

function GlazeMedia({
  glaze,
  thumbnail,
  morphRef,
  selectionMark,
}: {
  glaze: Glaze;
  thumbnail: string | null | undefined;
  morphRef?: Ref<HTMLDivElement>;
  selectionMark?: ReactNode;
}) {
  return (
    // The card title names the glaze, so the photo itself is decorative.
    <MediaFrame ref={morphRef as never} className="ds-card__media ds-card__media--bleed glaze-card__media" aspect="1" src={thumbnail ?? undefined} overlay={selectionMark}>
      <span className="glaze-card__placeholder" aria-hidden="true">
        {glaze.code.split("-")[0]}
      </span>
    </MediaFrame>
  );
}

export const GlazeCard = memo(function GlazeCard({
  glaze,
  isOwned,
  isFavorite,
  showOwnedStatus,
  comboCount,
  thumbnail,
  batchActive,
  selectionStore,
  showFavoriteBtn,
  showInventoryBtn,
  onToggleFavorite,
  onToggleOwned,
}: GlazeCardProps) {
  // Shared-element morph: this thumbnail flies into (and back from) the
  // GlazeDetailPage hero across the route change. The ref is attached only in
  // nav mode below; the effect no-ops until then.
  const morphRef = useImageMorph(imageMorphId("glaze", glaze.id));

  // In selection mode the card is a selection target. A dedicated
  // subcomponent subscribes to ONLY its own selection key, so toggling one
  // card never re-renders the others.
  if (batchActive) {
    return (
      <SelectableGlazeCard
        glaze={glaze}
        thumbnail={thumbnail}
        comboCount={comboCount}
        store={selectionStore}
      />
    );
  }

  return (
    <article className="ds-card glaze-card">
      <Link
        to={`/glaze/${glaze.id}`}
        state={{ fromList: "/glazes" }}
        className="glaze-card__link ds-card__target"
        onClick={() => captureImageMorph(imageMorphId("glaze", glaze.id))}
      >
        <GlazeMedia glaze={glaze} thumbnail={thumbnail} morphRef={morphRef} />
        <h3 className="ds-card__title glaze-card__title">{glaze.name}</h3>
      </Link>
      <p className="ds-card__meta glaze-card__meta">
        {glaze.code} · Cone {glaze.cone.join("/")}
      </p>
      <div className="ds-card__actions glaze-card__foot">
        <span className="ds-card__meta">{comboLabel(comboCount)}</span>
        {showOwnedStatus && isOwned && <Status tone="ok">Owned</Status>}
        {(showFavoriteBtn || showInventoryBtn) && (
          <span className="glaze-card__buttons">
            {showFavoriteBtn && (
              <MarkToggle
                glyph="favorite"
                label={`Favorite ${glaze.name}`}
                pressed={isFavorite}
                onPressedChange={() => onToggleFavorite(glaze.id)}
              />
            )}
            {showInventoryBtn && (
              <MarkToggle
                glyph="owned"
                label={`${glaze.name} owned`}
                pressed={isOwned}
                onPressedChange={() => onToggleOwned(glaze.id)}
              />
            )}
          </span>
        )}
      </div>
    </article>
  );
});

interface SelectableGlazeCardProps {
  glaze: Glaze;
  thumbnail: string | null | undefined;
  comboCount: number;
  store: SelectionStore;
}

/**
 * Only mounted while select mode is active. A toggle flips this card's own
 * key in the store, which notifies only this subscriber. A glaze already in
 * the pinned piece or collection reads "In <name>" and can't be picked.
 */
function SelectableGlazeCard({
  glaze,
  thumbnail,
  comboCount,
  store,
}: SelectableGlazeCardProps) {
  const selectionKey = `glaze:${glaze.id}`;
  const state = useSelectionState(store, selectionKey);
  const isSelected = state === "selected";
  const isIn = state === "in";
  const onToggle = () => store.toggle(selectionKey);

  return (
    <div
      className={`ds-card glaze-card glaze-card--selectable${isIn ? " is-in" : ""}`}
      onClick={isIn ? undefined : onToggle}
      role="button"
      aria-pressed={isIn ? undefined : isSelected}
      aria-disabled={isIn || undefined}
      tabIndex={0}
      onKeyDown={(e) => {
        if (isIn) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      <div className="glaze-card__link">
        <GlazeMedia
          glaze={glaze}
          thumbnail={thumbnail}
          selectionMark={
            isIn ? undefined : (
              <span className={`gl-select-mark${isSelected ? " is-selected" : ""}`} aria-hidden="true">
                {isSelected ? <CheckIcon /> : null}
              </span>
            )
          }
        />
        <h3 className="ds-card__title glaze-card__title">{glaze.name}</h3>
      </div>
      <p className="ds-card__meta glaze-card__meta">
        {glaze.code} · Cone {glaze.cone.join("/")}
      </p>
      <div className="ds-card__actions glaze-card__foot">
        {isIn ? (
          <span className="ds-card__meta gl-in-target">
            <CheckIcon aria-hidden="true" />
            In {store.getLockedName()}
          </span>
        ) : (
          <span className="ds-card__meta">{comboLabel(comboCount)}</span>
        )}
      </div>
    </div>
  );
}
