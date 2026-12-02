/**
 * Drag-to-reorder image slot picker used by the upload form.
 *
 * Owns no business logic — the parent keeps the `slots` state and decides
 * how to turn it into a `slotOrder` payload (see `uploadsApi.ts`). This
 * component only handles:
 *   - rendering each slot's thumbnail + remove button + "Cover" badge on slot 0
 *   - pointer-event based drag-and-drop to reorder (works on mouse + touch;
 *     touch uses a 350ms long-press to enter drag mode so a normal tap or
 *     scroll attempt is unaffected)
 *   - a "Make cover" button on every photo after the first, and ← → on a
 *     focused photo, so the order never depends on dragging
 *   - the "Add more" tile that opens a file picker
 *   - an optional secondary grid of fired-stage piece photos that the user
 *     can toggle into the main slot list
 *
 * Keeping it dumb means UploadCombinationPage stays in control of edit mode,
 * URL params, validation, and submission — the picker just edits a list.
 */

import { useEffect, useRef, useState } from "react";
import { prefixCdnUrl } from "../utils/glazeUtils";
import { randomId } from "../utils/randomId";
import { AddPhotoIcon, CheckIcon, RemoveIcon } from "@tatious/icons";
import { Button, IconButton } from "@tatious/ui";

// Long-press duration before a touch begins a reorder (matches iOS).
const TOUCH_LONG_PRESS_MS = 350;
// Movement that cancels a pending long-press — user was trying to scroll.
const LONG_PRESS_CANCEL_PX = 8;

export type PhotoSlot = {
  id: string;
  previewUrl: string;
  file?: File;
  existingUrl?: string;
};

interface SlotImagePickerProps {
  slots: PhotoSlot[];
  onSlotsChange: (next: PhotoSlot[] | ((prev: PhotoSlot[]) => PhotoSlot[])) => void;
  /** Hard cap on slot count. Defaults to 10. */
  maxSlots?: number;
  /** Pushed up to the parent so it can show an Alert. */
  onError?: (message: string) => void;
  /** Optional set of piece photos the user can pull into a slot. */
  pieceFiredPhotos?: string[];
  /** The piece those photos come from, named over them. */
  pieceName?: string;
}

export function SlotImagePicker({
  slots,
  onSlotsChange,
  maxSlots = 10,
  onError,
  pieceFiredPhotos = [],
  pieceName,
}: SlotImagePickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragFromIndex, setDragFromIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // DOM refs for elementFromPoint hit-testing during a drag.
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Mirror of `dragOverIndex` for the document pointerup closure.
  const dragOverIndexRef = useRef<number | null>(null);
  useEffect(() => {
    dragOverIndexRef.current = dragOverIndex;
  }, [dragOverIndex]);

  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const addFiles = (files: File[]) => {
    files.forEach((file) => {
      const id = randomId();
      onSlotsChange((prev) => [...prev, { id, previewUrl: "", file }]);
      const reader = new FileReader();
      reader.onloadend = () =>
        onSlotsChange((prev) =>
          prev.map((s) =>
            s.id === id ? { ...s, previewUrl: reader.result as string } : s,
          ),
        );
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        onError?.("Choose image files only.");
        return;
      }
    }
    if (slots.length + files.length > maxSlots) {
      onError?.(`A result holds up to ${maxSlots} photos.`);
      return;
    }
    addFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeSlot = (id: string) =>
    onSlotsChange((prev) => prev.filter((s) => s.id !== id));

  const moveSlot = (from: number, to: number) =>
    onSlotsChange((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });

  // Moves from the keyboard or "Make cover" keep focus on the moved photo
  // and say where it went.
  const [moveMessage, setMoveMessage] = useState("");
  const pendingFocusRef = useRef<number | null>(null);
  const moveAndFocus = (from: number, to: number) => {
    if (to < 0 || to >= slots.length || from === to) return;
    moveSlot(from, to);
    pendingFocusRef.current = to;
    setMoveMessage(`Photo moved to ${to + 1} of ${slots.length}${to === 0 ? ", cover" : ""}`);
  };
  useEffect(() => {
    const index = pendingFocusRef.current;
    if (index === null) return;
    pendingFocusRef.current = null;
    slotRefs.current[index]?.focus();
  }, [slots]);

  const togglePiecePhoto = (url: string) =>
    onSlotsChange((prev) => {
      const exists = prev.some((s) => s.existingUrl === url);
      if (exists) return prev.filter((s) => s.existingUrl !== url);
      if (prev.length >= maxSlots) return prev;
      return [
        ...prev,
        { id: randomId(), previewUrl: url, existingUrl: url },
      ];
    });

  // Enter drag mode — fires after long-press for touch, immediately for mouse.
  const startDrag = (index: number) => {
    setDragFromIndex(index);
    setDragOverIndex(null);
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      try {
        navigator.vibrate(20);
      } catch {
        // best-effort haptic
      }
    }
  };

  // Document-level listeners during drag so the pointer can leave the slot.
  useEffect(() => {
    if (dragFromIndex === null) return;

    const findSlotIndexAt = (clientX: number, clientY: number) => {
      const el = document.elementFromPoint(clientX, clientY);
      if (!el) return null;
      const idx = slotRefs.current.findIndex(
        (s) => s !== null && (s === el || s.contains(el)),
      );
      return idx >= 0 ? idx : null;
    };

    const onPointerMove = (e: PointerEvent) => {
      const next = findSlotIndexAt(e.clientX, e.clientY);
      setDragOverIndex(next);
    };

    const onPointerEnd = () => {
      const from = dragFromIndex;
      const to = dragOverIndexRef.current;
      if (from !== null && to !== null && from !== to) {
        moveSlot(from, to);
      }
      setDragFromIndex(null);
      setDragOverIndex(null);
      pointerStartRef.current = null;
    };

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerEnd);
    document.addEventListener("pointercancel", onPointerEnd);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerEnd);
      document.removeEventListener("pointercancel", onPointerEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragFromIndex]);

  useEffect(() => () => clearLongPress(), []);

  const handleSlotPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    index: number,
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // Let the Close button (or any interactive child) handle its own press.
    const target = e.target as HTMLElement;
    if (target.closest("[data-slot-action]")) return;

    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
    };

    if (e.pointerType === "touch") {
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        startDrag(index);
      }, TOUCH_LONG_PRESS_MS);
    } else {
      // preventDefault avoids text selection while dragging.
      e.preventDefault();
      startDrag(index);
    }
  };

  // Cancel a pending long-press if the touch moves too far (user is scrolling).
  const handleSlotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current === null) return;
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    if (dx > LONG_PRESS_CANCEL_PX || dy > LONG_PRESS_CANCEL_PX) {
      clearLongPress();
      pointerStartRef.current = null;
    }
  };

  const handleSlotPointerEnd = () => {
    clearLongPress();
  };

  const draggable = slots.length > 1;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Photo grid — slots reorderable on mouse and touch. */}
      <div className="gl-slots">
        {slots.map((slot, index) => (
          <div
            key={slot.id}
            ref={(el) => {
              slotRefs.current[index] = el;
            }}
            // touch-action: none so a long-press drag isn't hijacked by browser scroll.
            style={draggable ? { touchAction: "none" } : undefined}
            className={[
              "gl-thumb gl-slot",
              draggable ? "gl-slot--draggable" : "",
              dragFromIndex === index ? "is-dragging" : "",
              dragOverIndex === index && dragFromIndex !== index ? "is-over" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            tabIndex={0}
            role="group"
            aria-label={`Photo ${index + 1} of ${slots.length}${index === 0 ? ", cover" : ""}`}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                moveAndFocus(index, index - 1);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                moveAndFocus(index, index + 1);
              }
            }}
            onPointerDown={(e) => handleSlotPointerDown(e, index)}
            onPointerMove={handleSlotPointerMove}
            onPointerUp={handleSlotPointerEnd}
            onPointerCancel={handleSlotPointerEnd}
          >
            <img
              src={slot.file ? slot.previewUrl : prefixCdnUrl(slot.previewUrl)}
              alt=""
            />
            {index === 0 ? (
              <span className="gl-photo-label gl-photo-label--corner">Cover</span>
            ) : (
              <Button
                data-slot-action
                variant="secondary"
                size="sm"
                className="gl-slot__cover"
                onClick={() => moveAndFocus(index, 0)}
              >
                Make cover
              </Button>
            )}
            <IconButton
              data-slot-action
              size="sm"
              label={`Remove photo ${index + 1}`}
              className="gl-slot__remove"
              onClick={() => removeSlot(slot.id)}
            >
              <RemoveIcon aria-hidden="true" />
            </IconButton>
          </div>
        ))}

        {/* Add-more tile: a dashed drop target */}
        {slots.length < maxSlots && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="gl-dropzone"
          >
            <AddPhotoIcon aria-hidden="true" />
            <span>{slots.length === 0 ? "Add photos" : "Add more"}</span>
          </button>
        )}
      </div>

      <span className="ds-visually-hidden" aria-live="polite">{moveMessage}</span>

      {/* Pick from fired piece photos */}
      {pieceFiredPhotos.length > 0 && (
        <>
          <p className="gl-slots__subhead">{pieceName ? `From ${pieceName}` : "From your fired piece"}</p>
          <div className="gl-slots">
            {pieceFiredPhotos.map((url, index) => {
              const isInSlots = slots.some((s) => s.existingUrl === url);
              return (
                <button
                  key={url}
                  type="button"
                  onClick={() => togglePiecePhoto(url)}
                  className="gl-thumb"
                  aria-pressed={isInSlots}
                  aria-label={`Fired piece photo ${index + 1}`}
                >
                  <img src={prefixCdnUrl(url)} alt="" />
                  <span
                    className={`gl-select-mark${isInSlots ? " is-selected" : ""}`}
                    aria-hidden="true"
                  >
                    {isInSlots ? <CheckIcon /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
