/**
 * Shared `<Checkbox>` primitive: a native checkbox in the design system's
 * `.ds-check` style (ink outline, selection fill and check when on).
 *
 * The native input stays in the tree, so keyboard, screen reader,
 * label-click, and form submission behavior are all stock.
 *
 * Usage:
 *   <Checkbox checked={x} onChange={(e) => setX(e.target.checked)} label="…" />
 *
 * For a bare control without an attached label (e.g. a list-row select
 * affordance), pass `label={null}` and an `aria-label`.
 */

import type { InputHTMLAttributes, ReactNode } from "react";

type Size = "sm" | "md";

interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> {
  /** Visible label rendered after the box. Pass `null` for control-only. */
  label?: ReactNode;
  /** `md` (default, 20px) or `sm` (16px). */
  size?: Size;
}

export function Checkbox({
  label,
  size = "md",
  checked,
  className = "",
  ...inputProps
}: CheckboxProps) {
  return (
    <label
      className={`gl-checkbox ${size === "sm" ? "gl-checkbox--sm" : ""} ${className}`.trim()}
    >
      <input
        {...inputProps}
        type="checkbox"
        checked={checked}
        className="ds-check"
      />
      {label !== null && label !== undefined && <span>{label}</span>}
    </label>
  );
}
