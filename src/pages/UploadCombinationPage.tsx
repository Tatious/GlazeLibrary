/**
 * Upload Combination Page (/upload)
 *
 * Shares (or edits) a fired result: photos, the glaze layers (up to
 * MAX_LAYERS, in the order applied) or a single glaze, coats, firing details,
 * tags and notes. A task-style form: grouped panels
 * with the submit action in a sticky footer that also shows upload progress.
 */

import { useState, useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Notice,
  PageHeader,
  Panel,
  JobProgress,
  useJobBusy,
  SegmentedControl,
  TaskHeader,
  TextAreaField,
  TextField,
  useIsCompact,
  type ChoiceOption,
  useLoadingGate,
  useUnsavedChanges,
} from "@tatious/ui";
import { useAuth } from "../hooks/useAuth";
import { useGlazes } from "../hooks/useGlazeData";
import { createUpload, fetchUpload, updateUpload, type SlotOrderItem } from "../api/uploadsApi";
import { getPiece } from "../api/piecesApi";
import { PageLayout } from "../components/PageLayout";
import { SlotImagePicker, type PhotoSlot } from "../components/SlotImagePicker";
import { randomId } from "../utils/randomId";
import { missingGlazeHint } from "../lib/uploadValidation";
import { comboIdForGlazes, layersFromParams, uploadLayers } from "../lib/comboLayers";
import type { Glaze } from "../types/models";
import { LayerStackEditor } from "../components/layers/Layers";
import { FilterChip } from "../components/filters/FilterChip";
import { editorLayer, type EditorLayer } from "../components/layers/layerModel";
import { PageSkeleton } from "../components/PageSkeleton";
import { prefersReducedMotion } from "../lib/imageMorph";
import { describeFailure } from "../lib/failure";
import { loginHref } from "../lib/loginRedirect";

// Common tags for glaze combinations, grouped for scanning.
const TAG_GROUPS = [
  {
    label: "Colour",
    tags: [
      "blue",
      "green",
      "brown",
      "red",
      "orange",
      "yellow",
      "purple",
      "pink",
      "white",
      "black",
      "gray",
      "teal",
      "turquoise",
    ],
  },
  { label: "Finish", tags: ["matte", "satin", "glossy", "semi-matte"] },
  {
    label: "Effect",
    tags: [
      "runny",
      "breaking",
      "crystalline",
      "metallic",
      "iridescent",
      "speckled",
      "textured",
      "smooth",
      "variegated",
    ],
  },
  {
    label: "Style",
    tags: ["earthy", "vibrant", "subtle", "dramatic", "natural", "modern"],
  },
] as const;

const COMMON_TAGS: readonly string[] = TAG_GROUPS.flatMap((group) => group.tags);

// Caches that surface uploads, refetched in order after a save.
const REFRESH_KEYS = ["combinations", "userGlazeResults", "uploads", "pieces"] as const;

type UploadProgress = { stage: "upload" } | { stage: "refresh"; done: number };

// ChoiceSelect needs a non-empty value for "no glaze"; the form stores "".
const NO_GLAZE = "__none__";

function shortBrand(brand: string): string {
  const b = brand?.toLowerCase() ?? "";
  if (b.includes("seattle")) return "SPS";
  if (b.includes("amaco")) return "AMACO";
  if (b.includes("mayco")) return "MAYCO";
  return brand;
}

// "None" only for editing an older result that was shared without glazes.
function glazeOptions(
  glazes: Glaze[] | undefined,
  includeNone: boolean,
): ChoiceOption<string>[] {
  const sorted = [...(glazes || [])].sort(
    (a, b) =>
      shortBrand(a.brand).localeCompare(shortBrand(b.brand)) ||
      a.displayName.localeCompare(b.displayName),
  );
  return [
    ...(includeNone
      ? [{ value: NO_GLAZE, label: "None", description: "Leave unspecified" }]
      : []),
    ...sorted.map((g) => ({
      value: g.id,
      label: g.displayName,
      description: [g.series, g.cone?.length ? `Cone ${g.cone.join("/")}` : ""]
        .filter(Boolean)
        .join(" · "),
      group: shortBrand(g.brand),
      textValue: [g.displayName, g.code, g.name, g.series, g.brand, ...(g.tags ?? [])]
        .filter(Boolean)
        .join(" "),
    })),
  ];
}

export function UploadCombinationPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { data: glazes } = useGlazes();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const isCompact = useIsCompact();

  // Pre-filled layers from the link: `?layers=base*2,top*2`, or the older
  // `?top=…&bottom=…` / `?top=…&single=1` forms.
  const prefilled = useMemo(() => layersFromParams(searchParams), [searchParams]);
  const prefilledPiece = searchParams.get("piece") || "";

  // Edit mode params
  const editEntryId = searchParams.get("edit");
  const editComboId = searchParams.get("combo");
  const isEditMode = !!editEntryId;

  // Layers in application order (base first). A new layered result starts
  // with a base and a top; a single glaze has one layer.
  const [layers, setLayers] = useState<EditorLayer[]>(() =>
    prefilled.length
      ? prefilled.map((layer) => editorLayer(layer.glazeId, layer.coats))
      : [editorLayer(), editorLayer()],
  );
  const [isSingleGlaze, setIsSingleGlaze] = useState(prefilled.length === 1);
  // The layered layers, kept while Single glaze is on so switching back restores them.
  const [layeredBackup, setLayeredBackup] = useState<EditorLayer[] | null>(null);
  const [cone, setCone] = useState("");
  const [clayBody, setClayBody] = useState("");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [slots, setSlots] = useState<PhotoSlot[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const uploadBusy = useJobBusy(isUploading);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  // A failure's title says what didn't happen; the body says what to do.
  const [error, setError] = useState<{ title: string; body: string } | null>(null);
  const [isLoadingEntry, setIsLoadingEntry] = useState(isEditMode);
  const [pieceFiredPhotos, setPieceFiredPhotos] = useState<string[]>([]);
  const [pieceName, setPieceName] = useState<string | undefined>(undefined);
  const [pieceLoaded, setPieceLoaded] = useState(!prefilledPiece);

  // Load existing entry data in edit mode
  useEffect(() => {
    async function loadEntryData() {
      if (!editEntryId) return;
      try {
        setIsLoadingEntry(true);
        const entry = await fetchUpload(editEntryId);
        if (entry) {
          // The entry's own layers decide the form's mode (one layer = a
          // single glaze), not the link.
          const entryLayers = uploadLayers(entry);
          setLayers(
            entryLayers.length
              ? entryLayers.map((layer) => editorLayer(layer.glazeId, layer.coats))
              : [editorLayer()],
          );
          setIsSingleGlaze(entryLayers.length <= 1);
          setCone(entry.cone || "");
          setClayBody(entry.clayBody || "");
          setNotes(entry.notes || "");
          setTags(entry.tags || []);
          const urls = entry.imageUrls || (entry.imageUrl ? [entry.imageUrl] : []);
          setSlots(
            urls.map((url: string) => ({
              id: randomId(),
              previewUrl: url,
              existingUrl: url,
            })),
          );
        }
      } catch (err) {
        console.error("Failed to load entry data:", err);
        setError({ title: "Result not loaded", body: describeFailure(err, "Check your connection, then reload the page.") });
      } finally {
        setIsLoadingEntry(false);
      }
    }
    loadEntryData();
  }, [editEntryId]);

  // Sharing from a piece: its fired photos fill the slots (the first is the
  // cover) and its clay body fills the field. Everything stays editable.
  useEffect(() => {
    async function loadPieceFiredPhotos() {
      if (!prefilledPiece) return;
      try {
        const piece = await getPiece(prefilledPiece);
        setPieceName(piece.name);
        const firedRecord = piece.stageRecords?.find(
          (r) => r.stage === "fired",
        );
        if (firedRecord?.photos?.length) {
          setPieceFiredPhotos(firedRecord.photos);
          if (!isEditMode) {
            setSlots((current) =>
              current.length
                ? current
                : firedRecord.photos.slice(0, 10).map((url) => ({ id: randomId(), previewUrl: url, existingUrl: url })),
            );
          }
        }
        if (!isEditMode && piece.clayBody) setClayBody((current) => current || piece.clayBody || "");
      } catch {
        // Optional — the form works without the piece's photos.
      } finally {
        setPieceLoaded(true);
      }
    }
    loadPieceFiredPhotos();
  }, [prefilledPiece, isEditMode]);

  // Redirect if not logged in, coming back here after sign-in.
  useEffect(() => {
    if (!authLoading && !user) {
      navigate(loginHref(location.pathname + location.search), { replace: true });
    }
  }, [authLoading, user, navigate, location.pathname, location.search]);

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading) return;
    // Require at least one image slot
    if (!user || slots.length === 0) {
      setError({ title: isEditMode ? "Result not saved" : "Result not shared", body: "Add at least one photo." });
      return;
    }
    if (missingGlaze) return;

    setError(null);
    setIsUploading(true);
    setProgress({ stage: "upload" });

    try {
      const fileSlots = slots.filter((s) => s.file);
      const slotOrder: SlotOrderItem[] = slots.map((s) =>
        s.file
          ? { t: "f", i: fileSlots.findIndex((fs) => fs.id === s.id) }
          : { t: "e", u: s.existingUrl! },
      );

      const input = {
        layers: layers.map((layer) => ({ glazeId: layer.glazeId, coats: layer.coats })),
        cone: cone.trim(),
        clayBody: clayBody.trim(),
        notes: notes.trim(),
        tags,
        files: fileSlots.map((s) => s.file!),
        slotOrder,
        pieceId: prefilledPiece || undefined,
      };

      const { combinationId, entryId } = isEditMode
        ? await updateUpload(editEntryId!, input)
        : await createUpload(input);

      // Force refetch every cache that surfaces uploads so the change appears
      // immediately on the profile / glaze / combo / piece pages.
      for (let done = 0; done < REFRESH_KEYS.length; done++) {
        setProgress({ stage: "refresh", done });
        await queryClient.refetchQueries({ queryKey: [REFRESH_KEYS[done]] });
      }
      setProgress({ stage: "refresh", done: REFRESH_KEYS.length });

      // Land on the result's detail page (glaze or combination) with the
      // new entry selected so the user immediately sees what they shared.
      const entryQs = entryId ? `?entry=${entryId}` : "";
      if (layers.length === 1 && layers[0].glazeId) {
        navigate(`/glaze/${layers[0].glazeId}${entryQs}`);
        return;
      }
      const navComboId =
        combinationId || editComboId || comboIdForGlazes(layers.map((layer) => layer.glazeId));
      navigate(`/combination/${navComboId}${entryQs}`);
    } catch (err) {
      setError({
        title: isEditMode ? "Result not saved" : "Result not shared",
        body: describeFailure(err, "Your photos and details are still here. Check your connection and try again."),
      });
    } finally {
      setIsUploading(false);
      setProgress(null);
    }
  };

  const options = useMemo(() => glazeOptions(glazes, isEditMode), [glazes, isEditMode]);
  // New results must name their glazes; edits keep older entries editable.
  const missingGlaze = isEditMode ? null : missingGlazeHint(layers);
  const nameOf = (glazeId: string) =>
    glazes?.find((glaze) => glaze.id === glazeId)?.displayName ?? glazeId;

  // Anything changed since the form was filled in is unsaved work. The
  // baseline is taken once the entry (edit) or the piece's photos have loaded.
  const formSnapshot = JSON.stringify({
    layers: layers.map((layer) => [layer.glazeId, layer.coats]),
    cone,
    clayBody,
    notes,
    tags,
    slots: slots.map((slot) => slot.existingUrl ?? slot.id),
  });
  const baselineRef = useRef<string | null>(null);
  const formReady = !isLoadingEntry && pieceLoaded;
  useEffect(() => {
    if (formReady && baselineRef.current === null) baselineRef.current = formSnapshot;
  }, [formReady, formSnapshot]);
  const dirty =
    !isUploading && baselineRef.current !== null && baselineRef.current !== formSnapshot;
  const unsaved = useUnsavedChanges(dirty, {
    title: isEditMode ? "Discard your changes?" : "Discard this result?",
    description: isEditMode
      ? "Your changes to this result aren't saved yet."
      : "Your photos, glazes and notes aren't shared yet.",
  });

  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [error]);

  // Selected tags outside the common list (e.g. from an older entry) stay toggleable.
  const otherTags = tags.filter((tag) => !COMMON_TAGS.includes(tag));
  const toggleTag = (tag: string) =>
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(authLoading || isLoadingEntry);
  if (pageGate.holding || authLoading || isLoadingEntry) {
    return (
      <PageSkeleton maxWidth="2xl" title={isEditMode ? "Edit result" : "Share results"} label="Loading" variant="lines" />
    );
  }

  if (!user) {
    return null;
  }

  const newFileCount = slots.filter((s) => s.file).length;
  const submitLabel = isEditMode ? "Save changes" : "Share";
  const cancel = () => {
    if (isUploading) return;
    void unsaved.guard(() => {
      if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
      else navigate("/combinations");
    })();
  };
  const title = isEditMode ? "Edit result" : "Share results";

  // One determinate step line across the whole job: the upload, then refreshing the library.
  const progressBar = progress ? (
    <JobProgress
      steps={[
        {
          label: newFileCount > 0
            ? `Uploading ${newFileCount} photo${newFileCount === 1 ? "" : "s"}`
            : "Saving changes",
          weight: 0.8,
          expectedMs: 3000 + newFileCount * 2500,
        },
        { label: "Updating your library", weight: 0.2, total: REFRESH_KEYS.length },
      ]}
      step={progress.stage === "upload" ? 0 : 1}
      done={progress.stage === "upload" ? undefined : progress.done}
    />
  ) : null;

  return (
    <PageLayout maxWidth="2xl" className={["gl-upload", pageGate.settle ? "gl-page-arrive" : ""].join(" ").trim()}>
      {/* Phones: a task screen. The tab bar steps aside, the band names the
          task and carries Cancel, and the sticky Share takes the bar's place. */}
      {isCompact ? (
        <TaskHeader
          title={title}
          aside={
            <Button variant="dismiss" size="sm" onClick={cancel}>
              Cancel
            </Button>
          }
        />
      ) : (
        <PageHeader
          eyebrow={isEditMode ? "Your result" : "New result"}
          title={title}
        />
      )}
      {unsaved.dialog}

      {error && (
        <div ref={errorRef}>
          <Notice tone="danger" title={error.title}>
            {error.body}
          </Notice>
        </div>
      )}

      <form onSubmit={handleSubmit} className="gl-upload__form">
        <Panel
          title="Photos"
          shape="feature"
          description={`${isEditMode ? "" : "Required. "}Up to 10 photos; the first is the cover. Drag, or use ← → on a photo, to reorder.`}
        >
          <SlotImagePicker
            slots={slots}
            onSlotsChange={setSlots}
            pieceFiredPhotos={pieceFiredPhotos}
            pieceName={pieceName}
            onError={(message) => setError({ title: "Photos not added", body: message })}
          />
        </Panel>

        <Panel title="Glazes">
          <div className="gl-upload__fields">
            {!isEditMode && (
              <SegmentedControl
                ariaLabel="Result type"
                fill
                value={isSingleGlaze ? "single" : "layered"}
                options={[
                  { value: "layered", label: "Layered combo" },
                  { value: "single", label: "Single glaze" },
                ]}
                onValueChange={(next) => {
                  if (next === "single" && !isSingleGlaze) {
                    // Keep the top layer's glaze as the single glaze.
                    setLayeredBackup(layers);
                    setLayers([layers[layers.length - 1] ?? editorLayer()]);
                    setIsSingleGlaze(true);
                  } else if (next === "layered" && isSingleGlaze) {
                    setLayers(layeredBackup ?? [editorLayer(), layers[0] ?? editorLayer()]);
                    setLayeredBackup(null);
                    setIsSingleGlaze(false);
                  }
                }}
              />
            )}

            <LayerStackEditor
              layers={layers}
              onChange={setLayers}
              options={options}
              min={isSingleGlaze ? 1 : 2}
              max={isSingleGlaze ? 1 : undefined}
              nameOf={nameOf}
              idPrefix="upload-layer"
              noneValue={isEditMode ? NO_GLAZE : undefined}
            />
          </div>
        </Panel>

        <Panel title="Firing and notes">
          <div className="gl-upload__fields">
            <div className="gl-upload__pair">
              <TextField
                id="cone"
                label="Cone"
                value={cone}
                onChange={(e) => setCone(e.target.value)}
                placeholder="e.g. 6, 06, 10"
              />
              <TextField
                id="clayBody"
                label="Clay body"
                value={clayBody}
                onChange={(e) => setClayBody(e.target.value)}
                placeholder="e.g. Stoneware, Porcelain"
              />
            </div>
            <TextAreaField
              id="notes"
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Technique, application method, other observations..."
            />
          </div>
        </Panel>

        <Panel
          title="Tags"
          description={
            tags.length > 0
              ? `${tags.length} selected. Tap a tag again to remove it.`
              : "Pick any that describe the result."
          }
        >
          <div className="gl-upload__tag-groups">
            {[
              ...TAG_GROUPS,
              ...(otherTags.length > 0 ? [{ label: "Other", tags: otherTags }] : []),
            ].map((group) => (
              <div
                key={group.label}
                className="gl-upload__tag-group"
                role="group"
                aria-label={group.label}
              >
                <span className="gl-upload__tag-label" aria-hidden="true">
                  {group.label}
                </span>
                <div className="gl-tag-list">
                  {group.tags.map((tag) => (
                    <FilterChip
                      key={tag}
                      pressed={tags.includes(tag)}
                      onPressedChange={() => toggleTag(tag)}
                    >
                      {tag}
                    </FilterChip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="ds-sticky-action gl-upload__actions">
          <div className="gl-upload__status" aria-live="polite">
            {progressBar ?? (
              // The first missing thing (photo, then glaze) stays visible on
              // phones; the summary of a complete form is wide-screen only.
              <span
                className={`gl-upload__hint${slots.length > 0 && !missingGlaze ? " gl-upload__hint--summary" : ""}`}
              >
                {slots.length === 0
                  ? "Add at least one photo to share."
                  : missingGlaze
                    ? missingGlaze
                    : `${slots.length} photo${slots.length === 1 ? "" : "s"}${tags.length ? ` · ${tags.length} tag${tags.length === 1 ? "" : "s"}` : ""}`}
              </span>
            )}
          </div>
          <div className="gl-upload__buttons">
            <Button
              type="button"
              variant="dismiss"
              className="gl-upload__cancel"
              disabled={isUploading}
              onClick={cancel}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="lg"
              // Orbits for the first second, then holds still while the step line owns the wait.
              loading={uploadBusy}
              loadingLabel={isEditMode ? "Saving…" : "Uploading…"}
              disabled={slots.length === 0 || !!missingGlaze}
            >
              {submitLabel}
            </Button>
          </div>
        </div>
      </form>
    </PageLayout>
  );
}
