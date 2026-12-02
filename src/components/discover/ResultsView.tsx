/**
 * Discover "results" view after the user has finished (or paused) swiping.
 *
 * Renders the page header, the save-to-collection panel (either "new" or
 * "add to existing"), pick counts, and card grids of picked glazes /
 * combinations. Pure presentation — DiscoverPage owns the like list, the
 * mode toggle state, and the save handler.
 */

import { useNavigate } from "react-router-dom";
import type {
  Collection,
  CollectionItem,
  Glaze,
  GlazeCombination,
} from "../../types/models";
import {
  getCombinationImage,
  getPrimaryImage,
} from "../../utils/glazeUtils";
import {
  Button,
  EmptyState,
  Facts,
  FieldRow,
  PageHeader,
  Panel,
  SegmentedControl,
  SelectField,
  TextField,
} from "@tatious/ui";
import { PageLayout } from "../PageLayout";
import { comboName, comboOverLine, topLayer } from "../../lib/comboLayers";

interface ResultsViewProps {
  likes: CollectionItem[];
  glazes: Glaze[];
  combinations: GlazeCombination[];
  collectionName: string;
  setCollectionName: (name: string) => void;
  savedCollections: Collection[];
  addToCollectionId: string | null;
  setAddToCollectionId: (id: string | null) => void;
  onSave: () => void;
  onContinue: () => void;
  onBack: () => void;
  isComplete: boolean;
  editingCollectionId: string | null;
  hasMoreItems: boolean;
}

export function ResultsView({
  likes,
  glazes,
  combinations,
  collectionName,
  setCollectionName,
  savedCollections,
  addToCollectionId,
  setAddToCollectionId,
  onSave,
  onContinue,
  // onBack is currently unused but kept so the parent's API doesn't shift
  // when we re-enable the explicit back button.
  onBack: _onBack,
  isComplete,
  editingCollectionId,
  hasMoreItems,
}: ResultsViewProps) {
  void _onBack;
  const isEditing = !!editingCollectionId;
  const navigate = useNavigate();

  const likedGlazes = likes
    .filter((l) => l.type === "glaze")
    .map((l) => glazes.find((g) => g.id === l.id))
    .filter(Boolean) as Glaze[];

  const likedCombinations = likes
    .filter((l) => l.type === "combination")
    .map((l) => combinations.find((c) => c.id === l.id))
    .filter(Boolean) as GlazeCombination[];

  const canSave =
    addToCollectionId === null ? !!collectionName.trim() : true;

  const pickCard = (
    key: string,
    image: string | null | undefined,
    title: string,
    meta: string,
    onOpen: () => void,
  ) => (
    <li key={key}>
      <button type="button" onClick={onOpen} className="ds-card gl-photo-card">
        <div className="ds-card__media">
          {image ? (
            <img src={image} alt="" loading="lazy" decoding="async" />
          ) : (
            <span className="gl-photo-card__empty">No image</span>
          )}
        </div>
        <span className="ds-card__title">{title}</span>
        <span className="ds-card__meta">{meta}</span>
      </button>
    </li>
  );

  return (
    <PageLayout maxWidth="2xl" className="gl-discover-results">
      <PageHeader
        title={isComplete && !hasMoreItems ? "All done" : "Your picks"}
        description={
          likes.length > 0
            ? `${likes.length} ${likes.length === 1 ? "pick" : "picks"} so far.`
            : undefined
        }
        actions={
          hasMoreItems ? (
            <Button variant="secondary" onClick={onContinue}>
              Continue Selecting
            </Button>
          ) : undefined
        }
      />

      {/* Collection info when editing (that flow auto-saves) */}
      {isEditing && collectionName && (
        <Panel
          title="Collection"
          actions={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate(`/collections/${editingCollectionId}`)}
            >
              View Collection
            </Button>
          }
        >
          <p className="gl-discover-results__name">{collectionName}</p>
          <p className="gl-discover-results__note">
            Changes are saved automatically
          </p>
        </Panel>
      )}

      {/* Save as collection - only when NOT editing (editing auto-saves) */}
      {likes.length > 0 && !isEditing && (
        <Panel title="Save your picks" shape="feature">
          <form
            className="gl-discover-results__save"
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave) onSave();
            }}
          >
            {savedCollections.length > 0 && (
              <SegmentedControl
                ariaLabel="Save to"
                fill
                value={addToCollectionId === null ? "new" : "existing"}
                options={[
                  { value: "new", label: "New collection" },
                  { value: "existing", label: "Add to existing" },
                ]}
                onValueChange={(next) =>
                  setAddToCollectionId(
                    next === "new" ? null : (savedCollections[0]?.id ?? null),
                  )
                }
              />
            )}

            <FieldRow
              action={
                <Button type="submit" disabled={!canSave}>
                  {addToCollectionId === null ? "Save" : "Add"}
                </Button>
              }
            >
              {addToCollectionId !== null ? (
                <SelectField
                  label="Collection"
                  value={addToCollectionId}
                  onChange={(e) => setAddToCollectionId(e.target.value)}
                  searchable={savedCollections.length > 8}
                >
                  {savedCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.likes.length})
                    </option>
                  ))}
                </SelectField>
              ) : (
                <TextField
                  label="Collection name"
                  value={collectionName}
                  onChange={(e) => setCollectionName(e.target.value)}
                  placeholder="e.g., Large Bowl, Tea Set..."
                />
              )}
            </FieldRow>
          </form>
        </Panel>
      )}

      {likes.length > 0 && (
        <Facts
          className="gl-discover-results__stats"
          ariaLabel="Picks"
          columns={2}
          items={[
            {
              label: "Glazes",
              value: <span className="ds-text-measure">{likedGlazes.length}</span>,
            },
            {
              label: "Combinations",
              value: (
                <span className="ds-text-measure">{likedCombinations.length}</span>
              ),
            },
          ]}
        />
      )}

      {likedGlazes.length > 0 && (
        <Panel title="Picked glazes">
          <ul className="ds-cards gl-photo-cards">
            {likedGlazes.map((glaze) =>
              pickCard(
                glaze.id,
                getPrimaryImage(glaze),
                glaze.displayName,
                glaze.brand,
                () =>
                  navigate(`/glaze/${glaze.id}`, {
                    state: { fromCollection: editingCollectionId },
                    replace: !!editingCollectionId,
                  }),
              ),
            )}
          </ul>
        </Panel>
      )}

      {likedCombinations.length > 0 && (
        <Panel title="Picked combinations">
          <ul className="ds-cards gl-photo-cards">
            {likedCombinations.map((combo) =>
              pickCard(
                combo.id,
                getCombinationImage(combo),
                topLayer(combo)?.displayName ?? comboName(combo),
                comboOverLine(combo),
                () =>
                  navigate(`/combination/${combo.id}`, {
                    state: { fromCollection: editingCollectionId },
                    replace: !!editingCollectionId,
                  }),
              ),
            )}
          </ul>
        </Panel>
      )}

      {likes.length === 0 && (
        <EmptyState
          centered
          title="No picks yet"
          description="Swipe right on items you want to use."
        />
      )}
    </PageLayout>
  );
}
