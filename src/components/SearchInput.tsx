/**
 * Search field: the design system's text field with a leading magnifier.
 *
 * The visible label is `label`, else the `aria-label`, else the
 * `placeholder` (minus any trailing "…"); like every system field it rests
 * where the value goes while empty and moves up on focus. A placeholder that
 * became the label isn't repeated as a hint. Enter blurs the field to dismiss
 * the touch keyboard.
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { Field } from "@tatious/ui";
import { SearchIcon } from "@tatious/icons";

type SearchInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  /** Visible label inside the box; defaults to the aria-label or placeholder. */
  label?: ReactNode;
  hint?: ReactNode;
};

const trimEllipsis = (text: string) => text.replace(/\s*(\.\.\.|…)\s*$/, "");

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className = "", onKeyDown, label, hint, placeholder, ...props }, ref) => {
    const visibleLabel =
      label ??
      props["aria-label"] ??
      (placeholder ? trimEllipsis(placeholder) : "Search");
    const repeatsLabel =
      typeof visibleLabel === "string" &&
      !!placeholder &&
      trimEllipsis(placeholder) === visibleLabel;
    return (
      <Field
        label={visibleLabel}
        hint={hint}
        leading={<SearchIcon />}
        className={className}
        disabled={props.disabled}
      >
        <input
          ref={ref}
          type="text"
          enterKeyHint="search"
          {...props}
          placeholder={repeatsLabel ? undefined : placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Blur the input to dismiss touch keyboard
              e.currentTarget.blur();
            }
            onKeyDown?.(e);
          }}
        />
      </Field>
    );
  },
);

SearchInput.displayName = "SearchInput";
