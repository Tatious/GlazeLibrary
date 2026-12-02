import { useEffect, useMemo, useRef, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
  Link,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Facts,
  IconButton,
  PageHeader,
  Panel,
  Tag,
  useIsCompact,
  useToast,
  type MenuEntry,
  useLoadingGate,
} from "@tatious/ui";
import { AddToCollectionIcon, AddToPieceIcon, ExpandIcon, FavoriteIcon, OwnedIcon, ShuffleIcon } from "@tatious/icons";
import {
  useGlaze,
  useMyGlazes,
  useToggleGlazeOwned,
  useToggleGlazeFavorite,
  useCombinations,
  useUserGlazeResults,
} from "../hooks/useGlazeData";
import { useAuth } from "../hooks/useAuth";
import { deleteUpload } from "../api/uploadsApi";
import {
  cleanCaption,
  getPrimaryImage,
  getImageUrl,
  prefixCdnUrl,
  splitSeries,
} from "../utils/glazeUtils";
import { imageMorphId, prefersReducedMotion, useImageMorph } from "../lib/imageMorph";
import { ownsEveryLayer, sortMakeableFirst } from "../lib/comboLayers";
import { NotFoundPage } from "../components/NotFoundPage";
import { AddToContainerModal } from "../components/AddToContainerModal";
import { CombinationCard } from "../components/CombinationCard";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { EntryPaginator } from "../components/EntryPaginator";
import { ImageLightbox } from "../components/ImageLightbox";
import { PageLayout } from "../components/PageLayout";
import { COMBINATION_COLUMNS, useGridColumns } from "../hooks/useGridColumns";
import type { GlazeImage } from "../types/models";
import {
  continueSurpriseJourney,
  readSurpriseJourney,
} from "../utils/surpriseJourney";

export function GlazeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user, isAdmin } = useAuth();
  const { data: glaze, isLoading, error } = useGlaze(id || "");
  // Shared-element morph target: the hero photo morphs out of the glaze card
  // thumbnail that was clicked. `ready` gates the effect until the hero renders
  // (after the query resolves) so it measures its true landing rect.
  const heroMorphRef = useImageMorph(
    imageMorphId("glaze", id ?? ""),
    !isLoading && !!glaze,
    true, // detail hero: offer its rect as the reverse-morph source on back
  );
  const [selectedImage, setSelectedImage] = useState<GlazeImage | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const myGlazes = useMyGlazes();
  const toggleOwned = useToggleGlazeOwned();
  const toggleFavorite = useToggleGlazeFavorite();

  const isOwned = id ? (myGlazes.glazes[id]?.owned ?? false) : false;
  const isFavorite = id ? (myGlazes.glazes[id]?.favorite ?? false) : false;
  const [isAddToCollectionOpen, setIsAddToCollectionOpen] = useState(false);
  const [isAddToPieceOpen, setIsAddToPieceOpen] = useState(false);
  const [deletingResultId, setDeletingResultId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // Paginated entry viewer (mirrors CombinationDetailPage).
  const [currentResultIndex, setCurrentResultIndex] = useState(0);
  const [currentResultPhotoIndex, setCurrentResultPhotoIndex] = useState(0);
  const { data: allCombinations = [] } = useCombinations();
  const { data: singleGlazeResults = [] } = useUserGlazeResults(id);
  // "In combinations" previews two rows (three on phones) of the grid.
  const previewColumns = useGridColumns(COMBINATION_COLUMNS);
  const isCompact = useIsCompact();
  const previewCount = previewColumns * (isCompact ? 3 : 2);

  // Only consider results that have at least one photo so the pagination
  // index can't land on something with nothing to show.
  const resultsWithPhotos = useMemo(
    () => singleGlazeResults.filter((r) => r.imageUrls.length > 0),
    [singleGlazeResults],
  );
  const currentResult = resultsWithPhotos[currentResultIndex];

  // Scroll anchor for post-upload navigation with `?entry=`.
  const communityResultsRef = useRef<HTMLDivElement>(null);

  // Sync paginator to the URL `?entry=` so post-upload navigation lands on
  // the just-shared result (and scrolls it into view).
  const urlEntryId = searchParams.get("entry");
  useEffect(() => {
    if (!resultsWithPhotos.length) {
      setCurrentResultIndex(0);
      setCurrentResultPhotoIndex(0);
      return;
    }
    if (urlEntryId) {
      const index = resultsWithPhotos.findIndex((r) => r.id === urlEntryId);
      if (index !== -1) {
        setCurrentResultIndex(index);
        setCurrentResultPhotoIndex(0);
        communityResultsRef.current?.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start",
        });
        return;
      }
    }
    setCurrentResultIndex(0);
    setCurrentResultPhotoIndex(0);
  }, [id, urlEntryId, resultsWithPhotos]);
  useEffect(() => {
    setCurrentResultPhotoIndex(0);
  }, [currentResultIndex]);
  useEffect(() => {
    setSelectedImage(null);
  }, [id]);

  const backTarget = readBackTarget(location.state);
  // Back returns to the list this page was opened from (a POP, so the list
  // restores its scroll and the hero morphs back into its card); a deep link
  // goes to the Glazes catalog instead.
  const handleBack = () => {
    if (backTarget.fromList && location.key !== "default") navigate(-1);
    else navigate(backTarget.href);
  };
  const back = { label: backTarget.label, href: backTarget.href, onSelect: handleBack };

  const surpriseJourney = readSurpriseJourney(location.state, "glaze");
  const canShuffleAgain = (surpriseJourney?.poolIds.length ?? 0) > 1;
  const handleShuffleAgain = () => {
    if (!surpriseJourney || !id) return;
    const next = continueSurpriseJourney(surpriseJourney, id);
    if (!next) return;
    navigate(`/glaze/${next.id}`, {
      replace: true,
      state: { surprise: next.journey, fromList: backTarget.fromList },
    });
  };

  // Owner check for inline edit/delete on Community Results cards.
  const canManageResult = (resultUserId: string) =>
    !!user && (isAdmin || user.uid === resultUserId);

  const handleDeleteResult = async (resultId: string) => {
    setIsDeleting(true);
    try {
      await deleteUpload(resultId);
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["userGlazeResults"] }),
        queryClient.refetchQueries({ queryKey: ["uploads"] }),
        queryClient.refetchQueries({ queryKey: ["combinations"] }),
      ]);
    } catch (err) {
      console.error("Failed to delete result:", err);
      toast({
        tone: "danger",
        message: "Result not deleted",
        action: { label: "Try again", onAction: () => void handleDeleteResult(resultId) },
      });
    } finally {
      setIsDeleting(false);
      setDeletingResultId(null);
    }
  };

  // Every combination with this glaze, the ones you can make first: the same
  // list, in the same order, as its See all page.
  const isOwnedGlaze = (glazeId: string) => myGlazes.glazes[glazeId]?.owned ?? false;
  const glazeCombinations = sortMakeableFirst(
    allCombinations.filter((c) => c.layers.some((layer) => layer.glazeId === id)),
    isOwnedGlaze,
  );
  const makeableCount = glazeCombinations.filter((c) => ownsEveryLayer(c, isOwnedGlaze)).length;

  // Fullscreen keyboard handling lives inside <ImageLightbox>.

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (pageGate.holding || isLoading) {
    return (
      <PageLayout>
        <PageHeader back={back} title="Glaze" />
        <CardsSkeleton count={2} label="Loading glaze" />
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout>
        <PageHeader back={back} title="Glaze" />
        <ErrorState
          title="Glaze not loaded"
          description="Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Try again
            </Button>
          }
        />
      </PageLayout>
    );
  }

  if (!glaze) {
    return <NotFoundPage title="Glaze not found" back={{ label: backTarget.label, href: backTarget.href }} />;
  }

  const primaryImage = getPrimaryImage(glaze);
  const displayImage = selectedImage
    ? getImageUrl(selectedImage)
    : primaryImage;
  const shownImage =
    selectedImage ||
    glaze.images.find((i) => i.isPrimary) ||
    glaze.images[0];
  const shownImageLabel = shownImage ? describeImage(shownImage, "long", glaze.displayName) : null;
  const shownIndex = shownImage ? glaze.images.indexOf(shownImage) : -1;
  const photoCount = glaze.images.length;
  const shownCounter =
    photoCount > 1 && shownIndex >= 0 ? `${shownIndex + 1} of ${photoCount}` : null;
  const shownCaption = [shownImageLabel, shownCounter].filter(Boolean).join(" · ");
  const heroAlt = shownImageLabel
    ? `${glaze.displayName}, ${shownImageLabel}`
    : glaze.displayName;
  const flipPhoto = (step: 1 | -1) => {
    if (photoCount < 2) return;
    const from = shownIndex >= 0 ? shownIndex : 0;
    setSelectedImage(glaze.images[(from + step + photoCount) % photoCount]);
  };
  const series = splitSeries(glaze.series);

  // One labelled action (Favorite, a pressed toggle); every other command
  // goes in the titled ⋯ menu. Collections, pieces and favorites are
  // per-user; inventory is shared studio state, so admin only.
  const menuItems: MenuEntry[] = [];
  if (user) {
    menuItems.push(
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
  if (isAdmin) {
    menuItems.push(
      { id: "sep-inventory", separator: true },
      {
        id: "inventory",
        label: isOwned ? "Remove from inventory" : "Add to inventory",
        icon: <OwnedIcon aria-hidden="true" />,
        onSelect: () => toggleOwned(glaze.id),
      },
    );
  }
  const shuffleIsPrimary = !user && canShuffleAgain;
  if (canShuffleAgain && !shuffleIsPrimary) {
    menuItems.push({
      id: "shuffle",
      label: "Shuffle again",
      description: "Another random owned glaze",
      icon: <ShuffleIcon aria-hidden="true" />,
      onSelect: handleShuffleAgain,
    });
  }

  return (
    <PageLayout className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        back={back}
        eyebrow={`${glaze.brand} · ${series.name}`}
        title={glaze.displayName}
        actions={
          user ? (
            <Button
              variant="secondary"
              aria-pressed={isFavorite}
              onClick={() => toggleFavorite(glaze.id)}
            >
              <FavoriteIcon />
              Favorite
            </Button>
          ) : shuffleIsPrimary ? (
            <Button
              variant="secondary"
              onClick={handleShuffleAgain}
              title="Show another random owned glaze"
            >
              <ShuffleIcon aria-hidden="true" />
              Shuffle again
            </Button>
          ) : undefined
        }
        menu={
          menuItems.length
            ? {
                label: "More glaze actions",
                title: glaze.displayName,
                description: isOwned ? "Glaze · In inventory" : `Glaze · ${series.name}`,
                items: menuItems,
              }
            : undefined
        }
      />

      <div className="glaze-detail">
        {/* Gallery: the photo is the hero. */}
        <div className="glaze-detail__gallery">
          <div
            ref={heroMorphRef}
            className="glaze-hero"
            onClick={() => displayImage && setIsFullscreen(true)}
          >
            {displayImage ? (
              <img src={displayImage} alt={heroAlt} />
            ) : (
              <span className="glaze-hero__placeholder" aria-hidden="true">
                {glaze.code.split("-")[0]}
              </span>
            )}
            {displayImage && (
              <IconButton
                className="glaze-hero__expand"
                label="View full size"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsFullscreen(true);
                }}
              >
                <ExpandIcon />
              </IconButton>
            )}
          </div>

          {glaze.images.length > 1 && (
            <ul className="glaze-thumbs" aria-label="Photos">
              {glaze.images.map((image) => {
                const isSelected =
                  selectedImage?.id === image.id ||
                  (!selectedImage && image.isPrimary);
                const label = describeImage(image, "short", glaze.displayName) || glaze.displayName;
                return (
                  <li key={image.id}>
                    <button
                      type="button"
                      className="gl-thumb glaze-thumb"
                      aria-pressed={isSelected}
                      aria-label={label}
                      title={label}
                      onClick={() => setSelectedImage(image)}
                    >
                      <img src={getImageUrl(image)} alt="" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* One photo needs no caption; several get the shown photo's
              label and where it sits in the strip. */}
          {photoCount > 1 && (
            <p className="glaze-detail__caption ds-figures">{shownCaption}</p>
          )}
        </div>

        <div className="glaze-detail__info">
          {/* One readout: description, then the facts, then the tags. */}
          <Panel title="About">
            {glaze.description && (
              <p className="glaze-detail__description">{glaze.description}</p>
            )}
            <div className={glaze.description ? "gl-about__section" : undefined}>
              <Facts
                columns={2}
                items={[
                  { label: "Brand", value: glaze.brand },
                  { label: "Series", value: series.name },
                  { label: "Code", value: glaze.code },
                  { label: "Cone", value: glaze.cone.join(", ") },
                ]}
              />
            </div>
            {glaze.tags && glaze.tags.length > 0 && (
              <div className="gl-about__section">
                <h3 className="gl-about__heading" id="glaze-tags-heading">
                  Tags
                </h3>
                <ul className="glaze-tags" aria-labelledby="glaze-tags-heading">
                  {glaze.tags.map((tag) => (
                    <li key={tag}>
                      <Tag>{tag}</Tag>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <div className="glaze-detail__links">
            {glazeCombinations.length > 0 && (
              <Link
                to={`/glaze/${glaze.id}/combinations`}
                className="ds-button ds-button--primary ds-button--lg ds-button--block"
              >
                Explore {glazeCombinations.length} combination{glazeCombinations.length === 1 ? "" : "s"}
                <span aria-hidden="true">→</span>
              </Link>
            )}
            {glaze.productUrl && (
              <a
                href={glaze.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ds-button ds-button--secondary ds-button--lg ds-button--block"
              >
                View on {glaze.brand} website
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Community Results: uploads of just this glaze on its own, one at a
          time (mirrors CombinationDetailPage) so multi-photo entries get room. */}
      {resultsWithPhotos.length > 0 && currentResult && (
        <div className="glaze-results-anchor" ref={communityResultsRef}>
          <Panel
            title="Community results"
            description="Photos people uploaded of just this glaze."
            actions={
              canManageResult(currentResult.userId) ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(`/upload?edit=${currentResult.id}`)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="danger-quiet"
                    onClick={() => setDeletingResultId(currentResult.id)}
                  >
                    Delete
                  </Button>
                </>
              ) : undefined
            }
          >
            <EntryPaginator
              currentIndex={currentResultIndex}
              total={resultsWithPhotos.length}
              label="Result"
              onPrev={() =>
                setCurrentResultIndex((i) =>
                  i === 0 ? resultsWithPhotos.length - 1 : i - 1,
                )
              }
              onNext={() =>
                setCurrentResultIndex((i) =>
                  i === resultsWithPhotos.length - 1 ? 0 : i + 1,
                )
              }
            />

            <div className="glaze-result">
              <div className="glaze-result__media">
                <div className="glaze-result__photo">
                  <img
                    src={prefixCdnUrl(currentResult.imageUrls[currentResultPhotoIndex])}
                    alt={glaze.displayName}
                  />
                </div>
                {currentResult.imageUrls.length > 1 && (
                  <>
                    <ul className="glaze-thumbs glaze-thumbs--strip" aria-label="Result photos">
                      {currentResult.imageUrls.map((url, idx) => (
                        <li key={idx}>
                          <button
                            type="button"
                            className="gl-thumb glaze-thumb"
                            aria-pressed={idx === currentResultPhotoIndex}
                            aria-label={`Photo ${idx + 1}`}
                            onClick={() => setCurrentResultPhotoIndex(idx)}
                          >
                            <img src={prefixCdnUrl(url)} alt="" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="glaze-detail__caption">
                      Photo {currentResultPhotoIndex + 1} of {currentResult.imageUrls.length}
                    </p>
                  </>
                )}
              </div>

              <div className="glaze-result__info">
                <Facts
                  columns={2}
                  items={[
                    { label: "Cone", value: currentResult.cone ?? "Not specified" },
                    { label: "Coats", value: currentResult.coats },
                    { label: "Clay body", value: currentResult.clayBody ?? "Not specified" },
                    {
                      label: "Submitted by",
                      value: (
                        <Link to={`/user/${currentResult.userId}`} className="ds-link">
                          {currentResult.userId === user?.uid
                            ? "You"
                            : `User ${currentResult.userId.slice(0, 8)}`}
                        </Link>
                      ),
                    },
                  ]}
                />
                {currentResult.notes && (
                  <p className="glaze-result__notes">
                    <strong>Notes</strong>
                    {currentResult.notes}
                  </p>
                )}
                {currentResult.tags && currentResult.tags.length > 0 && (
                  <ul className="glaze-tags" aria-label="Result tags">
                    {currentResult.tags.map((tag) => (
                      <li key={tag}>
                        <Tag>{tag}</Tag>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* In combinations: every combination with this glaze, the ones you can
          make first; the See all page lists the same ones in the same order. */}
      {glazeCombinations.length > 0 && (
        <section className="glaze-section" aria-labelledby="glaze-in-combos">
          <div className="glaze-series">
            <h2 className="glaze-series__title" id="glaze-in-combos">
              In combinations
            </h2>
            <span className="glaze-series__count">
              {makeableCount > 0 && `${makeableCount} you can make · `}
              {glazeCombinations.length} tested
            </span>
          </div>
          <ul className="gl-card-grid glaze-combo-cards">
            {glazeCombinations.slice(0, previewCount).map((combo) => (
              <li key={combo.id}>
                <CombinationCard combination={combo} />
              </li>
            ))}
          </ul>
          {glazeCombinations.length > previewCount && (
            <div className="gl-see-all-row">
              <Link
                to={`/glaze/${glaze.id}/combinations`}
                className="ds-button ds-button--secondary ds-button--md"
              >
                See all {glazeCombinations.length}
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          )}
        </section>
      )}

      <ImageLightbox
        src={isFullscreen ? displayImage : null}
        alt={heroAlt}
        isOpen={isFullscreen && !!displayImage}
        onClose={() => setIsFullscreen(false)}
        onPrev={photoCount > 1 ? () => flipPhoto(-1) : undefined}
        onNext={photoCount > 1 ? () => flipPhoto(1) : undefined}
        footer={shownCaption || glaze.displayName}
      />

      <ConfirmDialog
        open={deletingResultId !== null}
        busy={isDeleting}
        busyLabel="Deleting…"
        tone="danger"
        title="Delete this result?"
        description="Its photos and notes are removed from this glaze for everyone."
        confirmLabel="Delete result"
        onCancel={() => setDeletingResultId(null)}
        onConfirm={() => {
          if (deletingResultId) void handleDeleteResult(deletingResultId);
        }}
      />

      <AddToContainerModal
        kind="collection"
        isOpen={isAddToCollectionOpen}
        onClose={() => setIsAddToCollectionOpen(false)}
        itemType="glaze"
        itemId={glaze.id}
        itemName={glaze.displayName}
      />
      <AddToContainerModal
        kind="piece"
        isOpen={isAddToPieceOpen}
        onClose={() => setIsAddToPieceOpen(false)}
        itemType="glaze"
        itemId={glaze.id}
        itemName={glaze.displayName}
      />
    </PageLayout>
  );
}

const LIST_LABELS: Record<string, string> = {
  "/glazes": "Glazes",
  "/glazes/shop": "Shop",
};

/** Where Back goes: the list this page was opened from, else the catalog. */
function readBackTarget(state: unknown): {
  fromList: string | null;
  href: string;
  label: string;
} {
  const fromList =
    state && typeof state === "object" && "fromList" in state
      ? (state as { fromList?: unknown }).fromList
      : null;
  if (typeof fromList === "string" && fromList in LIST_LABELS) {
    return { fromList, href: fromList, label: LIST_LABELS[fromList] };
  }
  return { fromList: null, href: "/glazes", label: "Glazes" };
}

/**
 * A photo's firing details from its metadata, or its alt text. An alt that
 * only repeats the glaze's name says nothing more, so it's dropped.
 */
function describeImage(image: GlazeImage, form: "short" | "long", glazeName: string): string | null {
  const parts = [
    image.cone && `Cone ${image.cone}`,
    image.atmosphere &&
      (form === "short"
        ? image.atmosphere === "reduction" ? "red." : "ox."
        : image.atmosphere === "reduction" ? "Reduction" : "Oxidation"),
    image.clayBody && image.clayBody.replace("-", " "),
    form === "long" && image.coats && `${image.coats} coats`,
    image.comboType && image.comboGlaze && `${image.comboType} ${image.comboGlaze}`,
  ].filter(Boolean);
  // Long labels only use structured data when it has cone, clay or combo info.
  const structured =
    form === "short" || image.cone || image.clayBody || image.comboType;
  if (structured && parts.length > 0) return parts.join(" · ");
  const caption = cleanCaption(image.alt);
  return caption && caption.toLowerCase() !== glazeName.toLowerCase() ? caption : null;
}
