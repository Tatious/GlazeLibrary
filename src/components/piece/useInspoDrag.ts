/**
 * Whole-tile dragging for the Glaze inspo tiles (the accelerator next to each
 * tile's "Add to plan" button).
 *
 * - Mouse and pen: a drag starts after the pointer moves 6 px, so a click
 *   still opens the glaze. Escape cancels.
 * - Touch: a 300 ms press starts a drag; a swipe before that scrolls the page
 *   and a tap still opens the glaze.
 * - A compact chip (thumbnail and name) follows the pointer instead of the
 *   tile, so nothing large covers the plan. Targets are elements marked
 *   `data-inspo-drop`, found under the pointer (a covered target can't take
 *   a drop). Near the window's top or bottom edge the page scrolls, for when
 *   the plan has scrolled away above a long inspo list.
 *
 * Plain pointer and touch events: nothing added to the bundle.
 */

import { useEffect, useRef, type RefObject } from "react";

export interface InspoDragSource {
  key: string;
  label: string;
  thumbSrc: string | null;
}

interface Options {
  enabled: boolean;
  reducedMotion: boolean;
  /** The tile with `data-inspo-key={key}`, as its drag source. */
  sourceFor: (key: string) => InspoDragSource | undefined;
  onStart: (key: string) => void;
  onOver: (key: string, over: boolean) => void;
  /** True when the plan took the item: the chip hands over to the plan's landing. */
  onDrop: (key: string, chipRect: DOMRect) => boolean;
  /** After every drag, dropped or cancelled. */
  onEnd: (key: string) => void;
}

const MOUSE_THRESHOLD = 6;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 300;
const EDGE = 64;
const MAX_SCROLL = 16;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// Where the pointer holds the chip, from its top-left corner.
const GRAB = { x: 18, y: 22 };

/** The chip that follows the pointer (and that the plan's landing reuses). */
export function createDragChip(label: string, thumbSrc: string | null): HTMLDivElement {
  const chip = document.createElement("div");
  chip.className = "pieces-drag-chip";
  chip.setAttribute("aria-hidden", "true");
  if (thumbSrc) {
    const img = document.createElement("img");
    img.src = thumbSrc;
    img.alt = "";
    chip.append(img);
  }
  const text = document.createElement("span");
  text.textContent = label;
  chip.append(text);
  return chip;
}

function viewportEdges() {
  const top = document.querySelector(".ds-topbar")?.getBoundingClientRect().bottom ?? 0;
  const tabbar = document.querySelector(".ds-tabbar");
  const tabTop = tabbar && getComputedStyle(tabbar).display !== "none" ? tabbar.getBoundingClientRect().top : window.innerHeight;
  return { top: Math.max(0, top), bottom: Math.min(window.innerHeight, tabTop) };
}

export function useInspoDrag(listRef: RefObject<HTMLElement | null>, options: Options) {
  const opts = useRef(options);
  opts.current = options;

  useEffect(() => {
    const list = listRef.current;
    if (!options.enabled || !list) return;

    let session: {
      key: string;
      tile: HTMLElement;
      chip: HTMLDivElement;
      point: { x: number; y: number };
      over: boolean;
      raf: number;
    } | null = null;
    let suppressClickUntil = 0;
    let detachGesture: (() => void) | null = null;

    const place = (chip: HTMLElement, x: number, y: number) => {
      chip.style.transform = `translate(${x - GRAB.x}px, ${y - GRAB.y}px)`;
    };
    const overAt = (x: number, y: number) =>
      !!document.elementFromPoint(x, y)?.closest("[data-inspo-drop]");

    const move = (x: number, y: number) => {
      if (!session) return;
      session.point = { x, y };
      place(session.chip, x, y);
      const over = overAt(x, y);
      if (over !== session.over) {
        session.over = over;
        opts.current.onOver(session.key, over);
      }
    };

    const autoScroll = () => {
      if (!session) return;
      const { top, bottom } = viewportEdges();
      const { y } = session.point;
      let v = 0;
      if (y < top + EDGE) v = -Math.ceil(MAX_SCROLL * Math.min(1, (top + EDGE - y) / EDGE));
      else if (y > bottom - EDGE) v = Math.ceil(MAX_SCROLL * Math.min(1, (y - bottom + EDGE) / EDGE));
      if (v) {
        const before = window.scrollY;
        window.scrollBy(0, v);
        if (window.scrollY !== before) move(session.point.x, session.point.y);
      }
      session.raf = requestAnimationFrame(autoScroll);
    };

    const start = (tile: HTMLElement, x: number, y: number) => {
      const key = tile.dataset.inspoKey;
      const source = key ? opts.current.sourceFor(key) : undefined;
      if (!key || !source || session) return false;
      const chip = createDragChip(source.label, source.thumbSrc);
      document.body.append(chip);
      place(chip, x, y);
      const media = tile.querySelector(".pieces-inspo__media")?.getBoundingClientRect();
      if (media && !opts.current.reducedMotion) {
        chip.animate(
          [
            { transform: `translate(${media.left}px, ${media.top}px) scale(0.9)`, opacity: 0.4 },
            { transform: `translate(${x - GRAB.x}px, ${y - GRAB.y}px)`, opacity: 1 },
          ],
          { duration: 140, easing: EASE },
        );
      }
      tile.dataset.lifted = "";
      document.documentElement.classList.add("pieces-dragging");
      session = { key, tile, chip, point: { x, y }, over: false, raf: 0 };
      opts.current.onStart(key);
      move(x, y);
      session.raf = requestAnimationFrame(autoScroll);
      return true;
    };

    // The chip goes home: dropped outside the plan, cancelled, or already planned.
    const flyBack = (chip: HTMLElement, tile: HTMLElement) => {
      const media = tile.isConnected ? tile.querySelector(".pieces-inspo__media")?.getBoundingClientRect() : null;
      if (!media || opts.current.reducedMotion) return chip.remove();
      const from = chip.getBoundingClientRect();
      chip
        .animate(
          [
            { transform: `translate(${from.left}px, ${from.top}px)`, opacity: 1 },
            { transform: `translate(${media.left}px, ${media.top}px)`, opacity: 0.2 },
          ],
          { duration: 220, easing: EASE, fill: "forwards" },
        )
        .finished.catch(() => undefined)
        .finally(() => chip.remove());
    };

    const finish = (cancel: boolean) => {
      if (!session) return;
      const { key, tile, chip, point, raf } = session;
      session = null;
      cancelAnimationFrame(raf);
      delete tile.dataset.lifted;
      document.documentElement.classList.remove("pieces-dragging");
      suppressClickUntil = performance.now() + 400;
      const accepted = !cancel && overAt(point.x, point.y) && opts.current.onDrop(key, chip.getBoundingClientRect());
      // The plan's landing starts from the same box on the next frame.
      if (accepted) requestAnimationFrame(() => chip.remove());
      else flyBack(chip, tile);
      opts.current.onEnd(key);
    };

    const tileFrom = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el || el.closest("button, [data-no-drag]")) return null;
      const tile = el.closest<HTMLElement>("[data-inspo-key]");
      return tile && list.contains(tile) ? tile : null;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.button !== 0 || session) return;
      const tile = tileFrom(event.target);
      if (!tile) return;
      const sx = event.clientX;
      const sy = event.clientY;
      let started = false;
      const onMove = (e: PointerEvent) => {
        if (!started && Math.hypot(e.clientX - sx, e.clientY - sy) > MOUSE_THRESHOLD) {
          started = start(tile, sx, sy);
        }
        if (started) {
          e.preventDefault();
          move(e.clientX, e.clientY);
        }
      };
      const onUp = () => {
        detach();
        if (started) finish(false);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || !started) return;
        e.preventDefault();
        detach();
        finish(true);
      };
      const detach = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("keydown", onKey);
        detachGesture = null;
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      window.addEventListener("keydown", onKey);
      detachGesture = detach;
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length > 1 || session) return;
      const tile = tileFrom(event.target);
      if (!tile) return;
      const first = event.touches[0];
      const s = { x: first.clientX, y: first.clientY };
      let point = s;
      let started = false;
      const timer = window.setTimeout(() => {
        started = start(tile, point.x, point.y);
        if (started) navigator.vibrate?.(8);
      }, LONG_PRESS_MS);
      const onMove = (e: TouchEvent) => {
        const t = e.touches[0];
        point = { x: t.clientX, y: t.clientY };
        if (!started) {
          if (Math.hypot(point.x - s.x, point.y - s.y) > TOUCH_SLOP) {
            window.clearTimeout(timer);
            detach();
          }
          return;
        }
        // Holding the page still while dragging (the listener is not passive).
        e.preventDefault();
        move(point.x, point.y);
      };
      const onEnd = (e: TouchEvent) => {
        window.clearTimeout(timer);
        detach();
        if (!started) return;
        e.preventDefault();
        finish(e.type === "touchcancel");
      };
      const detach = () => {
        list.removeEventListener("touchmove", onMove);
        list.removeEventListener("touchend", onEnd);
        list.removeEventListener("touchcancel", onEnd);
        detachGesture = null;
      };
      list.addEventListener("touchmove", onMove, { passive: false });
      list.addEventListener("touchend", onEnd);
      list.addEventListener("touchcancel", onEnd);
      detachGesture = () => {
        window.clearTimeout(timer);
        detach();
      };
    };

    // A drag ends without opening the glaze underneath; a long press doesn't open the context menu.
    const onClickCapture = (event: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onContextMenu = (event: Event) => {
      if (session) event.preventDefault();
    };
    const onNativeDragStart = (event: DragEvent) => {
      if (tileFrom(event.target)) event.preventDefault();
    };

    list.addEventListener("pointerdown", onPointerDown);
    list.addEventListener("touchstart", onTouchStart, { passive: true });
    list.addEventListener("click", onClickCapture, true);
    list.addEventListener("contextmenu", onContextMenu);
    list.addEventListener("dragstart", onNativeDragStart);
    return () => {
      list.removeEventListener("pointerdown", onPointerDown);
      list.removeEventListener("touchstart", onTouchStart);
      list.removeEventListener("click", onClickCapture, true);
      list.removeEventListener("contextmenu", onContextMenu);
      list.removeEventListener("dragstart", onNativeDragStart);
      detachGesture?.();
      if (session) {
        cancelAnimationFrame(session.raf);
        session.chip.remove();
        delete session.tile.dataset.lifted;
        document.documentElement.classList.remove("pieces-dragging");
        session = null;
      }
    };
  }, [listRef, options.enabled]);
}
