/**
 * Single-image fullscreen lightbox.
 *
 * A design-system dialog surface on a dark scrim: a slim bar (delete,
 * caption/counter, close) above the photo at full size, un-tinted. Dismisses
 * on ESC / backdrop click; focus is trapped and returned by DialogSurface.
 *
 * Optional `onPrev` / `onNext` make it a tiny prev/next gallery; the parent
 * keeps the index state and just feeds in the current `src`. Pass them only
 * when there are multiple photos to flip between. Arrow keys and horizontal
 * swipes flip too.
 *
 * Optional `onDelete` adds a two-tap confirm delete button in the top-left.
 * First tap turns the button into a "Delete?" button; second tap fires
 * `onDelete` and we expect the parent to advance/close. Changing photo or
 * closing cancels. This lives here so destructive photo actions happen where
 * the user can see the photo at full size, instead of via a tiny X on a 33%
 * thumbnail in the contact sheet.
 *
 * Not to be confused with `<PhotoGallery>`, which is a full inline gallery
 * with thumbnails and built-in state; use this when the page already has
 * its own gallery / paginator and only needs the fullscreen modal.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, DeleteIcon } from "@tatious/icons";
import { Button, DialogSurface, IconButton } from "@tatious/ui";

interface ImageLightboxProps {
  src: string | null | undefined;
  alt?: string;
  isOpen: boolean;
  onClose: () => void;
  /** When provided, shows a left chevron and binds ArrowLeft. */
  onPrev?: () => void;
  /** When provided, shows a right chevron and binds ArrowRight. */
  onNext?: () => void;
  /** When provided, shows a top-left trash button with two-tap confirm. */
  onDelete?: () => void;
  /** Optional caption shown in the bar (e.g. "3 / 7" counter). */
  footer?: ReactNode;
}

export function ImageLightbox({
  src,
  alt = "",
  isOpen,
  onClose,
  onPrev,
  onNext,
  onDelete,
  footer,
}: ImageLightboxProps) {
  // Two-tap confirm state for the delete affordance. Reset whenever the
  // lightbox closes or the user navigates to a different photo so the
  // confirm doesn't bleed across photos.
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setConfirmDelete(false);
  }, [src, isOpen]);

  // Horizontal swipe — same threshold and pattern as PhotoGallery so the
  // fullscreen gesture feels identical wherever it's used.
  const touchStartX = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) {
      if (diff > 0 && onNext) onNext();
      else if (diff < 0 && onPrev) onPrev();
    }
    touchStartX.current = null;
  };

  // Escape is handled by DialogSurface; arrows flip photos.
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      else if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onPrev, onNext]);

  return (
    <DialogSurface
      open={isOpen && !!src}
      onClose={onClose}
      ariaLabel={alt || "Photo"}
      size="xl"
      className="gl-lightbox"
      layerClassName="gl-lightbox-layer"
    >
      <div className="gl-lightbox__bar">
        {onDelete ? (
          <Button
            variant="danger-quiet"
            size="sm"
            onClick={() => {
              if (confirmDelete) {
                onDelete();
                setConfirmDelete(false);
              } else {
                setConfirmDelete(true);
              }
            }}
            aria-label={
              confirmDelete ? "Tap again to confirm delete" : "Delete photo"
            }
          >
            <DeleteIcon aria-hidden="true" />
            {confirmDelete ? "Delete?" : "Delete"}
          </Button>
        ) : null}
        {/* Polite, so flipping photos announces which one is showing. */}
        <span className="gl-lightbox__caption" aria-live="polite">
          {footer ?? alt}
        </span>
        <IconButton label="Close" variant="ghost" onClick={onClose}>
          <CloseIcon aria-hidden="true" />
        </IconButton>
      </div>

      <div
        className="gl-lightbox__stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {src ? <img src={src} alt={alt} /> : null}

        {onPrev && (
          <IconButton
            label="Previous"
            className="gl-lightbox__nav gl-lightbox__nav--prev"
            onClick={onPrev}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </IconButton>
        )}
        {onNext && (
          <IconButton
            label="Next"
            className="gl-lightbox__nav gl-lightbox__nav--next"
            onClick={onNext}
          >
            <ChevronRightIcon aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </DialogSurface>
  );
}
