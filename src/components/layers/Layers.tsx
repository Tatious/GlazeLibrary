/**
 * N-layer combinations, shown and edited the same way everywhere (results,
 * cards, the combination page and piece glaze plans).
 *
 * Layers always arrive in order of application: `layers[0]` goes on first
 * (the base) and the last goes on top. `LayerNames` reads them top first
 * ("A 2× over B 2× over C 1×"), wrapping between layers. `LayerSwatches`
 * stacks each layer's glaze tile, the top one in front. `LayerStackEditor`
 * lists them in application order (step 1 is the base) and adds, removes and
 * reorders them up to MAX_LAYERS; moving a layer changes when it's applied.
 */

import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AddIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  GlazeSwatchIcon,
  RemoveIcon,
} from "@tatious/icons";
import {
  Button,
  ChoiceSelect,
  IconButton,
  Menu,
  SelectField,
  type ChoiceOption,
} from "@tatious/ui";
import { useGlazeThumbnails } from "../../hooks/useGlazeData";
import { COAT_CHOICES, DEFAULT_COATS, MAX_LAYERS, coatsLabel } from "../../lib/comboLayers";
import { studyOption } from "../../lib/studyOptions";
import {
  LAYER_EDITOR_VARIANT,
  LAYER_KEY_VARIANT,
  editorLayer,
  layerRole,
  type EditorLayer,
} from "./layerModel";

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export interface NamedLayer {
  glazeId?: string;
  name: string;
  coats?: number | null;
}

interface LayerNamesProps {
  /** Application order (base first); shown top first. */
  layers: readonly NamedLayer[];
  /** Each name links to its glaze. */
  linkGlazes?: boolean;
  /** Lead the first layer with "over" too: the layers under a top glaze named elsewhere. */
  leadingOver?: boolean;
  className?: string;
}

/**
 * "A 2× over B 2× over C 1×". A layer's name and coats stay together and
 * "over" starts the next layer, so a wrap always breaks between layers.
 */
export function LayerNames({ layers, linkGlazes = false, leadingOver = false, className }: LayerNamesProps) {
  const topFirst = [...layers].reverse();
  return (
    <span className={["gl-layers", className].filter(Boolean).join(" ")}>
      {topFirst.map((layer, index) => {
        const coats = coatsLabel(layer.coats);
        return (
          <Fragment key={`${layer.glazeId ?? layer.name}-${index}`}>
            {index > 0 && " "}
            <span className="gl-layers__layer">
              {(index > 0 || leadingOver) && <span className="gl-layers__over">{"over\u00a0"}</span>}
              {linkGlazes && layer.glazeId ? (
                <Link to={`/glaze/${layer.glazeId}`} className="gl-layers__glaze">
                  {layer.name}
                </Link>
              ) : (
                <span className="gl-layers__glaze">{layer.name}</span>
              )}
              {coats && <span className="gl-layers__coats">{`\u00a0${coats}`}</span>}
            </span>
          </Fragment>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Swatches
// ---------------------------------------------------------------------------

const LAYER_KEY_VARIANTS = ["A", "B", "C"] as const;

interface LayerSwatchesProps {
  /** Application order (base first). */
  glazeIds: readonly string[];
  /** `card`: printed on a photo; `row`: a list row's leading tile. */
  size?: "card" | "row";
  className?: string;
}

/**
 * Each layer's glaze tile, stacked: the base at the back, each later layer
 * laid over it, the top in front. Decorative (the names carry the meaning).
 */
export function LayerSwatches({ glazeIds, size = "row", className }: LayerSwatchesProps) {
  const thumbnails = useGlazeThumbnails();
  const variant = studyOption("layerKey", LAYER_KEY_VARIANT, LAYER_KEY_VARIANTS);
  if (glazeIds.length === 0) return null;
  if (size === "card" && !glazeIds.some((id) => thumbnails?.get(id))) return null;
  const count = glazeIds.length;
  // C lays the tiles out the way the name reads: top first.
  const ordered = variant === "C" ? [...glazeIds].reverse() : glazeIds;
  return (
    <span
      className={["gl-layer-key", `gl-layer-key--${size}`, className].filter(Boolean).join(" ")}
      data-variant={variant}
      data-count={count}
      style={{ "--n": count } as CSSProperties}
      aria-hidden="true"
    >
      {ordered.map((id, i) => {
        const src = thumbnails?.get(id);
        return (
          <span key={`${id}-${i}`} className="gl-layer-key__tile" style={{ "--i": i } as CSSProperties}>
            {src ? (
              <img src={src} alt="" loading="lazy" decoding="async" />
            ) : (
              <GlazeSwatchIcon size={16} />
            )}
          </span>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

const LAYER_EDITOR_VARIANTS = ["A", "B", "C"] as const;

interface LayerStackEditorProps {
  /** Application order (base first). */
  layers: EditorLayer[];
  onChange: (next: EditorLayer[]) => void;
  options: ChoiceOption<string>[];
  /** Fewest layers (1 for a plan row, 2 for a layered result). */
  min?: number;
  max?: number;
  nameOf: (glazeId: string) => string;
  /** Prefixes field ids so two editors on a page don't collide. */
  idPrefix?: string;
  emptyMessage?: ReactNode;
  /** The option value that means "no glaze" (an older result's "None"). */
  noneValue?: string;
}

export function LayerStackEditor({
  layers,
  onChange,
  options,
  min = 1,
  max = MAX_LAYERS,
  nameOf,
  idPrefix = "layer",
  emptyMessage = "No glazes loaded yet",
  noneValue,
}: LayerStackEditorProps) {
  const variant = studyOption("layerEditor", LAYER_EDITOR_VARIANT, LAYER_EDITOR_VARIANTS);
  const count = layers.length;
  const cap = Math.min(max, MAX_LAYERS);
  const canAdd = count < cap;

  // Focus stays where the work is: on the moved layer's button (or its
  // opposite once that one is disabled), or on the row that took a removed
  // layer's place. Each change is announced.
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ key: string; tool: "up" | "down" } | { position: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    const root = rootRef.current;
    if (!pending || !root) return;
    pendingFocus.current = null;
    if ("key" in pending) {
      const row = root.querySelector<HTMLElement>(`[data-layer-key="${CSS.escape(pending.key)}"]`);
      const same = row?.querySelector<HTMLButtonElement>(`[data-tool="${pending.tool}"]`);
      const other = row?.querySelector<HTMLButtonElement>(`[data-tool="${pending.tool === "up" ? "down" : "up"}"]`);
      (same && !same.disabled ? same : other)?.focus();
      return;
    }
    const rows = root.querySelectorAll<HTMLElement>("[data-layer-key]");
    const row = rows[pending.position];
    const field = row?.querySelector<HTMLElement>(".gl-layer-editor__fields button, .gl-layer-editor__fields input");
    (field ?? root.querySelector<HTMLElement>('[data-tool="add"]'))?.focus();
  }, [layers]);

  const update = (index: number, patch: Partial<EditorLayer>) =>
    onChange(layers.map((layer, i) => (i === index ? { ...layer, ...patch } : layer)));
  const move = (index: number, by: number, tool?: "up" | "down") => {
    const to = index + by;
    if (to < 0 || to >= count) return;
    const next = [...layers];
    [next[index], next[to]] = [next[to], next[index]];
    if (tool) pendingFocus.current = { key: layers[index].key, tool };
    setAnnouncement(`${nameAt(index, true)} moved to step ${to + 1} of ${count}`);
    onChange(next);
  };
  const remove = (index: number, refocus = false) => {
    if (refocus) pendingFocus.current = { position: order.indexOf(index) };
    setAnnouncement(`${nameAt(index, true)} removed. ${count - 1} layer${count - 1 === 1 ? "" : "s"}`);
    onChange(layers.filter((_, i) => i !== index));
  };
  const add = () => onChange([...layers, editorLayer()]);
  function nameAt(index: number, capital = false) {
    if (layers[index].glazeId) return nameOf(layers[index].glazeId);
    const role = layerRole(index, count);
    return capital ? role : role.toLowerCase();
  }

  // A lists the stack top first (as it reads); B and C list the steps in the
  // order they're applied. `index` below is always application order.
  const order = layers.map((_, i) => (variant === "A" ? count - 1 - i : i));
  // In A the row above is the later layer.
  const upBy = variant === "A" ? 1 : -1;

  const addButton = cap > 1 && (
    <div className="gl-layer-editor__add">
      <Button type="button" size="sm" variant="secondary" onClick={add} disabled={!canAdd} data-tool="add">
        <AddIcon aria-hidden="true" />
        {variant === "A" ? "Add layer on top" : "Add layer"}
      </Button>
      <span className="gl-layer-editor__count">
        {canAdd ? `${count} of ${cap} layers` : `Up to ${cap} layers`}
      </span>
    </div>
  );

  return (
    <div className="gl-layer-editor" data-variant={variant} ref={rootRef}>
      <span className="ds-visually-hidden" aria-live="polite">{announcement}</span>
      {variant === "A" && addButton}
      <ol
        className="gl-layer-editor__list"
        aria-label={variant === "A" ? "Layers, top first" : "Layers, in the order applied"}
      >
        {order.map((index) => {
          const layer = layers[index];
          const role = layerRole(index, count);
          const canUp = index + upBy >= 0 && index + upBy < count;
          const canDown = index - upBy >= 0 && index - upBy < count;
          const removable = count > min;
          const fields = (
            <div className="gl-layer-editor__fields">
              <ChoiceSelect<string>
                id={`${idPrefix}-${layer.key}`}
                label={role}
                searchable
                searchPlaceholder="Search glazes"
                placeholder="Choose a glaze"
                value={layer.glazeId || null}
                options={options}
                onValueChange={(value) => update(index, { glazeId: value === noneValue ? "" : value })}
                emptyMessage={emptyMessage}
              />
              <SelectField
                id={`${idPrefix}-${layer.key}-coats`}
                label="Coats"
                ariaLabel={`Coats of ${role.toLowerCase()}`}
                value={String(layer.coats)}
                onValueChange={(value) => update(index, { coats: parseInt(value, 10) || DEFAULT_COATS })}
              >
                {COAT_CHOICES.map((n) => (
                  <option key={n} value={String(n)}>
                    {n}×
                  </option>
                ))}
              </SelectField>
            </div>
          );
          if (cap === 1) {
            return (
              <li key={layer.key} className="gl-layer-editor__row gl-layer-editor__row--single">
                {fields}
              </li>
            );
          }
          return (
            <li key={layer.key} className="gl-layer-editor__row" data-layer-key={layer.key}>
              {variant !== "A" && (
                <span className="gl-layer-editor__step" aria-hidden="true">
                  {index + 1}
                </span>
              )}
              {fields}
              {variant === "C" ? (
                <Menu
                  label={`Layer ${index + 1} options`}
                  title={role}
                  size="sm"
                  className="gl-layer-editor__menu"
                  items={[
                    { id: "earlier", label: "Apply earlier", icon: <ArrowUpIcon />, disabled: index === 0, onSelect: () => move(index, -1) },
                    { id: "later", label: "Apply later", icon: <ArrowDownIcon />, disabled: index === count - 1, onSelect: () => move(index, 1) },
                    { id: "sep", separator: true },
                    { id: "remove", label: "Remove layer", icon: <RemoveIcon />, tone: "danger", disabled: !removable, onSelect: () => remove(index) },
                  ]}
                />
              ) : (
                <div className="gl-layer-editor__tools">
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={`Move ${nameAt(index)} up, ${upBy > 0 ? "applied later" : "applied earlier"}`}
                    title={upBy > 0 ? "Apply later" : "Apply earlier"}
                    disabled={!canUp}
                    data-tool="up"
                    onClick={() => move(index, upBy, "up")}
                  >
                    <ArrowUpIcon />
                  </IconButton>
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={`Move ${nameAt(index)} down, ${upBy > 0 ? "applied earlier" : "applied later"}`}
                    title={upBy > 0 ? "Apply earlier" : "Apply later"}
                    disabled={!canDown}
                    data-tool="down"
                    onClick={() => move(index, -upBy, "down")}
                  >
                    <ArrowDownIcon />
                  </IconButton>
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={`Remove ${nameAt(index)}`}
                    title="Remove layer"
                    disabled={!removable}
                    data-tool="remove"
                    onClick={() => remove(index, true)}
                  >
                    <RemoveIcon />
                  </IconButton>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {variant !== "A" && addButton}
      {count > 1 && (
        <p className="gl-layer-editor__reads">
          <span className="gl-layer-editor__reads-label">
            {variant === "A" ? "Top first; the base goes on first. Reads " : "Applied in this order. Reads "}
          </span>
          <LayerNames
            layers={layers.map((layer, i) => ({
              glazeId: layer.glazeId,
              name: layer.glazeId ? nameOf(layer.glazeId) : layerRole(i, count),
              coats: layer.coats,
            }))}
          />
        </p>
      )}
    </div>
  );
}
