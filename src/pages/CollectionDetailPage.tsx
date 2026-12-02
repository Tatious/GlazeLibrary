/**
 * Collection Detail Page
 * A saved collection with its glazes and combinations, ways to add more
 * (glaze grid, combo grid, Discover), ways to send them to a piece, and
 * edit / delete. /collections/favorites is the hearted glazes and
 * combinations, shown the same way (no edit or delete; un-hearting removes).
 */

import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ActionRow,
  Button,
  ConfirmDialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  EmptyState,
  IconButton,
  PageHeader,
  Panel,
  TextAreaField,
  TextField,
  useToast,
  type MenuEntry,
  useLoadingGate,
  formatDate,
} from "@tatious/ui";
import { AddToPieceIcon, CombinationsIcon, DeleteIcon, EditIcon, GlazeSwatchIcon, PiecesIcon, RemoveIcon, ResetIcon } from "@tatious/icons";
import {
  useGlazes,
  useCombinations,
  useMyGlazes,
  useToggleCombinationFavorite,
  useToggleGlazeFavorite,
} from "../hooks/useGlazeData";
import { useDeleteCollection, useUpdateCollection } from "../hooks/useCollections";
import { getCollection } from "../api/collectionsApi";
import { getPrimaryImage } from "../utils/glazeUtils";
import { comboName } from "../lib/comboLayers";
import { useAuth } from "../hooks/useAuth";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { CombinationCard } from "../components/CombinationCard";
import { PageLayout } from "../components/PageLayout";
import type { Collection, Glaze, GlazeCombination } from "../types/models";
import { PageSkeleton } from "../components/PageSkeleton";
import { NotFoundPage } from "../components/NotFoundPage";
import { CollectionToPieceDialog, type CollectionToPieceMode } from "../components/CollectionToPieceDialog";
import { FAVORITES_ID, favoritesCollection } from "../lib/favoritesCollection";

export function CollectionDetailPage() {
  // Collections are per-user: redirect signed-out visitors to /login.
  useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data: glazes = [] } = useGlazes();
  const { data: combinations = [] } = useCombinations();
  const updateCollection = useUpdateCollection();
  const deleteCollection = useDeleteCollection();
  const myGlazes = useMyGlazes();
  const toggleGlazeFavorite = useToggleGlazeFavorite();
  const toggleCombinationFavorite = useToggleCombinationFavorite();
  const isFavorites = id === FAVORITES_ID;

  const [storedCollection, setCollection] = useState<Collection | null>(null);
  const [isLoading, setIsLoading] = useState(!isFavorites);
  const [toPiece, setToPiece] = useState<CollectionToPieceMode | null>(null);
  const collection = isFavorites ? favoritesCollection(myGlazes) : storedCollection;
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const loadCollection = useCallback(async () => {
    if (!id || id === FAVORITES_ID) return;
    setIsLoading(true);
    const c = await getCollection(id, user?.uid);
    setCollection(c);
    setIsLoading(false);
  }, [id, user?.uid]);

  useEffect(() => {
    loadCollection();
  }, [loadCollection]);

  // Collections attached to a piece are owned by the piece's UI: bounce the
  // user to the piece so they don't accidentally edit (or delete!) the inspo
  // board via the standalone collection screen.
  useEffect(() => {
    if (collection?.attachedToPieceId) {
      navigate(`/pieces/${collection.attachedToPieceId}`, { replace: true });
    }
  }, [collection?.attachedToPieceId, navigate]);

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (pageGate.holding || isLoading) {
    return (
      <PageSkeleton
        maxWidth="wide"
        back={{ label: "Collections", href: "/collections", onSelect: () => navigate("/collections") }}
        label="Loading collection"
        variant="cards"
      />
    );
  }

  if (!collection) {
    return <NotFoundPage title="Collection not found" back={{ label: "Collections", href: "/collections" }} />;
  }

  const likedGlazes = collection.likes
    .filter((l) => l.type === "glaze")
    .map((l) => glazes.find((g) => g.id === l.id))
    .filter(Boolean) as Glaze[];

  const likedCombinations = collection.likes
    .filter((l) => l.type === "combination")
    .map((l) => combinations.find((c) => c.id === l.id))
    .filter(Boolean) as GlazeCombination[];

  const rejectedCount = collection.swipeProgress?.rejected?.length ?? 0;

  const openEdit = () => {
    setEditName(collection.name);
    setEditNotes(collection.notes || "");
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!editName.trim() || updateCollection.isPending) return;
    try {
      await updateCollection.mutateAsync({
        id: collection.id,
        updates: {
          name: editName.trim(),
          notes: editNotes.trim() || undefined,
        },
      });
      await loadCollection();
      setIsEditing(false);
    } catch (err) {
      console.error("Failed to save collection:", err);
      toast({ message: "Collection not saved", tone: "danger", action: { label: "Try again", onAction: () => void handleSave() } });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteCollection.mutateAsync(collection.id);
      setShowDeleteConfirm(false);
      toast({ message: "Collection deleted" });
      navigate("/collections");
    } catch (err) {
      console.error("Failed to delete collection:", err);
      toast({ message: "Collection not deleted", tone: "danger", action: { label: "Try again", onAction: () => void handleDelete() } });
    }
  };

  const handleRemoveItem = async (type: "glaze" | "combination", itemId: string) => {
    if (isFavorites) {
      // Leaving Favorites is un-hearting; Undo hearts it again.
      const toggle = () =>
        type === "glaze" ? toggleGlazeFavorite(itemId) : toggleCombinationFavorite(itemId);
      await toggle();
      toast({ message: "Removed from Favorites", action: { label: "Undo", onAction: () => void toggle() } });
      return;
    }
    const previous = collection.likes;
    const newLikes = previous.filter((l) => !(l.type === type && l.id === itemId));
    try {
      await updateCollection.mutateAsync({ id: collection.id, updates: { likes: newLikes } });
      await loadCollection();
      toast({
        message: "Removed from the collection",
        action: {
          label: "Undo",
          onAction: () => {
            updateCollection
              .mutateAsync({ id: collection.id, updates: { likes: previous } })
              .then(loadCollection)
              .catch((err) => {
                console.error("Failed to restore item:", err);
                toast({ message: "Item not restored. Check your connection.", tone: "danger" });
              });
          },
        },
      });
    } catch (err) {
      console.error("Failed to remove item:", err);
      toast({ message: "Item not removed", tone: "danger", action: { label: "Try again", onAction: () => void handleRemoveItem(type, itemId) } });
    }
  };

  // Reset the swipe deck's rejected pile so previously-passed items come
  // back into Discover. Liked items are left untouched.
  const handleResetRejected = async () => {
    if (!collection.swipeProgress?.rejected?.length) return;
    try {
      await updateCollection.mutateAsync({
        id: collection.id,
        updates: {
          swipeProgress: {
            ...collection.swipeProgress,
            rejected: [],
          },
        },
      });
      await loadCollection();
      toast({ message: "Passed items will show in Discover again" });
    } catch (err) {
      console.error("Failed to reset hidden items:", err);
      toast({ message: "Hidden items not reset", tone: "danger", action: { label: "Try again", onAction: () => void handleResetRejected() } });
    }
  };

  const itemCount = collection.likes.length;
  const picks = `${itemCount} pick${itemCount === 1 ? "" : "s"}`;
  // A collection is a shortlist for pieces: send it to one, or start one.
  const menuItems: MenuEntry[] = [
    ...(itemCount > 0 && user
      ? [
          {
            id: "to-piece",
            label: "Add to a piece…",
            description: `Copy its ${picks} to a piece`,
            icon: <AddToPieceIcon aria-hidden="true" />,
            onSelect: () => setToPiece("existing"),
          },
          {
            id: "new-piece",
            label: "New piece from these…",
            description: `Its ${picks} become the inspo`,
            icon: <PiecesIcon aria-hidden="true" />,
            onSelect: () => setToPiece("new"),
          },
        ]
      : []),
    ...(isFavorites
      ? []
      : [
          ...(itemCount > 0 && user ? [{ id: "sep-delete", separator: true as const }] : []),
          {
            id: "delete",
            label: "Delete collection…",
            icon: <DeleteIcon aria-hidden="true" />,
            tone: "danger" as const,
            onSelect: () => setShowDeleteConfirm(true),
          },
        ]),
  ];

  return (
    <PageLayout maxWidth="wide" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        back={{ label: "Collections", href: "/collections", onSelect: () => navigate("/collections") }}
        title={collection.name}
        description={
          isFavorites
            ? `${itemCount} item${itemCount === 1 ? "" : "s"}`
            : `Created ${formatDate(collection.createdAt)} · ${itemCount} item${itemCount === 1 ? "" : "s"}`
        }
        actions={
          isFavorites ? undefined : (
            <Button variant="secondary" onClick={openEdit} aria-label="Edit collection">
              <EditIcon />
              Edit
            </Button>
          )
        }
        menu={
          menuItems.length
            ? {
                label: "More collection actions",
                title: collection.name,
                description: `Collection · ${itemCount} item${itemCount === 1 ? "" : "s"}`,
                items: menuItems,
              }
            : undefined
        }
      />
      {user && (
        <CollectionToPieceDialog
          mode={toPiece}
          collection={collection}
          userId={user.uid}
          onClose={() => setToPiece(null)}
        />
      )}

      {collection.notes && <p className="pieces-prewrap collections-notes">{collection.notes}</p>}

      {/* Three parallel ways to add picks, all converging on the same
          `likes` array: select mode on the glaze grid or the combo grid
          (`?addTo=collection:{id}`), or the Discover swipe deck. Favorites
          fill from the hearts instead. */}
      {!isFavorites && (
      <Panel
        title="Add picks"
        shape="feature"
        description="Pick from the glaze or combo grid, or swipe through Discover."
      >
        <ActionRow role="group" aria-label="Add picks">
          <Link
            to={`/glazes?addTo=collection:${collection.id}`}
            className="ds-button ds-button--secondary ds-button--sm"
          >
            <GlazeSwatchIcon />
            Glazes
          </Link>
          <Link
            to={`/combinations?addTo=collection:${collection.id}`}
            className="ds-button ds-button--secondary ds-button--sm"
          >
            <CombinationsIcon />
            Combos
          </Link>
          <Button size="sm" variant="secondary" onClick={() => navigate(`/discover/use?edit=${collection.id}`)}>
            Discover
          </Button>
          {rejectedCount > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleResetRejected()}
              title="Show items you previously swiped left on"
            >
              <ResetIcon aria-hidden="true" />
              Reset {rejectedCount} hidden
            </Button>
          )}
        </ActionRow>
      </Panel>
      )}

      {likedGlazes.length > 0 && (
        <section className="pieces-group" aria-labelledby="collection-glazes-heading">
          <div className="pieces-group__header">
            <GlazeSwatchIcon size={20} />
            <h2 id="collection-glazes-heading">Glazes</h2>
            <span className="pieces-group__count">{likedGlazes.length}</span>
          </div>
          <ul className="ds-cards collections-items">
            {likedGlazes.map((glaze) => {
              const image = getPrimaryImage(glaze);
              return (
                <li key={glaze.id} className="collections-item">
                  <Link
                    to={`/glaze/${glaze.id}`}
                    state={{ fromCollection: collection.id }}
                    className="ds-card collections-glaze"
                  >
                    <span className="ds-card__media ds-card__media--bleed collections-glaze__media">
                      {image ? (
                        <img src={image} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <GlazeSwatchIcon size={32} />
                      )}
                    </span>
                    <span className="ds-card__title collections-glaze__title">{glaze.displayName}</span>
                    <span className="ds-card__meta">{glaze.brand}</span>
                  </Link>
                  <IconButton
                    size="sm"
                    className="collections-item__remove"
                    onClick={() => void handleRemoveItem("glaze", glaze.id)}
                    label={`Remove ${glaze.displayName} from ${isFavorites ? "Favorites" : "collection"}`}
                    title={isFavorites ? "Remove from Favorites" : "Remove from collection"}
                  >
                    <RemoveIcon />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Combinations use the canonical CombinationCard so they match every
          other combo grid; the remove button sits on top because the card
          itself doesn't know about the collection. */}
      {likedCombinations.length > 0 && (
        <section className="pieces-group" aria-labelledby="collection-combos-heading">
          <div className="pieces-group__header">
            <CombinationsIcon size={20} />
            <h2 id="collection-combos-heading">Combinations</h2>
            <span className="pieces-group__count">{likedCombinations.length}</span>
          </div>
          <ul className="ds-cards collections-items">
            {likedCombinations.map((combo) => (
              <li key={combo.id} className="collections-item">
                <CombinationCard combination={combo} />
                <IconButton
                  size="sm"
                  className="collections-item__remove"
                  onClick={() => void handleRemoveItem("combination", combo.id)}
                  label={`Remove ${comboName(combo)} from ${isFavorites ? "Favorites" : "collection"}`}
                  title={isFavorites ? "Remove from Favorites" : "Remove from collection"}
                >
                  <RemoveIcon />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      {itemCount === 0 && (
        <EmptyState
          title={isFavorites ? "No favorites yet" : "This collection is empty"}
          description={
            isFavorites
              ? "Tap ♡ on a glaze or combination and it shows up here."
              : "Add glazes or combos from the grids, or swipe through Discover."
          }
        />
      )}

      <DialogSurface
        open={isEditing}
        onClose={() => setIsEditing(false)}
        tier="task"
        ariaLabelledBy="collection-edit-title"
        busy={updateCollection.isPending}
      >
        <DialogHeader
          title="Edit collection"
          titleId="collection-edit-title"
          description="Rename it or add notes."
          onClose={() => setIsEditing(false)}
        />
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <DialogBody>
            <TextField
              label="Collection name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
              autoFocus
            />
            <TextAreaField
              label="Notes"
              placeholder="Add notes about this collection…"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              rows={4}
            />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="dismiss" disabled={updateCollection.isPending} onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!editName.trim()} loading={updateCollection.isPending} loadingLabel="Saving…">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogSurface>

      <ConfirmDialog
        open={showDeleteConfirm}
        tone="danger"
        title="Delete this collection?"
        description={`“${collection.name}” and all its saved items are deleted. This can't be undone.`}
        confirmLabel="Delete collection"
        busy={deleteCollection.isPending}
        busyLabel="Deleting…"
        onConfirm={() => void handleDelete()}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </PageLayout>
  );
}
