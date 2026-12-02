/**
 * Shared form input primitives, on the design system's field.
 *
 * `<Input>` — text input (any HTML input type, not just text).
 * `<Textarea>` — textarea.
 *
 * Pass `label` for the system's labelled field: the label sits inside the
 * box (resting where the value goes while empty, moving up on focus or once
 * filled), with optional `hint`, `error`, `unit`, and `leading` icon. Without
 * `label` the control renders as a bare outlined box for callers that
 * label it themselves (`<label htmlFor>` or `aria-label`).
 *
 * `tone` is kept for compatibility; focus is always the system's ink keyline.
 * `inputSize="sm"` gives a 40px bare box (48px by default).
 */

import {
  forwardRef,
  useEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
} from "react";
import { Field } from "@tatious/ui";

type FocusTone = "sage" | "terracotta";
type Size = "sm" | "md";

/** Labelled-field extras; only used when `label` is set. */
export interface FieldExtras {
  /** Renders the system field with the label inside the box. */
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  unit?: ReactNode;
  leading?: ReactNode;
}

// `autoFocus` on iOS Safari scrolls the document to bring the input into
// view — which inside a modal/sheet drags the page underneath. We swap
// the native attribute for an effect that calls `focus({ preventScroll:
// true })` so the input gets focus without the viewport jumping. The
// caller still uses `autoFocus` on the JSX; we intercept it here.
function useAutoFocusNoScroll(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean | undefined,
) {
  useEffect(() => {
    if (!enabled) return;
    // Defer one frame so the modal/sheet has settled into its open state
    // before we steal focus — otherwise iOS sometimes still scrolls.
    const id = requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}

function assignRef<T>(ref: React.ForwardedRef<T>, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

function bareClass(size: Size, className: string) {
  return `gl-input ${size === "sm" ? "gl-input--sm" : ""} ${className}`.replace(/\s+/g, " ").trim();
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldExtras {
  tone?: FocusTone;
  inputSize?: Size;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      tone: _tone,
      inputSize = "md",
      className = "",
      type = "text",
      autoFocus,
      label,
      hint,
      error,
      unit,
      leading,
      ...props
    },
    ref,
  ) => {
    void _tone;
    const innerRef = useRef<HTMLInputElement | null>(null);
    useAutoFocusNoScroll(innerRef, autoFocus);
    const setRef = (node: HTMLInputElement | null) => {
      innerRef.current = node;
      assignRef(ref, node);
    };
    if (label !== undefined && label !== null) {
      return (
        <Field
          label={label}
          hint={hint}
          error={error}
          unit={unit}
          leading={leading}
          className={className}
          disabled={props.disabled}
        >
          <input ref={setRef} type={type} {...props} />
        </Field>
      );
    }
    return (
      <input
        ref={setRef}
        type={type}
        {...props}
        aria-invalid={error ? true : props["aria-invalid"]}
        className={bareClass(inputSize, className)}
      />
    );
  },
);
Input.displayName = "Input";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldExtras {
  tone?: FocusTone;
  inputSize?: Size;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      tone: _tone,
      inputSize = "md",
      className = "",
      autoFocus,
      label,
      hint,
      error,
      unit: _unit,
      leading,
      rows = 3,
      ...props
    },
    ref,
  ) => {
    void _tone;
    void _unit;
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    useAutoFocusNoScroll(innerRef, autoFocus);
    const setRef = (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      assignRef(ref, node);
    };
    if (label !== undefined && label !== null) {
      return (
        <Field
          label={label}
          hint={hint}
          error={error}
          leading={leading}
          className={className}
          disabled={props.disabled}
        >
          <textarea ref={setRef} rows={rows} {...props} />
        </Field>
      );
    }
    return (
      <textarea
        ref={setRef}
        rows={rows}
        {...props}
        aria-invalid={error ? true : props["aria-invalid"]}
        className={bareClass(inputSize, className)}
      />
    );
  },
);
Textarea.displayName = "Textarea";
