/**
 * Catalog filters behind one "Filters" button (with a count of the filters
 * narrowing the results): a side sheet on wide screens (`task`), the
 * bottom sheet on phones, holding the page's facets. Changes apply live; the
 * footer resets them or closes with the result count ("Show 42 glazes").
 */

import { useId, useRef, useState, type ReactNode } from "react";
import type { DialogTier } from "@tatious/ui";
import { FilterIcon } from "@tatious/icons";
import {
  Button,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
} from "@tatious/ui";

interface FiltersSheetProps {
  /** Filters narrowing the results (search excluded). */
  activeCount: number;
  /** The footer's close button, e.g. "Show 42 glazes". */
  showLabel: string;
  onReset: () => void;
  children: ReactNode;
  tier?: DialogTier;
  size?: "md" | "lg";
  className?: string;
}

export function FiltersSheet({ activeCount, showLabel, onReset, children, tier = "form", size = "md", className }: FiltersSheetProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = () => setOpen(false);

  return (
    <>
      <Button
        ref={triggerRef}
        variant="secondary"
        size={size}
        className={className}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FilterIcon aria-hidden="true" />
        Filters
        {activeCount > 0 && (
          <span className="gl-filters-badge">
            <span className="ds-visually-hidden">, </span>
            {activeCount}
            <span className="ds-visually-hidden"> on</span>
          </span>
        )}
      </Button>

      <DialogSurface
        open={open}
        onClose={close}
        tier={tier}
        ariaLabelledBy={titleId}
        returnFocusRef={triggerRef}
      >
        <DialogHeader title="Filters" titleId={titleId} onClose={close} />
        <DialogBody>
          <div className="gl-filters-sheet">{children}</div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onReset}>
            Reset
          </Button>
          <Button onClick={close}>{showLabel}</Button>
        </DialogFooter>
      </DialogSurface>
    </>
  );
}
