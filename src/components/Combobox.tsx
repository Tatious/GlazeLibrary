/**
 * Generic searchable picker, drawn with the design system's picker parts
 * (`ds-choice-*`): a field-style trigger (label inside the box when given),
 * and a listbox panel that is anchored under the trigger on wide screens and
 * a dialog / bottom sheet on phones, short screens, and touch devices (via
 * `PickerSurface`).
 *
 * Use it instead of `<Select>` wherever we need search, thumbnails,
 * grouping, multi-select, or richer row content.
 *
 * Owns its open / search / keyboard-cursor state internally; selection state
 * is fully controlled via `value` + `onChange`. Single-select closes on pick;
 * multi-select stays open until Apply. Keyboard: Arrow keys / Home / End move
 * the cursor (from the trigger, the search field, or the list), Enter picks,
 * Escape clears the search first and then closes, and typing on the closed
 * trigger opens it with that text as the search.
 *
 * See `GlazeCombobox` for the glaze-specialised wrapper that fills in the
 * brand / displayName / thumbnail defaults.
 */

import {
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { CheckIcon, ChevronDownIcon, ClearIcon, CloseIcon, SearchIcon } from "@tatious/icons";
import { Button, IconButton, useIsCompact, useMediaQuery } from "@tatious/ui";
import { PickerSurface } from "./PickerSurface";

type Tone = "sage" | "terracotta";

export interface ComboboxProps<T extends { id: string }> {
  items: T[];
  value: string | string[] | null;
  onChange: (value: string | string[] | null) => void;

  getKey?: (item: T) => string;
  getLabel: (item: T) => string;
  getSearchHaystack?: (item: T) => string;
  groupBy?: (item: T) => string;

  mode?: "single" | "multi";
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: (query: string) => string;
  noItemsMessage?: string;

  renderTriggerValue?: (
    selectedItems: T[],
    args: { placeholder: string },
  ) => ReactNode;
  renderRow?: (
    item: T,
    state: { isSelected: boolean; isActive: boolean },
  ) => ReactNode;

  fullWidth?: boolean;
  /** Kept for compatibility; the system picker has one look. */
  tone?: Tone;
  clearable?: boolean;
  disabled?: boolean;

  id?: string;
  /** Visible label, inside the trigger box (the system's labelled picker). */
  label?: string;
  helpText?: string;
  error?: string;
  /** Aria-label when no visual `label` is provided. */
  ariaLabel?: string;
  className?: string;
  /** Show the search input in the panel header. Default true. Set to
   *  false for short option lists (e.g. 1–5 coats) where search is
   *  noise rather than helpful. */
  searchable?: boolean;
  /** Extra classes appended to the panel (sheet / popover / dialog).
   *  Forwarded verbatim to `PickerSurface`. */
  panelClassName?: string;
  /** Extra classes for the trigger button. */
  triggerClassName?: string;
}

const COARSE_POINTER = "(hover: none) and (pointer: coarse)";

export function Combobox<T extends { id: string }>({
  items,
  value,
  onChange,
  getKey = (item: T) => item.id,
  getLabel,
  getSearchHaystack,
  groupBy,
  mode = "single",
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyMessage = (q) => `No results for "${q}"`,
  noItemsMessage = "Nothing to choose from yet.",
  renderTriggerValue,
  renderRow,
  fullWidth = false,
  tone: _tone,
  clearable = false,
  disabled = false,
  id,
  label,
  helpText,
  error,
  ariaLabel,
  className = "",
  searchable = true,
  panelClassName,
  triggerClassName,
}: ComboboxProps<T>) {
  void _tone;
  // Same rule as PickerSurface: phones, short screens and touch devices get
  // the dialog / sheet, which carries its own title and close button.
  const isCompact = useIsCompact();
  const isCoarsePointer = useMediaQuery(COARSE_POINTER);
  const dialogMode = isCompact || isCoarsePointer;

  const reactId = useId();
  const triggerId = id ?? `combobox-${reactId}`;
  const listboxId = `${triggerId}-listbox`;
  const labelId = label ? `${triggerId}-label` : undefined;
  const panelTitleId = `${triggerId}-panel-title`;
  const helpId = helpText ? `${triggerId}-help` : undefined;
  const errorId = error ? `${triggerId}-error` : undefined;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // For multi-select we stage selection locally until "Apply".
  const externalSelected = useMemo<string[]>(
    () =>
      value == null ? [] : Array.isArray(value) ? value : [value as string],
    [value],
  );
  const [stagedSelected, setStagedSelected] =
    useState<string[]>(externalSelected);

  // Resync staged when an `isOpen` cycle starts or external value updates.
  useEffect(() => {
    if (!isOpen) setStagedSelected(externalSelected);
  }, [isOpen, externalSelected]);

  const activeSelected = mode === "multi" ? stagedSelected : externalSelected;

  // --- Search filter + grouping -------------------------------------------------
  const haystackFor = useCallback(
    (item: T) =>
      (getSearchHaystack ? getSearchHaystack(item) : getLabel(item))
        .toLowerCase(),
    [getSearchHaystack, getLabel],
  );

  const filteredGroups = useMemo<{ group: string; items: T[] }[]>(() => {
    const q = search.trim().toLowerCase();
    const matched = q
      ? items.filter((item) => haystackFor(item).includes(q))
      : items;

    if (!groupBy) return [{ group: "", items: matched }];

    const buckets = new Map<string, T[]>();
    for (const item of matched) {
      const g = groupBy(item);
      const arr = buckets.get(g);
      if (arr) arr.push(item);
      else buckets.set(g, [item]);
    }
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([group, groupItems]) => ({ group, items: groupItems }));
  }, [items, search, haystackFor, groupBy]);

  const flatFiltered = useMemo(
    () => filteredGroups.flatMap((g) => g.items),
    [filteredGroups],
  );

  // --- Open / close orchestration ----------------------------------------------
  const openPanel = useCallback(
    (seedSearch?: string) => {
      if (disabled) return;
      if (seedSearch != null) setSearch(seedSearch);
      setIsOpen(true);
    },
    [disabled],
  );

  const closePanel = useCallback(() => {
    setIsOpen(false);
    setSearch("");
    // Focus returns to the trigger through PickerSurface / DialogSurface.
  }, []);

  // When opening, seed the keyboard cursor at the (first) selected row, and
  // move focus into the panel: the search field, or (in a dialog without
  // search) the list itself. Anchored lists without search keep focus on the
  // trigger, which drives the cursor through aria-activedescendant.
  useEffect(() => {
    if (!isOpen) return;
    const seed = activeSelected[0] ?? flatFiltered[0]?.id ?? null;
    setActiveKey(seed);
    // Deferred so the panel is mounted (and after the dialog's own focus).
    const t = window.setTimeout(() => {
      if (searchInputRef.current) searchInputRef.current.focus();
      else if (dialogMode) listboxRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Keep the active row visible as the cursor moves.
  useEffect(() => {
    if (!isOpen || !activeKey) return;
    activeRowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen, activeKey]);

  // Clamp activeKey when the filtered list collapses.
  useEffect(() => {
    if (!isOpen) return;
    if (
      activeKey != null &&
      !flatFiltered.some((item) => getKey(item) === activeKey)
    ) {
      setActiveKey(flatFiltered[0] ? getKey(flatFiltered[0]) : null);
    }
  }, [isOpen, activeKey, flatFiltered, getKey]);

  // Esc clears the search first, then closes. The surface handles a plain
  // Esc-to-close, so this capture listener runs first and stops the event
  // when there's a non-empty search to clear.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (search.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setSearch("");
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [isOpen, search]);

  // --- Selection helpers --------------------------------------------------------
  const isSelected = useCallback(
    (item: T) => activeSelected.includes(getKey(item)),
    [activeSelected, getKey],
  );

  const handleSelect = useCallback(
    (item: T) => {
      const key = getKey(item);
      if (mode === "multi") {
        setStagedSelected((prev) =>
          prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
        );
        return;
      }
      onChange(key);
      closePanel();
    },
    [getKey, mode, onChange, closePanel],
  );

  const handleApplyMulti = useCallback(() => {
    onChange(stagedSelected);
    closePanel();
  }, [stagedSelected, onChange, closePanel]);

  const handleCancelMulti = useCallback(() => {
    setStagedSelected(externalSelected);
    closePanel();
  }, [externalSelected, closePanel]);

  const handleClear = useCallback(() => {
    onChange(mode === "multi" ? [] : null);
    if (mode === "multi") setStagedSelected([]);
    triggerRef.current?.focus();
  }, [mode, onChange]);

  // --- Keyboard navigation ------------------------------------------------------
  const moveActive = useCallback(
    (delta: number) => {
      if (flatFiltered.length === 0) return;
      const idx = flatFiltered.findIndex((item) => getKey(item) === activeKey);
      const nextIdx =
        idx < 0
          ? delta > 0
            ? 0
            : flatFiltered.length - 1
          : (idx + delta + flatFiltered.length) % flatFiltered.length;
      setActiveKey(getKey(flatFiltered[nextIdx]));
    },
    [activeKey, flatFiltered, getKey],
  );

  /** Cursor keys shared by the panel and the open trigger; true if handled. */
  const handleCursorKey = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.key === "ArrowDown") {
        moveActive(1);
      } else if (e.key === "ArrowUp") {
        moveActive(-1);
      } else if (e.key === "Home") {
        if (flatFiltered[0]) setActiveKey(getKey(flatFiltered[0]));
      } else if (e.key === "End") {
        const last = flatFiltered[flatFiltered.length - 1];
        if (last) setActiveKey(getKey(last));
      } else if (e.key === "Enter") {
        const item = flatFiltered.find((i) => getKey(i) === activeKey);
        if (item) handleSelect(item);
      } else {
        return false;
      }
      e.preventDefault();
      return true;
    },
    [moveActive, flatFiltered, activeKey, getKey, handleSelect],
  );

  const handlePanelKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      // Buttons in the panel (close, Apply) keep their own Enter.
      if (e.key === "Enter" && (e.target as HTMLElement).closest("button")) return;
      handleCursorKey(e);
    },
    [handleCursorKey],
  );

  const handleTriggerKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (isOpen) {
        if (e.key === " ") {
          e.preventDefault();
          const item = flatFiltered.find((i) => getKey(i) === activeKey);
          if (item) handleSelect(item);
          return;
        }
        handleCursorKey(e);
        return;
      }
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Enter" ||
        e.key === " "
      ) {
        e.preventDefault();
        openPanel();
      } else if (
        searchable &&
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        /[\w\s\-.,]/.test(e.key)
      ) {
        e.preventDefault();
        openPanel(e.key);
      }
    },
    [disabled, isOpen, flatFiltered, getKey, activeKey, handleSelect, handleCursorKey, openPanel, searchable],
  );

  // --- Trigger content ----------------------------------------------------------
  const selectedItems = useMemo(
    () => items.filter((item) => activeSelected.includes(getKey(item))),
    [items, activeSelected, getKey],
  );
  const hasValue = selectedItems.length > 0;

  const triggerContent = useMemo<ReactNode>(() => {
    const text = (value: string) => <span className="gl-combobox__text">{value}</span>;
    if (!hasValue) return text(placeholder);
    if (renderTriggerValue) {
      return renderTriggerValue(selectedItems, { placeholder });
    }
    if (mode === "multi") return text(`${selectedItems.length} selected`);
    return text(getLabel(selectedItems[0]));
  }, [hasValue, selectedItems, renderTriggerValue, mode, getLabel, placeholder]);

  // --- Row renderer -------------------------------------------------------------
  const defaultRenderRow = useCallback(
    (item: T, state: { isSelected: boolean; isActive: boolean }) => (
      <>
        <span className="ds-choice-option-copy">
          <strong>{getLabel(item)}</strong>
        </span>
        {state.isSelected && <CheckIcon aria-hidden="true" />}
      </>
    ),
    [getLabel],
  );

  const rowRenderer = renderRow ?? defaultRenderRow;

  const panelTitle = label ?? ariaLabel;
  const activeOptionId =
    isOpen && activeKey ? `${listboxId}-opt-${activeKey}` : undefined;

  // --- Panel --------------------------------------------------------------------
  const renderOption = (item: T) => {
    const key = getKey(item);
    const selected = isSelected(item);
    const active = activeKey === key;
    return (
      <div
        key={key}
        ref={active ? activeRowRef : undefined}
        id={`${listboxId}-opt-${key}`}
        role="option"
        aria-selected={selected}
        data-selected={selected || undefined}
        data-active={active || undefined}
        onMouseEnter={() => setActiveKey(key)}
        onClick={() => handleSelect(item)}
        className="ds-choice-option gl-combobox-option"
      >
        {rowRenderer(item, { isSelected: selected, isActive: active })}
      </div>
    );
  };

  const renderPanelBody = () => (
    <div className="gl-combobox-panel" onKeyDown={handlePanelKeyDown}>
      {dialogMode && (
        <div className="ds-choice-panel-header">
          <strong id={panelTitleId}>{panelTitle ?? placeholder}</strong>
          <IconButton
            type="button"
            variant="ghost"
            label="Close picker"
            onClick={() => closePanel()}
          >
            <CloseIcon aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {searchable && (
        <div className="ds-choice-search">
          <SearchIcon aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-label={searchPlaceholder}
            enterKeyHint="go"
          />
        </div>
      )}

      <div
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        aria-multiselectable={mode === "multi" || undefined}
        aria-label={panelTitle ?? placeholder}
        aria-activedescendant={searchable ? undefined : activeOptionId}
        tabIndex={searchable ? -1 : 0}
        className="ds-choice-listbox"
      >
        {items.length === 0 ? (
          <p className="ds-choice-empty">{noItemsMessage}</p>
        ) : flatFiltered.length === 0 ? (
          <p className="ds-choice-empty">{emptyMessage(search)}</p>
        ) : groupBy ? (
          filteredGroups.map(({ group, items: groupItems }) => (
            <div
              key={group || "all"}
              role="group"
              aria-labelledby={`${listboxId}-group-${group}`}
              className="gl-combobox-group"
            >
              <div
                id={`${listboxId}-group-${group}`}
                role="presentation"
                className="ds-choice-group"
              >
                {group}
              </div>
              {groupItems.map(renderOption)}
            </div>
          ))
        ) : (
          flatFiltered.map(renderOption)
        )}
      </div>

      {mode === "multi" && (
        <div className="gl-combobox-panel__footer">
          <span className="gl-combobox-panel__count" aria-live="polite">
            {stagedSelected.length} selected
          </span>
          <div className="gl-combobox-panel__actions">
            <Button type="button" variant="dismiss" size="sm" onClick={handleCancelMulti}>
              Cancel
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={handleApplyMulti}>
              Apply
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  // --- Layout: trigger + panel --------------------------------------------------
  const showClear = clearable && hasValue && !disabled;

  return (
    <div
      className={[
        "gl-combobox",
        label ? "gl-combobox--labelled" : "",
        showClear ? "gl-combobox--clearable" : "",
        fullWidth ? "w-full" : "gl-combobox--inline",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-labelledby={labelId}
        aria-label={!label ? ariaLabel : undefined}
        aria-describedby={
          [helpId, errorId].filter(Boolean).join(" ") || undefined
        }
        aria-invalid={!!error}
        disabled={disabled}
        data-open={isOpen || undefined}
        // The notch in the top edge, cut to the floated label (as ChoiceSelect).
        data-notch={label || undefined}
        onClick={() => (isOpen ? closePanel() : openPanel())}
        onKeyDown={handleTriggerKeyDown}
        className={[
          "ds-choice-trigger",
          label ? "ds-choice-trigger--labelled" : "",
          label && !hasValue ? "ds-choice-trigger--empty" : "",
          triggerClassName ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {label && (
          <span id={labelId} className="ds-choice-label">
            {label}
          </span>
        )}
        <span className="ds-choice-value" data-placeholder={!hasValue || undefined}>
          {triggerContent}
        </span>
        <ChevronDownIcon aria-hidden="true" className="ds-choice-chevron" />
      </button>

      {showClear && (
        <IconButton
          type="button"
          variant="ghost"
          size="sm"
          label="Clear selection"
          className="gl-combobox__clear"
          onClick={handleClear}
        >
          <ClearIcon aria-hidden="true" />
        </IconButton>
      )}

      {helpText && !error && (
        <p id={helpId} className="ds-choice-description">
          {helpText}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="gl-combobox__error">
          <span aria-hidden="true">⚠ </span>
          {error}
        </p>
      )}

      {/* Panel — rendered through the shared PickerSurface. */}
      <PickerSurface
        isOpen={isOpen}
        onClose={() => closePanel()}
        mode="anchored"
        triggerRef={triggerRef}
        ariaLabelledBy={dialogMode ? panelTitleId : labelId}
        ariaLabel={!label ? ariaLabel : undefined}
        panelClassName={panelClassName}
        stableHeight={searchable}
      >
        {renderPanelBody()}
      </PickerSurface>
    </div>
  );
}
