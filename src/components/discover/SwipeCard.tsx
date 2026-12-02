/**
 * Tinder-style swipe card used by DiscoverPage.
 *
 * Owns: drag motion, rotation/opacity transforms, swipe-direction detection,
 * the "PICK" / "PASS" overlay visibility.
 *
 * Does NOT own: the deck, the seed, the like list — those stay on the page.
 */

import { useRef } from "react";
import {
  motion,
  PanInfo,
  useDragControls,
  useMotionValue,
  useTransform,
} from "framer-motion";
import { MediaLabel } from "@tatious/ui";
import type { Glaze, GlazeCombination } from "../../types/models";
import { comboName, comboOverLine, topLayer } from "../../lib/comboLayers";
import {
  getCombinationImage,
  getPrimaryImage,
} from "../../utils/glazeUtils";

export type DiscoverItem =
  | { type: "glaze"; data: Glaze }
  | { type: "combination"; data: GlazeCombination };

const SWIPE_THRESHOLD = 100;

interface SwipeCardProps {
  item: DiscoverItem;
  onSwipe: (direction: "left" | "right") => void;
}

export function SwipeCard({ item, onSwipe }: SwipeCardProps) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-25, 25]);
  const opacity = useTransform(
    x,
    [-200, -100, 0, 100, 200],
    [0.5, 1, 1, 1, 0.5],
  );
  const dragControls = useDragControls();
  const isDraggingRef = useRef(false);

  // Indicator overlays
  const likeOpacity = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const nopeOpacity = useTransform(x, [-SWIPE_THRESHOLD, 0], [1, 0]);

  const handleDragStart = () => {
    isDraggingRef.current = true;
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    isDraggingRef.current = false;
    // Only trigger swipe if horizontal movement is dominant
    const absX = Math.abs(info.offset.x);
    const absY = Math.abs(info.offset.y);

    if (absX > absY * 1.5) {
      if (info.offset.x > SWIPE_THRESHOLD) {
        onSwipe("right");
      } else if (info.offset.x < -SWIPE_THRESHOLD) {
        onSwipe("left");
      }
    }
  };

  const imageUrl =
    item.type === "glaze"
      ? getPrimaryImage(item.data)
      : getCombinationImage(item.data);

  // Combinations may have no displayName of their own; name them by their layers.
  const title =
    item.type === "glaze" ? item.data.displayName : (topLayer(item.data)?.displayName ?? comboName(item.data));
  const typeLabel = item.type === "glaze" ? "Glaze" : "Combo";

  const subtitle =
    item.type === "glaze"
      ? `${item.data.brand} ${item.data.series}`
      : comboOverLine(item.data);

  return (
    <motion.div
      className="gl-swipe"
      style={{ x, rotate, opacity, touchAction: "pan-y" }}
      drag="x"
      dragControls={dragControls}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      dragDirectionLock
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      whileDrag={{ cursor: "grabbing" }}
    >
      <article className="gl-swipe__card" aria-label={`${typeLabel}: ${title}, ${subtitle}`}>
        <div className="gl-swipe__media">
          {imageUrl ? (
            <img src={imageUrl} alt={`${title} ${subtitle}`} draggable={false} />
          ) : (
            <div className="gl-swipe__empty">No image</div>
          )}

          {/* Swipe stamps: printed labels, the photo itself stays untinted. */}
          <motion.span
            className="gl-swipe__stamp gl-swipe__stamp--pick"
            style={{ opacity: likeOpacity }}
            aria-hidden="true"
          >
            Pick
          </motion.span>
          <motion.span
            className="gl-swipe__stamp gl-swipe__stamp--pass"
            style={{ opacity: nopeOpacity }}
            aria-hidden="true"
          >
            Pass
          </motion.span>

          <MediaLabel>{typeLabel}</MediaLabel>
        </div>

        <div className="gl-swipe__info">
          <h2 className="gl-swipe__title">{title}</h2>
          <p className="gl-swipe__subtitle">{subtitle}</p>
        </div>
      </article>
    </motion.div>
  );
}
