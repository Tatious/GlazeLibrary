/**
 * Standard "nothing here yet" state, on the design system's `EmptyState`:
 * quiet text plus one action, with the area's line icon above it.
 *
 * Used on Pieces / Uploads / Collections empty list pages and on profile
 * sections so the empty state always looks the same.
 */

import { type ReactNode } from "react";
import { EmptyState as DsEmptyState } from "@tatious/ui";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** `card` sets the state in a bordered inset; `bare` leaves it on the page. */
  variant?: "card" | "bare";
  /** Vertical padding. `compact` is for states nested inside another
      panel or card that already owns its own padding. */
  pad?: "lg" | "compact";
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = "card",
  pad = "lg",
}: EmptyStateProps) {
  const classes = [
    "gl-empty",
    variant === "card" ? "gl-empty--card ds-inset" : "",
    pad === "compact" ? "gl-empty--compact" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      {icon ? (
        <span className="gl-empty__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <DsEmptyState centered title={title} description={description} action={action} />
    </div>
  );
}
