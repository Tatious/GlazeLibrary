/**
 * Pagination control: prev / "N of M" / next.
 *
 * Used wherever the page shows one entry from a series at a time
 * (CombinationDetailPage entry viewer, GlazeDetailPage Community Results).
 * Renders nothing when there's only one item, so callers can drop it in
 * unconditionally.
 */

import { IconButton } from "@tatious/ui";
import { ChevronLeftIcon, ChevronRightIcon } from "@tatious/icons";

interface EntryPaginatorProps {
  currentIndex: number;
  total: number;
  /** Singular label, e.g. "Entry" or "Result". */
  label: string;
  onPrev: () => void;
  onNext: () => void;
}

export function EntryPaginator({
  currentIndex,
  total,
  label,
  onPrev,
  onNext,
}: EntryPaginatorProps) {
  if (total <= 1) return null;
  return (
    <div className="gl-paginator" role="group" aria-label={`${label} navigation`}>
      <IconButton
        type="button"
        size="sm"
        onClick={onPrev}
        label={`Previous ${label.toLowerCase()}`}
      >
        <ChevronLeftIcon />
      </IconButton>
      <span className="gl-paginator__label" aria-live="polite">
        {label} {currentIndex + 1} of {total}
      </span>
      <IconButton
        type="button"
        size="sm"
        onClick={onNext}
        label={`Next ${label.toLowerCase()}`}
      >
        <ChevronRightIcon />
      </IconButton>
    </div>
  );
}
