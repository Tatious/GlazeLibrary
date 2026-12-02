/**
 * Combination Card Component
 * A collection ticket (`.ds-card`) for one glaze combination: the cover photo
 * bleeding to the ticket's top edge (Official and each layer's tile printed
 * on it), the top glaze then "over" the layers under it, cone/coats meta, and
 * the ownership status.
 */

import { Link } from "react-router-dom";
import { CheckIcon, ImageIcon, VerifiedIcon } from "@tatious/icons";
import { MarkToggle, MediaFrame, MediaLabel, Status, type StatusTone } from "@tatious/ui";
import type { GlazeCombination } from "../types/models";
import {
  useMyGlazes,
  useToggleCombinationFavorite,
} from "../hooks/useGlazeData";
import { coatsTopFirstText, comboGlazeIds, comboName, topLayer } from "../lib/comboLayers";
import { LayerNames, LayerSwatches } from "./layers/Layers";
import { useAuth } from "../hooks/useAuth";
import { prefixCdnUrl } from "../utils/glazeUtils";
import { useSelectionState, type SelectionStore } from "../hooks/useBatchSelect";
import {
  imageMorphId,
  captureImageMorph,
  useImageMorph,
} from "../lib/imageMorph";

interface CombinationCardProps {
  combination: GlazeCombination;
  /**
   * When true, the card behaves as a selection target (no nav, no favorite
   * button) and renders a checkmark overlay reflecting the store's state.
   */
  selectionMode?: boolean;
  /** Selection store — the card subscribes to its own key only. */
  selectionStore?: SelectionStore;
}

/**
 * "Can make" when the studio has every layer's glaze; otherwise which one is
 * missing (two layers keep "Need top"/"Need bottom"), or how many.
 */
function ownershipStatus(owned: boolean[]): {
  tone: StatusTone;
  label: string;
} {
  const missing = owned.filter((has) => !has).length;
  if (missing === 0) return { tone: "ok", label: "Can make" };
  if (missing === owned.length) return { tone: "neutral", label: "Not owned" };
  if (owned.length === 2) return { tone: "neutral", label: owned[1] ? "Need bottom" : "Need top" };
  return { tone: "neutral", label: `Need ${missing} of ${owned.length}` };
}

export function CombinationCard({
  combination,
  selectionMode = false,
  selectionStore,
}: CombinationCardProps) {
  const myGlazes = useMyGlazes();
  const toggleFavorite = useToggleCombinationFavorite();
  // Favorites are per-user — hide the heart for signed-out visitors so we
  // don't show an affordance that would just bounce them to /login.
  const { user } = useAuth();

  // Shared-element morph: the cover photo flies into (and back from) the
  // CombinationDetailPage hero across the route change. The ref is attached to
  // the photo box only in nav mode (not selection mode).
  const morphRef = useImageMorph(imageMorphId("combination", combination.id));

  const owned = combination.layers.map((layer) => myGlazes.glazes[layer.glazeId]?.owned ?? false);
  const isFavorited =
    myGlazes.favoriteCombinations?.includes(combination.id) ?? false;

  // v3.0: photos are nested in entries - get cover photo from first entry
  const allPhotos = combination.entries?.flatMap((e) => e.photos) ?? [];
  const coverPhoto = allPhotos.find((p) => p.isCover) ?? allPhotos[0];

  // Get display info from first entry (for cone, coats, isOfficial)
  const firstEntry = combination.entries?.[0];
  const displayName = comboName(combination);
  const cone = firstEntry?.cone ?? "?";
  // Coats read top first, like the name; unknown coats are left out.
  const coatsTopFirst = coatsTopFirstText(firstEntry, combination.layers.length);
  const coatsText = coatsTopFirst ? ` · ${coatsTopFirst} coats` : "";
  const isOfficial = firstEntry?.isOfficial ?? false;
  const ownership = ownershipStatus(owned);
  // Two lines: the top coat names the combination, "over …" names the
  // layers under it (clamped; the full name is the link's title).
  const topName = topLayer(combination)?.displayName ?? displayName;
  const underLayers = combination.layers.slice(0, -1).map((layer) => ({ glazeId: layer.glazeId, name: layer.displayName }));

  const media = (selectionMark?: React.ReactNode) => (
    // Aspect-locked on the stage tone; the photo fades in (not when cached), and a failed one says so.
    <MediaFrame
      ref={selectionMode ? undefined : morphRef}
      className="ds-card__media ds-card__media--bleed gl-ticket__media"
      aspect="1"
      src={coverPhoto ? prefixCdnUrl(coverPhoto.url) || coverPhoto.url : undefined}
      overlay={<>
      {isOfficial && (
        <MediaLabel icon={<VerifiedIcon aria-hidden="true" />}>Official</MediaLabel>
      )}
      {/* Each layer's own tile: the base at the back, the top in front. */}
      <LayerSwatches glazeIds={comboGlazeIds(combination)} size="card" />
      {selectionMark}
      </>}
    >
      <span className="gl-ticket__empty">
        <ImageIcon aria-hidden="true" />
        <span className="ds-visually-hidden">No photo</span>
      </span>
    </MediaFrame>
  );

  const title = (
    <>
      <span className="gl-ticket__top">{topName}</span>{" "}
      <span className="gl-ticket__over">
        {underLayers.length > 0 && <LayerNames layers={underLayers} leadingOver />}
      </span>
    </>
  );

  const meta = (
    <p className="ds-card__meta gl-ticket__meta">
      Cone {cone}{coatsText}
    </p>
  );

  const labels = (
    <span className="gl-ticket__labels">
      <Status tone={ownership.tone}>{ownership.label}</Status>
    </span>
  );

  // Selection mode: render the subscribe-aware variant so the card
  // re-renders only when its own key flips — the parent grid stays
  // untouched. No favorite button here.
  if (selectionMode && selectionStore) {
    return (
      <SelectableCombinationCard
        combination={combination}
        displayName={displayName}
        title={title}
        store={selectionStore}
        media={media}
        meta={meta}
        labels={labels}
      />
    );
  }

  return (
    <div className="ds-card gl-ticket">
      {media()}
      <h3 className="ds-card__title gl-ticket__title">
        <Link
          to={`/combination/${combination.id}`}
          onClick={() =>
            captureImageMorph(imageMorphId("combination", combination.id))
          }
          className="gl-ticket__link ds-card__target"
          title={displayName}
        >
          {title}
        </Link>
      </h3>
      {meta}
      <div className="ds-card__actions gl-ticket__foot">
        {labels}
        {/* Favorite button — a sibling of the stretched <Link>, raised above
            it, so controls never nest. Hidden for signed-out visitors. */}
        {user && (
          <MarkToggle
            className="gl-ticket__fav"
            glyph="favorite"
            label={`Favorite ${displayName}`}
            pressed={isFavorited}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleFavorite(combination.id);
            }}
          />
        )}
      </div>
    </div>
  );
}

// ============================================================================
// SelectableCombinationCard
// Subscribes to its own selection key only so a toggle re-renders just this
// card, not the rest of the (virtualized) grid.
// ============================================================================

interface SelectableCombinationCardProps {
  combination: GlazeCombination;
  displayName: string;
  title: React.ReactNode;
  store: SelectionStore;
  media: (selectionMark: React.ReactNode) => React.ReactNode;
  meta: React.ReactNode;
  labels: React.ReactNode;
}

function SelectableCombinationCard({
  combination,
  displayName,
  title,
  store,
  media,
  meta,
  labels,
}: SelectableCombinationCardProps) {
  const key = `combination:${combination.id}`;
  const state = useSelectionState(store, key);
  const selected = state === "selected";

  if (state === "in") {
    return (
      <div className="ds-card gl-ticket is-in" aria-disabled="true">
        {media(null)}
        <span className="ds-card__title gl-ticket__title">{title}</span>
        {meta}
        <span className="ds-card__actions gl-ticket__foot">
          <span className="ds-card__meta gl-in-target">
            <CheckIcon aria-hidden="true" />
            In {store.getLockedName()}
          </span>
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => store.toggle(key)}
      className="ds-card gl-ticket"
      aria-pressed={selected}
      aria-label={selected ? `Deselect ${displayName}` : `Select ${displayName}`}
    >
      {media(
        <span
          className={`gl-select-mark${selected ? " is-selected" : ""}`}
          aria-hidden="true"
        >
          {selected ? <CheckIcon /> : null}
        </span>,
      )}
      <span className="ds-card__title gl-ticket__title">{title}</span>
      {meta}
      <span className="ds-card__actions gl-ticket__foot">{labels}</span>
    </button>
  );
}
