/**
 * `<PickerPanelBody>` — the standard three-row layout (header / scrollable
 * body / footer) for simple `<PickerSurface>` dialogs and sheets.
 *
 * The wrapper fills its surface (`height: 100%`) so a stable-height sheet
 * gets a real overflow area for the body. For ordinary dialogs prefer the
 * design system's `DialogHeader` / `DialogBody` / `DialogFooter` (see
 * `<Modal>`).
 *
 * `<Combobox>` intentionally does NOT use this: its panel body has
 * listbox semantics (`role="listbox"` on the scroll container, sticky
 * group headers, a search-in-header row, a multi-select footer) that
 * don't map cleanly onto these generic slots.
 */

import type { ReactNode } from "react";

interface PickerPanelBodyProps {
  /** Sticky top region: title row, etc. */
  header?: ReactNode;
  /** Sticky bottom region: action buttons. */
  footer?: ReactNode;
  /** Main scrollable content. */
  children: ReactNode;
  /** Padding for the scrollable body. Defaults to `px-6 py-4`. */
  bodyPadding?: string;
}

export function PickerPanelBody({
  header,
  footer,
  children,
  bodyPadding = "px-6 py-4",
}: PickerPanelBodyProps) {
  return (
    <div className="gl-picker-body">
      {header && <div className="flex-shrink-0">{header}</div>}
      <div className={`gl-picker-body__scroll ${bodyPadding}`}>{children}</div>
      {footer && <div className="gl-picker-body__footer">{footer}</div>}
    </div>
  );
}
