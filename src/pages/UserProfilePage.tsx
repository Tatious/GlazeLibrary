/**
 * User Profile Page
 * Shows a user's uploaded combinations, saved collections, and pottery pieces
 * Works for viewing your own profile or other users
 */

import { useState, useEffect, useCallback, useMemo, type ReactNode } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Avatar,
  DialogSurface,
  EmptyState,
  PageHeader,
  Panel,
  Status,
  Tag,
  TextField,
  type StatusTone,
  useLoadingGate,
  formatDate,
} from "@tatious/ui";
import { AddIcon, ImageIcon, PiecesIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import {
  useCombinations,
  useGlazes,
  useMyGlazes,
} from "../hooks/useGlazeData";
import { useUserUploads } from "../hooks/useUploads";
import { toUploadCard } from "../api/uploadsApi";
import { listPieces } from "../api/piecesApi";
import {
  getCollections,
  createCollection,
} from "../api/collectionsApi";
import { getProfile } from "../api/profileApi";
import { getPrimaryImage, getCombinationImage, prefixCdnUrl } from "../utils/glazeUtils";
import { STAGE_LABELS } from "../lib/pieceStages";
import { PageLayout } from "../components/PageLayout";
import type {
  Collection,
  PieceStage,
  PotteryPiece,
} from "../types/models";
import type { Profile } from "../types/firestore";
import { PageSkeleton } from "../components/PageSkeleton";

const STAGE_TONE: Record<PieceStage, StatusTone> = {
  greenware: "neutral",
  bisqueware: "info",
  fired: "ok",
};

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const BUTTON_SM = "ds-button ds-button--secondary ds-button--sm";

function MediaCard({
  to,
  state,
  image,
  title,
  meta,
  placeholder,
  children,
}: {
  to: string;
  state?: unknown;
  image?: string | null;
  title: ReactNode;
  meta?: ReactNode;
  placeholder?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li>
      <Link to={to} state={state} className="ds-card account-card">
        <div className="ds-card__media account-card__media">
          {image ? (
            <img src={image} alt="" loading="lazy" />
          ) : (
            <span className="account-card__empty">
              {placeholder ?? <ImageIcon aria-hidden="true" />}
            </span>
          )}
        </div>
        <span className="ds-card__title account-card__title">{title}</span>
        {meta ? <span className="ds-card__meta">{meta}</span> : null}
        {children}
      </Link>
    </li>
  );
}

export function UserProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { data: allCombinations, isLoading } = useCombinations();
  const { data: glazes = [] } = useGlazes();

  const isOwnProfile = user?.uid === userId;

  // Get saved collections (only for own profile)
  const [savedCollections, setSavedCollections] = useState<Collection[]>([]);
  const [showNewCollectionModal, setShowNewCollectionModal] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // Pieces (only for own profile)
  const [pieces, setPieces] = useState<PotteryPiece[]>([]);

  // Fetch other user's profile when viewing their page
  const [otherUserProfile, setOtherUserProfile] = useState<Profile | null>(
    null,
  );

  useEffect(() => {
    async function fetchOtherUserProfile() {
      if (!isOwnProfile && userId) {
        try {
          const profile = await getProfile(userId);
          if (profile) setOtherUserProfile(profile);
        } catch (err) {
          console.error("Failed to fetch profile:", err);
        }
      }
    }
    fetchOtherUserProfile();
  }, [isOwnProfile, userId]);

  const loadCollections = useCallback(async () => {
    if (userId) {
      const collections = await getCollections(userId);
      setSavedCollections(collections);
    }
  }, [userId]);

  const loadPieces = useCallback(async () => {
    if (isOwnProfile && user?.uid) {
      try {
        const data = await listPieces(user.uid);
        setPieces(data);
      } catch (err) {
        console.error("Failed to load pieces:", err);
      }
    }
  }, [isOwnProfile, user?.uid]);

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  useEffect(() => {
    loadPieces();
  }, [loadPieces]);

  const closeNewCollection = () => {
    setShowNewCollectionModal(false);
    setNewCollectionName("");
  };

  const handleCreateCollection = async () => {
    if (!newCollectionName.trim() || isCreating) return;
    setIsCreating(true);
    try {
      const created = await createCollection(
        newCollectionName.trim(),
        [],
        undefined,
        user?.uid,
      );
      setShowNewCollectionModal(false);
      setNewCollectionName("");
      navigate(`/collections/${created.id}`);
    } finally {
      setIsCreating(false);
    }
  };

  // Every upload by this user — includes layered combos AND single-glaze
  // results, which used to be missing here (they're not in `useCombinations`).
  const { data: userUploads = [], isLoading: uploadsLoading } = useUserUploads(userId);
  const uploadCards = userUploads.map((u) => toUploadCard(u, glazes));
  const totalEntries = uploadCards.length;

  // Favorites (own profile only — favorites are private). Resolve the IDs in
  // myGlazes against the loaded glaze + combination catalogs so each card
  // gets a real thumbnail + display name.
  const myGlazes = useMyGlazes();
  const favoritedCombinations = useMemo(() => {
    if (!isOwnProfile) return [];
    const favIds = new Set(myGlazes.favoriteCombinations ?? []);
    if (favIds.size === 0) return [];
    return (allCombinations ?? []).filter((c) => favIds.has(c.id));
  }, [isOwnProfile, myGlazes.favoriteCombinations, allCombinations]);
  const favoritedGlazes = useMemo(() => {
    if (!isOwnProfile) return [];
    return glazes.filter((g) => myGlazes.glazes[g.id]?.favorite);
  }, [isOwnProfile, glazes, myGlazes.glazes]);
  const totalFavorites = favoritedCombinations.length + favoritedGlazes.length;

  // Get display name
  const displayName = isOwnProfile
    ? profile?.display_name || user?.email?.split("@")[0] || "User"
    : otherUserProfile?.display_name ||
      `User ${userId?.slice(0, 8) || "Unknown"}`;
  const displayedProfile = isOwnProfile ? profile : otherUserProfile;

  // Get preview images for a collection
  const getCollectionImages = (collection: Collection) => {
    const images: string[] = [];
    for (const like of collection.likes.slice(0, 4)) {
      if (like.type === "glaze") {
        const glaze = glazes.find((g) => g.id === like.id);
        if (glaze) {
          const img = getPrimaryImage(glaze);
          if (img) images.push(img);
        }
      } else if (allCombinations) {
        const combo = allCombinations.find((c) => c.id === like.id);
        if (combo) {
          const img = getCombinationImage(combo);
          if (img) images.push(img);
        }
      }
    }
    return images;
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading || uploadsLoading);
  if (pageGate.holding || isLoading || uploadsLoading) {
    return (
      <PageSkeleton maxWidth="7xl" label="Loading profile" variant="cards" />
    );
  }

  const activePieces = pieces.filter((p) => !p.isArchived);
  const stats = [
    ...(isOwnProfile ? [plural(activePieces.length, "piece")] : []),
    plural(savedCollections.length, "collection"),
    plural(totalEntries, "result"),
    ...(isOwnProfile ? [plural(totalFavorites, "favorite")] : []),
  ];

  return (
    <PageLayout maxWidth="7xl" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <div className="account-profile-head">
        <Avatar
          name={displayName}
          src={displayedProfile?.photo_data_url ?? undefined}
          size="lg"
          tone={isOwnProfile ? "self" : "quiet"}
        />
        <PageHeader
          eyebrow={isOwnProfile ? "Your profile" : "Profile"}
          title={displayName}
          description={<span className="ds-figures">{stats.join(" · ")}</span>}
          actions={
            isOwnProfile ? (
              <Link to="/settings" className="ds-button ds-button--secondary ds-button--md">
                Account settings
              </Link>
            ) : undefined
          }
        />
      </div>

      {/* Pottery Pieces Section (own profile only) */}
      {isOwnProfile && (
        <Panel
          title="Pieces"
          actions={
            <>
              <Link to="/pieces" className={BUTTON_SM}>
                View all
              </Link>
              <Link
                to="/pieces"
                state={{ openNewPieceModal: true }}
                className={BUTTON_SM}
                aria-label="New piece"
                title="New piece"
              >
                <AddIcon aria-hidden="true" />
                New
              </Link>
            </>
          }
        >
          {activePieces.length === 0 ? (
            <EmptyState
              title="No pieces yet"
              description="Track a pot from greenware to the final firing."
            />
          ) : (
            <ul className="ds-cards account-cards">
              {activePieces.slice(0, 6).map((piece) => {
                const latestPhoto = piece.stageRecords
                  .flatMap((s) => s.photos)
                  .slice(-1)[0];
                return (
                  <MediaCard
                    key={piece.id}
                    to={`/pieces/${piece.id}`}
                    image={latestPhoto}
                    placeholder={<PiecesIcon aria-hidden="true" />}
                    title={piece.name}
                  >
                    <Status tone={STAGE_TONE[piece.currentStage]}>
                      {STAGE_LABELS[piece.currentStage]}
                    </Status>
                  </MediaCard>
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      {/* Saved Collections Section */}
      <Panel
        title="Collections"
        actions={
          isOwnProfile ? (
            <>
              <Link to="/collections" className={BUTTON_SM}>
                View all
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowNewCollectionModal(true)}
                aria-label="New collection"
                title="New collection"
              >
                <AddIcon aria-hidden="true" />
                New
              </Button>
            </>
          ) : undefined
        }
      >
        {savedCollections.length === 0 ? (
          <EmptyState
            title={isOwnProfile ? "No saved collections yet" : "No collections yet"}
          />
        ) : (
          <ul className="ds-cards account-cards account-cards--wide">
            {savedCollections.map((collection) => {
              const images = getCollectionImages(collection);
              return (
                <li key={collection.id}>
                  <Link
                    to={`/collections/${collection.id}`}
                    className="ds-card account-card"
                  >
                    <div className="ds-card__media account-mosaic">
                      {[0, 1, 2, 3].map((i) => (
                        <span key={i} className="account-mosaic__cell">
                          {images[i] && <img src={images[i]} alt="" loading="lazy" />}
                        </span>
                      ))}
                    </div>
                    <span className="ds-card__title account-card__title">
                      {collection.name}
                    </span>
                    <span className="ds-card__meta">
                      {plural(collection.likes.length, "item")} ·{" "}
                      {formatDate(collection.updatedAt)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Results section */}
      <Panel
        title="Results"
        actions={
          isOwnProfile ? (
            <>
              <Link to="/my/uploads" className={BUTTON_SM}>
                View all
              </Link>
              <Link
                to="/upload"
                className={BUTTON_SM}
              >
                <AddIcon aria-hidden="true" />
                Share a result
              </Link>
            </>
          ) : undefined
        }
      >
        {uploadCards.length === 0 ? (
          <EmptyState
            title={
              isOwnProfile
                ? "No results yet"
                : `${displayName} hasn't shared any results yet`
            }
          />
        ) : (
          <ul className="ds-cards account-cards">
            {uploadCards.map((card) => (
              <MediaCard
                key={card.entryId}
                to={card.linkTo}
                image={card.imageUrl ? prefixCdnUrl(card.imageUrl) : null}
                title={card.displayName}
                meta={card.meta}
              >
                {card.isSingleGlaze && <Tag>Single</Tag>}
              </MediaCard>
            ))}
          </ul>
        )}
      </Panel>

      {/* New Collection dialog */}
      <DialogSurface
        open={showNewCollectionModal}
        onClose={closeNewCollection}
        busy={isCreating}
        tier="form"
        ariaLabelledBy="new-collection-title"
      >
        <DialogHeader
          title="New collection"
          titleId="new-collection-title"
          onClose={closeNewCollection}
        />
        <DialogBody>
          <form
            id="new-collection-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreateCollection();
            }}
          >
            <TextField
              id="new-collection-name"
              label="Collection name"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              autoFocus
              required
            />
          </form>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="dismiss" disabled={isCreating} onClick={closeNewCollection}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-collection-form"
            loading={isCreating}
            loadingLabel="Creating…"
            disabled={!newCollectionName.trim()}
          >
            Create
          </Button>
        </DialogFooter>
      </DialogSurface>
    </PageLayout>
  );
}
