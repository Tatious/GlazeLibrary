/**
 * Collections Page
 * Every saved collection of glazes and combinations, as cards.
 */

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  Notice,
  PageHeader,
  TextField,
  LoadingRegion,
} from "@tatious/ui";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { LoadError } from "../components/LoadError";
import { useGlazes, useCombinations, useMyGlazes } from "../hooks/useGlazeData";
import { favoritesCollection } from "../lib/favoritesCollection";
import { describeFailure } from "../lib/failure";
import { useCollections, useCreateCollection } from "../hooks/useCollections";
import { getPrimaryImage, getCombinationImage } from "../utils/glazeUtils";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { PageLayout } from "../components/PageLayout";
import { AddIcon, ImageIcon } from "@tatious/icons";
import type { Collection } from "../types/models";

export function CollectionsPage() {
  // Collections are per-user: redirect signed-out visitors to /login
  // instead of showing them an empty page. Mirrors PiecesPage.
  useRequireAuth();
  const navigate = useNavigate();
  const { data: glazes = [] } = useGlazes();
  const { data: combinations = [] } = useCombinations();
  // React Query caches the list, so navigating back renders instantly from
  // cache instead of re-fetching + flashing a spinner every visit.
  const { data, isLoading, isError, refetch, isRefetching } = useCollections();
  const collections = data ?? [];
  const favorites = favoritesCollection(useMyGlazes());
  const createCollection = useCreateCollection();
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const closeNew = () => {
    setShowNewModal(false);
    setNewName("");
    setCreateError(null);
  };

  const handleCreate = async () => {
    if (!newName.trim() || createCollection.isPending) return;
    setCreateError(null);
    try {
      const created = await createCollection.mutateAsync({
        name: newName.trim(),
      });
      closeNew();
      navigate(`/collections/${created.id}`);
    } catch (err) {
      setCreateError(describeFailure(err));
    }
  };

  // Up to three preview photos for a collection's card.
  const getCollectionImages = (collection: Collection) => {
    const images: string[] = [];
    for (const like of collection.likes) {
      if (images.length >= 3) break;
      if (like.type === "glaze") {
        const glaze = glazes.find((g) => g.id === like.id);
        const img = glaze ? getPrimaryImage(glaze) : null;
        if (img) images.push(img);
      } else {
        const combo = combinations.find((c) => c.id === like.id);
        const img = combo ? getCombinationImage(combo) : null;
        if (img) images.push(img);
      }
    }
    return images;
  };

  const newButton = (
    <Button onClick={() => setShowNewModal(true)}>
      <AddIcon />
      New collection
    </Button>
  );

  return (
    <PageLayout maxWidth="wide">
      <PageHeader
        title="Collections"
        description={
          collections.length > 0
            ? `${collections.length} collection${collections.length === 1 ? "" : "s"}`
            : undefined
        }
        actions={newButton}
      />

      <LoadingRegion loading={isLoading} skeleton={<CardsSkeleton count={6} label="Loading collections" />}>
        {isError && !data ? (
        <LoadError
          title="Collections not loaded"
          onRetry={() => void refetch()}
          retrying={isRefetching}
        />
      ) : (
        <ul className="ds-cards collections-cards" aria-label="Collections">
          {/* Favorites first: every heart lands here, from day one. */}
          {[favorites, ...collections].map((collection) => {
            const images = getCollectionImages(collection);
            const glazeCount = collection.likes.filter((l) => l.type === "glaze").length;
            const comboCount = collection.likes.filter((l) => l.type === "combination").length;
            const summary =
              collection.likes.length === 0
                ? collection.id === favorites.id
                  ? "Tap ♡ on a glaze or combination"
                  : "Empty"
                : [
                    glazeCount > 0 && `${glazeCount} glaze${glazeCount !== 1 ? "s" : ""}`,
                    comboCount > 0 && `${comboCount} combo${comboCount !== 1 ? "s" : ""}`,
                  ]
                    .filter(Boolean)
                    .join(" · ");

            return (
              <li key={collection.id}>
                <Link to={`/collections/${collection.id}`} className="ds-card collections-card">
                  <span className="ds-card__media ds-card__media--bleed collections-card__media" aria-hidden="true">
                    {images.length > 0 ? (
                      [0, 1, 2].map((i) => (
                        <span key={i} className="collections-card__tile">
                          {images[i] ? (
                            <img src={images[i]} alt="" loading="lazy" decoding="async" />
                          ) : null}
                        </span>
                      ))
                    ) : (
                      <span className="collections-card__placeholder">
                        <ImageIcon size={32} />
                      </span>
                    )}
                  </span>
                  <h2 className="ds-card__title">{collection.name}</h2>
                  <span className="ds-card__meta">{summary}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      </LoadingRegion>

      <DialogSurface
        open={showNewModal}
        onClose={closeNew}
        tier="form"
        ariaLabelledBy="new-collection-title"
        busy={createCollection.isPending}
      >
        <DialogHeader
          title="New collection"
          titleId="new-collection-title"
          description="Name it now; add glazes and combos next."
          onClose={closeNew}
        />
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <DialogBody>
            {createError && <Notice tone="danger" title="Collection not created">{createError}</Notice>}
            <TextField
              label="Collection name"
              placeholder="e.g. Blue mugs, Spring firing"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!createCollection.isPending) closeNew();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!newName.trim()} loading={createCollection.isPending} loadingLabel="Creating…">
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogSurface>
    </PageLayout>
  );
}
