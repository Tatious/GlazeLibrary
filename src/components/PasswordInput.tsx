/**
 * Password field with a built-in show/hide toggle. Same look as `<Input>`:
 * pass `label` for the system's labelled field (the toggle sits in the
 * box's trailing slot); without it, a bare outlined box with the toggle
 * inside its right edge.
 */

import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Field, IconButton } from "@tatious/ui";
import { HideIcon, ShowIcon } from "@tatious/icons";
import type { FieldExtras } from "./Input";

type FocusTone = "sage" | "terracotta";
type Size = "sm" | "md";

interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type">,
    Omit<FieldExtras, "unit"> {
  tone?: FocusTone;
  inputSize?: Size;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  (
    { tone: _tone, inputSize = "md", className = "", label, hint, error, leading, ...props },
    ref,
  ) => {
    void _tone;
    const [visible, setVisible] = useState(false);
    const toggle = (
      <IconButton
        type="button"
        variant="ghost"
        size="sm"
        className="gl-password__toggle"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <HideIcon /> : <ShowIcon />}
      </IconButton>
    );
    if (label !== undefined && label !== null) {
      return (
        <Field
          label={label}
          hint={hint}
          error={error}
          leading={leading}
          unit={toggle}
          className={className}
          disabled={props.disabled}
        >
          <input ref={ref} type={visible ? "text" : "password"} {...props} />
        </Field>
      );
    }
    return (
      <div className={`gl-password ${className}`.trim()}>
        <input
          ref={ref}
          type={visible ? "text" : "password"}
          {...props}
          aria-invalid={error ? true : props["aria-invalid"]}
          className={`gl-input ${inputSize === "sm" ? "gl-input--sm" : ""}`.trim()}
        />
        {toggle}
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
