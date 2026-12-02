/**
 * Standardized inline alert, on the design system's `Notice`.
 *
 * Pick a `variant` for tone: `error` (danger, announced as an alert),
 * `success`, or `info` (both announced politely as a status).
 */

import { type ReactNode } from "react";
import { Notice, type NoticeTone } from "@tatious/ui";

type AlertVariant = "error" | "success" | "info";

interface AlertProps {
  variant?: AlertVariant;
  children: ReactNode;
  className?: string;
  /** Optional bold first line. */
  title?: ReactNode;
  /** One optional action (e.g. a Retry button). */
  action?: ReactNode;
}

const TONE: Record<AlertVariant, NoticeTone> = {
  error: "danger",
  success: "success",
  info: "info",
};

export function Alert({
  variant = "error",
  children,
  className,
  title,
  action,
}: AlertProps) {
  return (
    <Notice tone={TONE[variant]} title={title} action={action} className={className}>
      {children}
    </Notice>
  );
}
