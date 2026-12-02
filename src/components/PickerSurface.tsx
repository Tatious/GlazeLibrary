/**
 * `<PickerSurface>` — the shared overlay shell for the app's pickers and
 * picker dialogs, on the design system's surfaces.
 *
 * Two layout modes:
 *   - `mode="anchored"` + `triggerRef` → on wide screens with a fine
 *     pointer, the system's anchored picker panel under (or above) the
 *     trigger; the page stays interactive and a press outside closes it.
 *   - `mode="dialog"` (default), and anchored mode on phones, short screens,
 *     and touch devices → the system's `DialogSurface` (form tier): a centred
 *     dialog on wide screens, a bottom sheet on phones, with focus trap,
 *     Escape, page lock, and focus return.
 *
 * Touch devices also fix the body in place while the dialog is open: iOS
 * Safari otherwise scrolls the document to reveal a focused input when the
 * keyboard opens, dragging the page out from under the sheet. With the body
 * fixed, iOS scrolls the focused field into view inside the panel instead.
 *
 * Content manages its own scrolling: the surface is a flex column with its
 * overflow clipped, so lists inside use `flex-1 min-h-0 overflow-y-auto`.
 */

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  DialogSurface,
  measureViewportFrame,
  useIsCompact,
  useMediaQuery,
  useViewportChange,
} from "@tatious/ui";

type SurfaceMode = "anchored" | "dialog";

interface PanelPosition {
  top: number;
  left: number;
  width: number;
  /** Where the panel attaches to the trigger — drives `transform-origin`. */
  origin: "top" | "bottom";
}

export interface PickerSurfaceProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  /** `anchored` requires `triggerRef`. Defaults to `dialog`. */
  mode?: SurfaceMode;
  /** Required for `mode="anchored"`. */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Width policy for the dialog. Ignored on phones / anchored. */
  dialogSize?: "sm" | "md" | "lg";
  /** Override the anchored popover's min/max width in px. */
  anchoredMinWidth?: number;
  anchoredMaxWidth?: number;
  /** Pass `false` to suppress focus return when the anchored panel closes. */
  returnFocusOnClose?: boolean;
  /** ARIA label for the dialog when no in-content title is provided. */
  ariaLabel?: string;
  /** ID of the in-content title (overrides `ariaLabel`). */
  ariaLabelledBy?: string;
  /** Optional extra class on the rendered panel. */
  panelClassName?: string;
  /**
   * Lock the panel to its maximum height instead of shrinking to fit the
   * content. Use for pickers whose content is filtered live (e.g. the glaze
   * combobox) so the panel doesn't jump around as results narrow.
   */
  stableHeight?: boolean;
}

const PANEL_GAP = 4;
const VIEWPORT_PADDING = 16;
const ANCHORED_MAX_HEIGHT_FACTOR = 0.6;
const ANCHORED_MAX_HEIGHT_CAP = 480;
const ANCHORED_MIN_WIDTH = 280;
const ANCHORED_MAX_WIDTH = 360;
const COARSE_POINTER = "(hover: none) and (pointer: coarse)";

export function PickerSurface({
  isOpen,
  onClose,
  children,
  mode = "dialog",
  triggerRef,
  dialogSize = "md",
  anchoredMinWidth = ANCHORED_MIN_WIDTH,
  anchoredMaxWidth = ANCHORED_MAX_WIDTH,
  returnFocusOnClose = true,
  ariaLabel,
  ariaLabelledBy,
  panelClassName,
  stableHeight = false,
}: PickerSurfaceProps) {
  const isCompact = useIsCompact();
  // Touch devices (iPads included) use the dialog/sheet: an anchored fixed
  // popover drifts when the iOS keyboard pans the layout viewport.
  const isCoarsePointer = useMediaQuery(COARSE_POINTER);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const useAnchored = mode === "anchored" && !isCompact && !isCoarsePointer;

  // --- Anchored popover positioning -----------------------------------------
  const [position, setPosition] = useState<PanelPosition | null>(null);
  const recompute = useCallback(() => {
    if (!useAnchored || !triggerRef?.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    // Planned against what's on screen (pinch zoom included: Safari measures
    // from the visual viewport), sized by the layout viewport, then
    // converted to fixed coordinates.
    const frame = measureViewportFrame();
    const { visible, layout } = frame;
    const maxHeight = Math.min(
      layout.height * ANCHORED_MAX_HEIGHT_FACTOR,
      ANCHORED_MAX_HEIGHT_CAP,
    );
    const width = Math.min(
      Math.max(rect.width, anchoredMinWidth),
      Math.min(anchoredMaxWidth, layout.width - 2 * VIEWPORT_PADDING),
    );
    const spaceBelow = visible.bottom - rect.bottom - VIEWPORT_PADDING;
    const spaceAbove = rect.top - visible.top - VIEWPORT_PADDING;
    const wantsFlip =
      spaceBelow < Math.min(maxHeight, 240) && spaceAbove > spaceBelow;

    const top = frame.top(wantsFlip
      ? Math.max(visible.top + VIEWPORT_PADDING, rect.top - PANEL_GAP - maxHeight)
      : rect.bottom + PANEL_GAP);

    // On the trigger's edge: only the page's edges push it (never the
    // zoomed view, or it slides off its trigger).
    let left = rect.left;
    if (left + width > layout.right - VIEWPORT_PADDING) {
      left = Math.max(
        layout.left + VIEWPORT_PADDING,
        layout.right - width - VIEWPORT_PADDING,
      );
    }
    left = frame.left(left);

    setPosition({ top, left, width, origin: wantsFlip ? "bottom" : "top" });
  }, [useAnchored, triggerRef, anchoredMinWidth, anchoredMaxWidth]);

  useLayoutEffect(() => {
    if (isOpen && useAnchored) recompute();
  }, [isOpen, useAnchored, recompute]);
  useViewportChange(isOpen && useAnchored, recompute);

  // --- Anchored: Esc and press-outside close (the dialog handles its own) ---
  useEffect(() => {
    if (!isOpen || !useAnchored) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [isOpen, useAnchored, triggerRef, onClose]);

  // --- Anchored: focus return -----------------------------------------------
  useEffect(() => {
    if (!useAnchored) return;
    if (isOpen) {
      lastFocusedRef.current =
        (document.activeElement as HTMLElement | null) ?? null;
    } else if (returnFocusOnClose && lastFocusedRef.current) {
      const target = lastFocusedRef.current;
      requestAnimationFrame(() => target.focus({ preventScroll: true }));
      lastFocusedRef.current = null;
    }
  }, [isOpen, useAnchored, returnFocusOnClose]);

  // --- Dialog on touch devices: fix the body (iOS keyboard) ----------------
  useEffect(() => {
    if (!isOpen || useAnchored || !isCoarsePointer) return;
    const scrollY = window.scrollY;
    const { body } = document;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.left = prev.left;
      body.style.right = prev.right;
      body.style.width = prev.width;
      window.scrollTo(0, scrollY);
    };
  }, [isOpen, useAnchored, isCoarsePointer]);

  if (typeof document === "undefined") return null;

  // ─── Anchored panel ────────────────────────────────────────────────────
  if (useAnchored) {
    if (!isOpen) return null;
    const anchoredHeight = `min(${ANCHORED_MAX_HEIGHT_FACTOR * 100}vh, ${ANCHORED_MAX_HEIGHT_CAP}px)`;
    const style: CSSProperties = position
      ? {
          top: position.top,
          left: position.left,
          width: position.width,
          maxHeight: anchoredHeight,
          ...(stableHeight && { height: anchoredHeight }),
          transformOrigin: position.origin === "top" ? "top center" : "bottom center",
        }
      : { visibility: "hidden" };
    // Inside a dialog, render within its layer so the panel stays part of
    // the active (non-inert) layer and above it.
    const container =
      triggerRef?.current?.closest<HTMLElement>(".ds-dialog-layer") ?? document.body;
    return createPortal(
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={false}
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
        aria-labelledby={ariaLabelledBy}
        style={style}
        className={[
          "ds-choice-panel ds-choice-panel--anchored gl-picker-anchored",
          panelClassName ?? "",
        ].join(" ").trim()}
      >
        {children}
      </div>,
      container,
    );
  }

  // ─── Dialog / bottom sheet ─────────────────────────────────────────────
  return (
    <DialogSurface
      open={isOpen}
      onClose={onClose}
      tier="form"
      size={dialogSize === "sm" ? "sm" : "md"}
      ariaLabel={ariaLabelledBy ? undefined : ariaLabel}
      ariaLabelledBy={ariaLabelledBy}
      className={[
        "gl-picker-surface",
        stableHeight ? "gl-picker-surface--stable" : "",
        panelClassName ?? "",
      ].join(" ").trim()}
    >
      {children}
    </DialogSurface>
  );
}
