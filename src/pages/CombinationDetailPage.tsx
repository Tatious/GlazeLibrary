/**
 * Combination Detail Page
 *
 * One layering of two or more glazes: the current entry's photo as the hero (morphing out of the
 * card that was clicked), its firing details and layers beside it, then
 * related combinations made only from owned glazes.
 */

import { useEffect, useState, type SyntheticEvent } from "react";
import {
  Link,
  useLocation,
  useParams,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ConfirmDialog,
  Facts,
  IconButton,
  Ledger,
  MarkToggle,
  MediaLabel,
  PageHeader,
  Panel,
  Status,
  Tag,
  type LedgerItem,
  type MenuEntry,
  useLoadingGate,
  useToast,
} from "@tatious/ui";
import { AddIcon, AddToCollectionIcon, AddToPieceIcon, ChevronLeftIcon, ChevronRightIcon, DeleteIcon, EditIcon, ExpandIcon, FavoriteIcon, ShuffleIcon, VerifiedIcon } from "@tatious/icons";
import {
  useCombination,
  useCombinations,
  useGlazeThumbnails,
  useMyGlazes,
  useToggleGlazeOwned,
  useToggleGlazeFavorite,
  useToggleCombinationFavorite,
} from "../hooks/useGlazeData";
import { useAuth } from "../hooks/useAuth";
import { deleteUpload } from "../api/uploadsApi";
import { prefixCdnUrl } from "../utils/glazeUtils";
import {
  comboGlazeIds,
  comboName,
  entryCoats,
  layersToParam,
  ownsEveryLayer,
} from "../lib/comboLayers";
import { imageMorphId, useImageMorph } from "../lib/imageMorph";
import { AddToContainerModal } from "../components/AddToContainerModal";
import { CombinationGridSimple } from "../components/CombinationGrid";
import { PageLayout } from "../components/PageLayout";
import { LayerNames } from "../components/layers/Layers";
import { ImageLightbox } from "../components/ImageLightbox";
import {
  continueSurpriseJourney,
  readSurpriseJourney,
} from "../utils/surpriseJourney";
import { PageSkeleton } from "../components/PageSkeleton";
import { NotFoundPage } from "../components/NotFoundPage";

/**
 * Official tests credit the maker ("AMACO"), not the importer's account label
 * ("AMACO brent"): the label always starts with the maker's name.
 */
function officialMaker(submittedBy: string): string {
  return submittedBy.trim().split(/\s+/)[0] || submittedBy;
}

/** The hero takes the photo's shape, between square and 4:3 landscape. */
function heroRatio(width: number, height: number): number {
  if (!width || !height) return 1;
  return Math.min(4 / 3, Math.max(1, width / height));
}

export function CombinationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();

  const { data: combination, isLoading, error } = useCombination(id ?? "");
  // Shared-element morph target: the hero photo morphs out of the combination
  // card cover that was clicked. `ready` gates the effect until the hero renders
  // (after the query resolves) so it measures its true landing rect.
  const heroMorphRef = useImageMorph(
    imageMorphId("combination", id ?? ""),
    !isLoading && !!combination,
    true, // detail hero: offer its rect as the reverse-morph source on back
  );
  const myGlazes = useMyGlazes();
  const toggleOwned = useToggleGlazeOwned();
  const toggleFavorite = useToggleGlazeFavorite();
  const toggleCombinationFavorite = useToggleCombinationFavorite();

  const [isDeleting, setIsDeleting] = useState(false);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);
  const [currentEntryIndex, setCurrentEntryIndex] = useState(0);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAddToCollectionOpen, setIsAddToCollectionOpen] = useState(false);
  const [isAddToPieceOpen, setIsAddToPieceOpen] = useState(false);
  const [heroRatios, setHeroRatios] = useState<Record<string, number>>({});
  const toast = useToast();

  const isCombinationFavorited =
    myGlazes.favoriteCombinations?.includes(id ?? "") ?? false;

  // Entry selected by the ?entry= query param (by entry id).
  const urlEntryId = searchParams.get("entry");

  useEffect(() => {
    if (!combination?.entries?.length) return;

    if (urlEntryId) {
      const index = combination.entries.findIndex((e) => e.id === urlEntryId);
      if (index !== -1) {
        setCurrentEntryIndex(index);
        setCurrentPhotoIndex(0);
        return;
      }
    }
    setCurrentEntryIndex(0);
    setCurrentPhotoIndex(0);
  }, [id, urlEntryId, combination?.entries?.length, combination?.entries]);

  // Related combinations share a glaze in any layer.
  const { data: allCombinations } = useCombinations();
  // Each layer's glaze tile for the Layers ledger.
  const thumbnails = useGlazeThumbnails();

  // Back returns to wherever the visitor came from (keeping its scroll and
  // the reverse photo morph); a deep link falls back to the catalog.
  const hasInAppHistory =
    ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
  const back = hasInAppHistory
    ? { label: "Back", onSelect: () => navigate(-1) }
    : {
        label: "Combinations",
        href: "/combinations",
        onSelect: () => navigate("/combinations"),
      };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (pageGate.holding || isLoading) {
    return (
      <PageSkeleton maxWidth="7xl" label="Loading combination" variant="lines" />
    );
  }

  if (error || !combination) {
    return <NotFoundPage title="Combination not found" back={{ label: "Combinations", href: "/combinations" }} />;
  }

  const entries = combination.entries || [];
  const currentEntry = entries[currentEntryIndex];

  const displayName = comboName(combination);

  // Results step one at a time; each starts on its first photo.
  const goToEntry = (index: number) => {
    setCurrentEntryIndex(index);
    setCurrentPhotoIndex(0);
  };

  const handleDeleteEntry = async (entryId: string) => {
    setIsDeleting(true);
    try {
      await deleteUpload(entryId);
      await queryClient.invalidateQueries({ queryKey: ["combinations"] });
      // Last entry gone: the combination page no longer has anything to show.
      if (entries.length <= 1) {
        navigate("/combinations", { state: { message: "Result deleted" } });
      } else {
        goToEntry(0);
        setDeletingEntryId(null);
      }
    } catch (err) {
      console.error("Delete failed:", err);
      toast({
        tone: "danger",
        message: "Result not deleted",
        action: { label: "Try again", onAction: () => void handleDeleteEntry(entryId) },
      });
    } finally {
      setIsDeleting(false);
      setDeletingEntryId(null);
    }
  };

  // Only the owner can delete their own uploaded entry; official entries are permanent.
  const canDeleteEntry = (entry: (typeof entries)[0] | undefined) => {
    if (!entry || !user || entry.isOfficial) return false;
    return entry.userId === user.uid;
  };

  // User-uploaded entries (with a userId) are editable by their owner or an admin.
  const canEditEntry = (entry: (typeof entries)[0] | undefined) => {
    if (!entry || !user || !entry.userId) return false;
    if (isAdmin) return true;
    return entry.userId === user.uid;
  };

  const isOwned = (glazeId: string) => myGlazes.glazes[glazeId]?.owned ?? false;
  const ownsAll = ownsEveryLayer(combination, isOwned);
  // One way to say it: "You can make this", or which glaze you're missing.
  // Top first, the way the name reads.
  const missingNames = [...combination.layers]
    .reverse()
    .filter((layer) => !isOwned(layer.glazeId))
    .map((layer) => layer.displayName);
  const makeStatus = ownsAll ? (
    <Status tone="ok">You can make this</Status>
  ) : missingNames.length > 0 ? (
    <Status>{missingNames.length > 2 ? `Need ${missingNames.length} glazes` : `Need ${missingNames.join(" and ")}`}</Status>
  ) : null;

  const surpriseJourney = readSurpriseJourney(location.state, "combination");
  const canShuffleAgain = (surpriseJourney?.poolIds.length ?? 0) > 1;
  const handleShuffleAgain = () => {
    if (!surpriseJourney) return;
    const next = continueSurpriseJourney(surpriseJourney, combination.id);
    if (!next) return;
    navigate(`/combination/${next.id}`, {
      replace: true,
      state: { surprise: next.journey },
    });
  };

  // Related recommendations outside Shop must be fully makeable from the
  // user's inventory. Shop is the only surface that recommends unowned glazes.
  const comboGlazes = new Set(comboGlazeIds(combination));
  const relatedCombinations = (allCombinations ?? [])
    .filter(
      (c) =>
        c.id !== combination.id &&
        c.layers.some((layer) => comboGlazes.has(layer.glazeId)) &&
        ownsEveryLayer(c, isOwned),
    )
    .slice(0, 6);

  const photos = currentEntry?.photos ?? [];
  const currentPhoto = photos[currentPhotoIndex];
  const fullImageUrl = currentPhoto ? prefixCdnUrl(currentPhoto.url) : null;
  const hasManyPhotos = photos.length > 1;

  // Full screen flips through every result's photos in order.
  const photoStops = entries.flatMap((entry, entryIndex) =>
    entry.photos.map((_, photoIndex) => ({ entryIndex, photoIndex })),
  );
  const stopIndex = photoStops.findIndex(
    (stop) => stop.entryIndex === currentEntryIndex && stop.photoIndex === currentPhotoIndex,
  );
  const stepPhoto = (step: 1 | -1) => {
    if (photoStops.length < 2) return;
    const next = photoStops[(Math.max(stopIndex, 0) + step + photoStops.length) % photoStops.length];
    setCurrentEntryIndex(next.entryIndex);
    setCurrentPhotoIndex(next.photoIndex);
  };

  // What the current result is: its firing, then where it sits.
  const firingFacts = currentEntry
    ? [currentEntry.cone && `Cone ${currentEntry.cone}`, currentEntry.clayBody?.trim()].filter(Boolean).join(" · ")
    : "";
  const lightboxCaption = [
    firingFacts,
    entries.length > 1 && `${currentEntryIndex + 1} of ${entries.length}`,
    hasManyPhotos && `photo ${currentPhotoIndex + 1} of ${photos.length}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const heroAlt = currentEntry
    ? [
        displayName,
        [currentEntry.cone && `cone ${currentEntry.cone}`, currentEntry.clayBody?.trim() && `on ${currentEntry.clayBody.trim()}`]
          .filter(Boolean)
          .join(" "),
      ]
        .filter(Boolean)
        .join(", ")
    : displayName;
  const currentRatio = currentPhoto ? heroRatios[currentPhoto.url] ?? 1 : 1;
  const measureHero = (url: string) => (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    const ratio = heroRatio(naturalWidth, naturalHeight);
    setHeroRatios((known) => (known[url] === ratio ? known : { ...known, [url]: ratio }));
  };

  const coatLabel = (n: number) => `${n} coat${n !== 1 ? "s" : ""}`;

  // Listed top first, the way the name reads; the base goes on first.
  const coats = entryCoats(currentEntry, combination.layers.length);
  const layerCount = combination.layers.length;
  const layerItems: LedgerItem[] = currentEntry
    ? combination.layers
        .map((layer, index) => ({
          glazeId: layer.glazeId,
          name: layer.displayName,
          image: thumbnails?.get(layer.glazeId) ?? null,
          role:
            index === layerCount - 1
              ? "Top coat"
              : index === 0
                ? layerCount === 2 ? "Bottom coat" : "Base coat"
                : `Layer ${index + 1}`,
          coats: coats[index],
          owned: isOwned(layer.glazeId),
          favorite: myGlazes.glazes[layer.glazeId]?.favorite ?? false,
          key: `${index}-${layer.glazeId}`,
        }))
        .reverse()
        .map((layer) => ({
        id: layer.key,
        leading: layer.image ? (
          <img src={layer.image} alt="" className="gl-combo-layer__thumb" />
        ) : (
          <span className="gl-combo-layer__thumb" aria-hidden="true" />
        ),
        title: layer.name,
        meta: layer.coats ? `${layer.role} · ${coatLabel(layer.coats)}` : layer.role,
        href: `/glaze/${layer.glazeId}`,
        onSelect: () => navigate(`/glaze/${layer.glazeId}`),
        // Only the missing layer is marked; the header says the rest.
        status: layer.owned ? undefined : <Status>Need</Status>,
        actions:
          user || isAdmin ? (
            <>
              {user && (
                <MarkToggle
                  glyph="favorite"
                  label={`Favorite ${layer.name}`}
                  pressed={Boolean(layer.favorite)}
                  onPressedChange={() => toggleFavorite(layer.glazeId)}
                />
              )}
              {isAdmin && (
                <MarkToggle
                  glyph="owned"
                  label={`${layer.name} in inventory`}
                  pressed={Boolean(layer.owned)}
                  onPressedChange={() => toggleOwned(layer.glazeId)}
                />
              )}
            </>
          ) : undefined,
      }))
    : [];

  // Entry tags for every entry; AI characteristics only for scraped entries (no userId).
  const entryTags = currentEntry
    ? [
        ...(currentEntry.tags ?? []),
        ...(!currentEntry.userId
          ? [
              ...(combination.ai?.colors ?? []),
              ...(combination.ai?.finish ? [combination.ai.finish] : []),
              ...(combination.ai?.style ? [combination.ai.style] : []),
              ...(combination.ai?.effects ?? []),
            ]
          : []),
      ]
    : [];

  const submitterName = currentEntry
    ? currentEntry.isOfficial
      ? officialMaker(currentEntry.submittedBy)
      : !currentEntry.userId
        ? currentEntry.submittedBy
        : currentEntry.userId === user?.uid
          ? "you"
          : null
    : null;
  const resultAnnouncement =
    currentEntry && entries.length > 1
      ? `Result ${currentEntryIndex + 1} of ${entries.length}${
          [currentEntry.cone && `cone ${currentEntry.cone}`, currentEntry.clayBody?.trim(), submitterName && `by ${submitterName}`]
            .filter(Boolean)
            .map((part, index) => (index === 0 ? `: ${part}` : `, ${part}`))
            .join("")
        }`
      : "";

  const submittedBy = currentEntry ? (
    currentEntry.isOfficial || !currentEntry.userId ? (
      currentEntry.isOfficial
        ? officialMaker(currentEntry.submittedBy)
        : currentEntry.submittedBy
    ) : (
      <Link to={`/user/${currentEntry.userId}`} className="ds-link">
        {currentEntry.userId === user?.uid
          ? "You"
          : `User ${currentEntry.userId.slice(0, 8)}`}
      </Link>
    )
  ) : null;

  // One labelled action (Favorite); every other command is a titled ⋯ menu
  // row, ending in "…" when it opens a dialog or a confirm.
  const headerMenu: MenuEntry[] = [];
  if (user) {
    headerMenu.push(
      {
        id: "collection",
        label: "Add to collection…",
        icon: <AddToCollectionIcon aria-hidden="true" />,
        onSelect: () => setIsAddToCollectionOpen(true),
      },
      {
        id: "piece",
        label: "Add to piece…",
        icon: <AddToPieceIcon aria-hidden="true" />,
        onSelect: () => setIsAddToPieceOpen(true),
      },
    );
  }
  if (user && canShuffleAgain) {
    headerMenu.push({
      id: "shuffle",
      label: "Shuffle again",
      description: "Another random combination you can make",
      icon: <ShuffleIcon aria-hidden="true" />,
      onSelect: handleShuffleAgain,
    });
  }
  if (currentEntry && (canEditEntry(currentEntry) || canDeleteEntry(currentEntry))) {
    headerMenu.push({ id: "sep-entry", separator: true });
    if (canEditEntry(currentEntry)) {
      headerMenu.push({
        id: "edit",
        label: "Edit result…",
        icon: <EditIcon aria-hidden="true" />,
        onSelect: () => navigate(`/upload?edit=${currentEntry.id}&combo=${id}`),
      });
    }
    if (canDeleteEntry(currentEntry)) {
      headerMenu.push({
        id: "delete",
        label: "Delete result…",
        icon: <DeleteIcon aria-hidden="true" />,
        tone: "danger",
        onSelect: () => setDeletingEntryId(currentEntry.id),
      });
    }
  }

  return (
    <>
      <ConfirmDialog
        open={!!deletingEntryId}
        tone="danger"
        title="Delete this result?"
        description="Its photos and notes are removed from this combination for everyone."
        confirmLabel="Delete result"
        busy={isDeleting}
        busyLabel="Deleting…"
        onConfirm={() => deletingEntryId && handleDeleteEntry(deletingEntryId)}
        onCancel={() => setDeletingEntryId(null)}
      />

      <PageLayout maxWidth="7xl" className={["gl-combo-page", pageGate.settle ? "gl-page-arrive" : ""].join(" ").trim()}>
        <PageHeader
          back={back}
          eyebrow="Combination"
          title={
            combination.layers.length > 0 ? (
              <LayerNames
                layers={combination.layers.map((layer) => ({ glazeId: layer.glazeId, name: layer.displayName }))}
              />
            ) : (
              displayName
            )
          }
          description={
            makeStatus ? <span className="gl-combo-badges">{makeStatus}</span> : undefined
          }
          actions={
            user ? (
              <Button
                variant="secondary"
                aria-pressed={isCombinationFavorited}
                onClick={() => id && toggleCombinationFavorite(id)}
              >
                <FavoriteIcon aria-hidden="true" />
                Favorite
              </Button>
            ) : canShuffleAgain ? (
              <Button
                variant="secondary"
                title="Show another random combination using owned glazes"
                onClick={handleShuffleAgain}
              >
                <ShuffleIcon aria-hidden="true" />
                Shuffle again
              </Button>
            ) : undefined
          }
          menu={
            headerMenu.length
              ? {
                  label: "More combination actions",
                  title: displayName,
                  description:
                    entries.length > 1
                      ? `Combination · Result ${currentEntryIndex + 1} of ${entries.length}`
                      : "Combination",
                  items: headerMenu,
                }
              : undefined
          }
        />

        {currentEntry && (
          <div className="gl-combo-detail">
            <div className="gl-combo-hero">
              <div
                ref={heroMorphRef}
                className="gl-combo-hero__frame"
                style={{ "--gl-photo-ratio": currentRatio } as React.CSSProperties}
              >
                {currentPhoto ? (
                  <>
                    <img
                      src={prefixCdnUrl(currentPhoto.url)}
                      alt={heroAlt}
                      decoding="async"
                      className="gl-combo-hero__image"
                      onLoad={measureHero(currentPhoto.url)}
                      onClick={() => setIsFullscreen(true)}
                    />
                    {currentEntry.isOfficial && (
                      <MediaLabel icon={<VerifiedIcon aria-hidden="true" />}>Official</MediaLabel>
                    )}
                    <IconButton
                      size="sm"
                      label="View photo full screen"
                      className="gl-combo-hero__expand"
                      onClick={() => setIsFullscreen(true)}
                    >
                      <ExpandIcon aria-hidden="true" />
                    </IconButton>
                    {hasManyPhotos && (
                      <MediaLabel placement="bottom-start" className="ds-figures">
                        {currentPhotoIndex + 1} / {photos.length}
                      </MediaLabel>
                    )}
                  </>
                ) : (
                  <div className="gl-combo-hero__empty">No photo</div>
                )}
              </div>

              {hasManyPhotos && (
                <div className="gl-combo-thumbs" role="group" aria-label="Photos">
                  {photos.map((photo, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="gl-thumb gl-combo-thumb"
                      aria-label={`Photo ${idx + 1}`}
                      aria-pressed={idx === currentPhotoIndex}
                      onClick={() => setCurrentPhotoIndex(idx)}
                    >
                      <img
                        src={prefixCdnUrl(photo.url)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="gl-combo-info">
              {/* The recipe leads: which glaze goes on top, the coats, and
                  what you're missing. The firing qualifies the photo. */}
              <Panel title={layerCount > 2 ? `${layerCount} layers` : "Layers"} flush>
                <Ledger items={layerItems} ariaLabel="Glaze layers" />
              </Panel>

              <Panel
                title={
                  entries.length > 1
                    ? `Result ${currentEntryIndex + 1} of ${entries.length}`
                    : "Firing"
                }
                actions={
                  entries.length > 1 ? (
                    <>
                      <IconButton
                        size="sm"
                        label="Previous result"
                        onClick={() =>
                          goToEntry(currentEntryIndex === 0 ? entries.length - 1 : currentEntryIndex - 1)
                        }
                      >
                        <ChevronLeftIcon aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        label="Next result"
                        onClick={() =>
                          goToEntry(currentEntryIndex === entries.length - 1 ? 0 : currentEntryIndex + 1)
                        }
                      >
                        <ChevronRightIcon aria-hidden="true" />
                      </IconButton>
                    </>
                  ) : undefined
                }
              >
                <span className="ds-visually-hidden" aria-live="polite">
                  {resultAnnouncement}
                </span>
                <div className="gl-combo-entry">
                  <Facts
                    items={[
                      ...(currentEntry.cone ? [{ label: "Cone", value: currentEntry.cone }] : []),
                      ...(currentEntry.clayBody?.trim()
                        ? [{ label: "Clay body", value: currentEntry.clayBody }]
                        : []),
                      { label: "Submitted by", value: submittedBy },
                      ...(currentEntry.notes
                        ? [
                            {
                              label: "Notes",
                              value: (
                                <span className="gl-combo-notes">
                                  {currentEntry.notes}
                                </span>
                              ),
                              wide: true,
                            },
                          ]
                        : []),
                    ]}
                  />
                  {entryTags.length > 0 && (
                    <ul className="gl-tag-list" aria-label="Result tags">
                      {entryTags.map((tag, idx) => (
                        <li key={`${tag}-${idx}`}>
                          <Tag>{tag}</Tag>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Panel>

              {(combination.tags?.length ?? 0) > 0 && (
                <Panel title="Tags">
                  <ul className="gl-tag-list">
                    {combination.tags!.map((tag) => (
                      <li key={tag}>
                        <Link
                          to={`/?tags=${tag}`}
                          className="ds-button ds-button--secondary ds-button--sm"
                        >
                          {tag}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}

              {user && (
                <Link
                  to={`/upload?layers=${encodeURIComponent(layersToParam(combination.layers))}`}
                  className="ds-button ds-button--secondary ds-button--md gl-combo-add-entry"
                >
                  <AddIcon aria-hidden="true" />
                  Share your result
                </Link>
              )}
            </div>
          </div>
        )}

        {relatedCombinations.length > 0 && (
          <section className="gl-combo-related" aria-labelledby="related-combinations">
            <h2 id="related-combinations" className="ds-text-section">
              Related combinations
            </h2>
            <CombinationGridSimple combinations={relatedCombinations} />
          </section>
        )}

        <ImageLightbox
          src={fullImageUrl}
          alt={heroAlt}
          isOpen={isFullscreen && !!fullImageUrl}
          onClose={() => setIsFullscreen(false)}
          onPrev={photoStops.length > 1 ? () => stepPhoto(-1) : undefined}
          onNext={photoStops.length > 1 ? () => stepPhoto(1) : undefined}
          footer={lightboxCaption || displayName}
        />

        <AddToContainerModal
          kind="collection"
          isOpen={isAddToCollectionOpen}
          onClose={() => setIsAddToCollectionOpen(false)}
          itemType="combination"
          itemId={combination.id}
          itemName={displayName}
        />
        <AddToContainerModal
          kind="piece"
          isOpen={isAddToPieceOpen}
          onClose={() => setIsAddToPieceOpen(false)}
          itemType="combination"
          itemId={combination.id}
          itemName={displayName}
        />
      </PageLayout>
    </>
  );
}
