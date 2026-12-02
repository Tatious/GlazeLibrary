/**
 * Standardized back control, in the design system's back grammar (B2): the title's kicker,
 * a quiet "‹ Parent" caption above the title, named "Back to {label}".
 *
 *   <BackButton to="/pieces" label="Pieces" />          // "‹ Pieces" link to the parent
 *   <BackButton to={-1} label="Pieces" />                // browser back, still naming the parent
 *
 * Prefer PageHeader's `back` prop, which places the kicker on the rail above the title.
 * `iconOnly` is kept for old callers; every way back is the same kicker now.
 */

import { Link, useNavigate } from "react-router-dom";
import { ChevronLeftIcon } from "@tatious/icons";

interface BackButtonProps {
  /** Router path string, or `-1` for `navigate(-1)`. */
  to: string | -1;
  label: string;
  /** @deprecated Every way back is the "‹ Parent" kicker; this no longer hides the text. */
  iconOnly?: boolean;
  className?: string;
}

export function BackButton({ to, label, className = "" }: BackButtonProps) {
  const navigate = useNavigate();
  const classes = `ds-back-link ${className}`.trim();
  const name = `Back to ${label}`;
  const content = (
    <>
      <ChevronLeftIcon aria-hidden="true" />
      <span>{label}</span>
    </>
  );

  if (to === -1) {
    return (
      <button type="button" onClick={() => navigate(-1)} aria-label={name} title={name} className={classes}>
        {content}
      </button>
    );
  }

  return (
    <Link to={to} aria-label={name} title={name} className={classes}>
      {content}
    </Link>
  );
}
