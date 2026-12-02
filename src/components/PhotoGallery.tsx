/**
 * Photo Gallery Component
 * Swipeable photo gallery for combination detail view: the current photo on
 * a media stage, a thumbnail strip, and a fullscreen `ImageLightbox`.
 */

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeftIcon, ChevronRightIcon, ExpandIcon, ImageIcon } from "@tatious/icons";
import { IconButton } from "@tatious/ui";
import type { CombinationPhoto } from "../types/models";
import { springs } from "../config/animations";
import { prefixCdnUrl } from "../utils/glazeUtils";
import { ImageLightbox } from "./ImageLightbox";

interface PhotoGalleryProps {
  photos: CombinationPhoto[];
  combinationName: string;
}

export function PhotoGallery({ photos, combinationName }: PhotoGalleryProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % photos.length);
  }, [photos.length]);

  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length);
  }, [photos.length]);

  // Touch handlers for swipe
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart(e.touches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStart === null) return;

    const touchEnd = e.changedTouches[0].clientX;
    const diff = touchStart - touchEnd;

    if (Math.abs(diff) > 50) {
      if (diff > 0) {
        goToNext();
      } else {
        goToPrevious();
      }
    }

    setTouchStart(null);
  };

  if (photos.length === 0) {
    return (
      <div className="gl-photo-empty">
        <ImageIcon aria-hidden="true" />
        <p className="gl-photo-caption">No photos available</p>
      </div>
    );
  }

  const currentPhoto = photos[currentIndex];
  const currentAlt = `${combinationName} - Photo ${currentIndex + 1}`;
  const many = photos.length > 1;

  return (
    <>
      <div className="grid gap-3">
        {/* Main Image */}
        <div
          className="gl-photo-stage compact:max-h-[40vh] compact:max-w-[40vh] short:max-h-[55vh] short:max-w-[55vh] mx-auto medium:mx-0 w-full"
          onClick={() => setIsFullscreen(true)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.img
              key={currentIndex}
              src={prefixCdnUrl(currentPhoto.url)}
              alt={currentAlt}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={springs.gentle}
            />
          </AnimatePresence>

          {/* Navigation arrows (pointer screens; phones swipe) */}
          {many && (
            <>
              <IconButton
                label="Previous photo"
                size="sm"
                className="gl-photo-stage__nav gl-photo-stage__nav--prev hidden medium:inline-flex"
                onClick={(e) => {
                  e.stopPropagation();
                  goToPrevious();
                }}
              >
                <ChevronLeftIcon aria-hidden="true" />
              </IconButton>
              <IconButton
                label="Next photo"
                size="sm"
                className="gl-photo-stage__nav gl-photo-stage__nav--next hidden medium:inline-flex"
                onClick={(e) => {
                  e.stopPropagation();
                  goToNext();
                }}
              >
                <ChevronRightIcon aria-hidden="true" />
              </IconButton>
              <span className="gl-photo-label gl-photo-label--bottom">
                {currentIndex + 1} / {photos.length}
              </span>
            </>
          )}

          <IconButton
            label="View full size"
            size="sm"
            className="gl-photo-stage__expand"
            onClick={(e) => {
              e.stopPropagation();
              setIsFullscreen(true);
            }}
          >
            <ExpandIcon aria-hidden="true" />
          </IconButton>
        </div>

        {/* Thumbnails */}
        {many && (
          <div className="gl-thumbs compact:max-w-[40vh] mx-auto medium:mx-0 w-full">
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                className="gl-thumb"
                aria-current={index === currentIndex}
                aria-label={`Show photo ${index + 1}`}
                onClick={() => setCurrentIndex(index)}
              >
                <img src={prefixCdnUrl(photo.url)} alt="" />
              </button>
            ))}
          </div>
        )}

        <p className="gl-photo-caption text-center medium:text-left">
          {photos.length} photo{photos.length !== 1 ? "s" : ""} available
        </p>
      </div>

      <ImageLightbox
        isOpen={isFullscreen}
        onClose={() => setIsFullscreen(false)}
        src={prefixCdnUrl(currentPhoto.url)}
        alt={currentAlt}
        onPrev={many ? goToPrevious : undefined}
        onNext={many ? goToNext : undefined}
        footer={many ? `${currentIndex + 1} / ${photos.length}` : undefined}
      />
    </>
  );
}
