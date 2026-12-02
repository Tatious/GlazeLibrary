/**
 * How a new Glaze plan row arrives: it is brought into view, then the ink
 * chip (from where the drag let go, or lifted just above the row for the
 * button) settles onto the row and its offset lands to 0, like a pressed
 * button. The row then keeps the selection tint briefly. With reduced motion
 * the row simply fades in.
 */

import { createDragChip } from "./useInspoDrag";

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const TRAVEL_MS = 220;
const LIFT_MS = 120;
const PRESS_MS = 120;
const FADE_MS = 120;
const TINT_MS = 900;
// Fallback when the tint box can't be read: the chip settles a little larger than the row.
const PAD = 6;

/** Scrolls the least distance that shows the whole row between the top bar and the tab bar. */
function bringIntoView(row: HTMLElement) {
  const top = document.querySelector(".ds-topbar")?.getBoundingClientRect().bottom ?? 0;
  const tabbar = document.querySelector(".ds-tabbar");
  const bottom = tabbar && getComputedStyle(tabbar).display !== "none" ? tabbar.getBoundingClientRect().top : window.innerHeight;
  const r = row.getBoundingClientRect();
  const margin = 16;
  if (r.top < top + margin) window.scrollBy(0, r.top - top - margin);
  else if (r.bottom > bottom - margin) window.scrollBy(0, r.bottom - bottom + margin);
}

export function settlePlanRow(
  row: HTMLElement,
  { from, label, thumbSrc, reducedMotion }: { from: DOMRect | null; label: string; thumbSrc: string | null; reducedMotion: boolean },
): () => void {
  bringIntoView(row);
  if (reducedMotion) {
    const fade = row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "linear" });
    return () => fade.cancel();
  }

  const to = row.getBoundingClientRect();
  // The chip lands on the row's tint (its ::before, inset between the dividers), so the hand-over
  // from chip to tint keeps one box and one radius.
  const tint = getComputedStyle(row, "::before");
  const inset = (side: "top" | "right" | "bottom" | "left") => {
    const value = parseFloat(tint[side]);
    return Number.isFinite(value) ? value : -PAD;
  };
  const end = {
    x: to.left + inset("left"),
    y: to.top + inset("top"),
    w: to.width - inset("left") - inset("right"),
    h: to.height - inset("top") - inset("bottom"),
  };
  const start = from
    ? { x: from.left, y: from.top, w: from.width, h: from.height }
    : { x: end.x, y: end.y - 8, w: end.w, h: end.h };
  const chip = createDragChip(label, thumbSrc);
  chip.classList.add("pieces-drag-chip--settle");
  document.body.append(chip);
  row.style.visibility = "hidden";

  let cancelled = false;
  const finish = () => {
    row.style.visibility = "";
    chip.remove();
  };
  const travel = chip.animate(
    [
      { transform: `translate(${start.x}px, ${start.y}px)`, width: `${start.w}px`, height: `${start.h}px` },
      { transform: `translate(${end.x}px, ${end.y}px)`, width: `${end.w}px`, height: `${end.h}px` },
    ],
    { duration: from ? TRAVEL_MS : LIFT_MS, easing: EASE, fill: "forwards" },
  );
  let tintTimer = 0;
  travel.finished
    .then(() =>
      chip.animate(
        [
          { boxShadow: "var(--ds-shadow-control-hover)", translate: "0 0" },
          { boxShadow: "0 0 0 var(--ds-offset-color)", translate: "var(--ds-offset-hover) var(--ds-offset-hover)" },
        ],
        { duration: PRESS_MS, easing: "ease-out", fill: "forwards" },
      ).finished,
    )
    .then(() => {
      if (cancelled) return;
      row.style.visibility = "";
      row.dataset.fresh = "";
      tintTimer = window.setTimeout(() => delete row.dataset.fresh, TINT_MS);
      return chip.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "linear", fill: "forwards" }).finished;
    })
    .catch(() => undefined)
    .finally(finish);

  return () => {
    cancelled = true;
    window.clearTimeout(tintTimer);
    delete row.dataset.fresh;
    for (const a of chip.getAnimations()) a.cancel();
    finish();
  };
}
