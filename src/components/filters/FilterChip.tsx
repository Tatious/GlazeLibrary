/**
 * Filter chips that never change size.
 *
 * `FilterChip` is the shared toggle `Chip` (choice A: field tint inside an ink
 * edge, ink tick) with the tick's room always reserved: off, the label sits
 * centred across that room; on, the tick shows in it. The edge stays one
 * hairline wide in both states (the second pixel of the "on" edge is an inset
 * shadow), so pressing a chip never moves it or its neighbours.
 *
 * `RemovableChip` names an active filter; pressing it removes the filter.
 */

import type { ReactNode } from "react";
import { CloseIcon } from "@tatious/icons";
import { Chip } from "@tatious/ui";

interface FilterChipProps {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function FilterChip({ pressed, onPressedChange, icon, children, className }: FilterChipProps) {
  return (
    <Chip
      pressed={pressed}
      onPressedChange={onPressedChange}
      className={["gl-chip", className].filter(Boolean).join(" ")}
    >
      <span className="gl-chip__label">
        {icon}
        {children}
      </span>
    </Chip>
  );
}

interface RemovableChipProps {
  /** What the filter shows, e.g. "Owned" or "Top: PC-45 Dark Green". */
  children: ReactNode;
  /** Plain text for the accessible name ("Remove filter: Owned"). */
  label: string;
  onRemove: () => void;
}

export function RemovableChip({ children, label, onRemove }: RemovableChipProps) {
  return (
    <button
      type="button"
      className="ds-chip gl-remove-chip"
      aria-label={`Remove filter: ${label}`}
      title={`Remove ${label}`}
      onClick={onRemove}
    >
      <span>{children}</span>
      <CloseIcon aria-hidden="true" size={16} />
    </button>
  );
}
