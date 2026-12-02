/**
 * `<PickerRow>` — the shared row chrome used inside `PickerSurface` lists,
 * drawn as the design system's listbox option: a quiet row that tints on
 * hover, a hairline for the keyboard cursor, and the selection slab (ink
 * fill, cream text) when selected. 48px tall, so it's a comfortable target.
 *
 * Keep this dumb on purpose — no selection state machine, no key handling.
 * Composition only. Selection logic stays in the consumer (Combobox owns its
 * activeKey cursor; AddToContainerModal mutates the server on click).
 */

import { type ReactNode, forwardRef } from "react";

export type PickerRowState = {
  /** Row matches the user's persistent selection (or "is added"). */
  isSelected?: boolean;
  /** Keyboard cursor / hover-active row (Combobox arrow-key navigation). */
  isActive?: boolean;
  /** Render fully muted + no pointer events. */
  isDisabled?: boolean;
};

export interface PickerRowProps extends PickerRowState {
  children: ReactNode;
  /** Click handler. Disabled rows ignore clicks. */
  onClick?: () => void;
  onMouseEnter?: () => void;
  className?: string;
  /** ARIA role: `option` (default, for listboxes) or `button` (action lists). */
  role?: "option" | "button";
  /** Stable DOM id for `aria-activedescendant`. */
  id?: string;
  /** Mirrors `aria-selected`. Defaults to `isSelected` when role is "option". */
  ariaSelected?: boolean;
}

export const PickerRow = forwardRef<HTMLButtonElement, PickerRowProps>(
  function PickerRow(
    {
      children,
      onClick,
      onMouseEnter,
      isSelected = false,
      isActive = false,
      isDisabled = false,
      className,
      role = "option",
      id,
      ariaSelected,
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        role={role}
        id={id}
        aria-selected={
          role === "option" ? (ariaSelected ?? isSelected) : undefined
        }
        aria-disabled={isDisabled || undefined}
        disabled={isDisabled}
        data-selected={isSelected || undefined}
        data-active={isActive || undefined}
        onClick={isDisabled ? undefined : onClick}
        onMouseEnter={isDisabled ? undefined : onMouseEnter}
        className={["ds-choice-option gl-picker-row", className ?? ""].join(" ").trim()}
      >
        <span className="gl-picker-row__content">{children}</span>
      </button>
    );
  },
);
