/**
 * `<Select>` — `<option>` children (matching the native `<select>` API)
 * rendered by the design system's `ChoiceSelect`: an anchored menu on
 * desktop, a bottom sheet on phones, a centred dialog on short screens and
 * touch tablets, with keyboard navigation and typeahead. With a `label` it is
 * the system's labelled picker (label inside the 64px box); without one it is
 * a compact trigger named by `ariaLabel`. Reach for `<Combobox>` when you need
 * thumbnails, multi-select, or richer rows.
 *
 * Search is off by default since the option lists here are short
 * (typically 5 numeric choices); pass `searchable` to opt back in.
 */

import { Children, isValidElement, type OptionHTMLAttributes, type ReactNode } from "react";
import { ChoiceSelect, type ChoiceOption } from "@tatious/ui";

type Tone = "sage" | "terracotta";

interface SelectProps {
  children: ReactNode;
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  /** Visible field label, inside the box. */
  label?: string;
  /** Falls back here when there is no `label`. */
  ariaLabel?: string;
  /** Same as `ariaLabel`, for callers using the native attribute name. */
  "aria-label"?: string;
  /** Shown in the trigger when nothing is selected. */
  placeholder?: string;
  /** Stretch the trigger to fill its container. */
  fullWidth?: boolean;
  /** Kept for compatibility; the system picker has one look. */
  tone?: Tone;
  /** Show a search input in the panel header. Default false. */
  searchable?: boolean;
  /** Extra (layout) classes for the field wrapper. */
  className?: string;
  /** DOM id for the trigger. */
  id?: string;
  /** Optional `<title>` tooltip on the wrapper. */
  title?: string;
  disabled?: boolean;
}

type OptionChildProps = OptionHTMLAttributes<HTMLOptionElement> & {
  children?: ReactNode;
};

// React renders mixed JSX children like `{n}×` as an array of nodes
// (`[2, "×"]`), so a naive `String(children)` would yield `"2,×"`. We
// flatten by joining string-coercible parts so the rendered label matches
// what the user wrote in source.
function childToText(node: ReactNode): string {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(childToText).join("");
  return String(node);
}

// Flatten `<option>` (and `<optgroup><option>...</optgroup>`) children
// into picker options; an optgroup's label becomes the option group.
function extractOptions(children: ReactNode, group?: string): ChoiceOption<string>[] {
  const items: ChoiceOption<string>[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<OptionChildProps & { label?: string }>(child)) return;
    if (child.type === "optgroup") {
      items.push(...extractOptions(child.props.children, child.props.label));
      return;
    }
    if (child.type === "option") {
      const props = child.props;
      const value = String(props.value ?? "");
      const label = childToText(props.children) || value;
      items.push({ value, label, disabled: props.disabled, group });
    }
  });
  return items;
}

export function Select({
  children,
  value,
  onChange,
  label,
  ariaLabel,
  "aria-label": nativeAriaLabel,
  placeholder = "Select…",
  fullWidth = false,
  tone: _tone,
  searchable = false,
  className,
  id,
  title,
  disabled,
}: SelectProps) {
  void _tone;
  const options = extractOptions(children);
  const name = ariaLabel ?? nativeAriaLabel ?? label ?? title ?? "Select";
  const selected = value && options.some((option) => option.value === value) ? value : null;
  return (
    <div
      title={title}
      className={`${fullWidth ? "w-full" : "inline-block"} ${className ?? ""}`.trim()}
    >
      <ChoiceSelect<string>
        id={id}
        label={label}
        ariaLabel={name}
        value={selected}
        options={options}
        placeholder={placeholder}
        searchable={searchable}
        disabled={disabled}
        onValueChange={(next) => onChange({ target: { value: next } })}
      />
    </div>
  );
}
