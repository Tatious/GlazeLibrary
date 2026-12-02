/**
 * Reusable modal/dialog wrapper, on the design system's `DialogSurface`
 * (form tier): a centred dialog on wide screens, a bottom sheet on phones
 * and short screens, with focus trap, Escape, and focus return.
 *
 * `ConfirmAction` covers destructive confirmations. Use Modal directly when
 * you need a form dialog with custom body / footer.
 */

import { useId, type ReactNode } from "react";
import {
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogSurface,
} from "@tatious/ui";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Actions, right-aligned with the primary last (stacked on phones). */
  footer?: ReactNode;
  /** Constrains the dialog width. */
  size?: "sm" | "md" | "lg";
  /** If false, backdrop tap / Esc won't dismiss and the close button is
   *  hidden. Use for pending-state confirms where the user shouldn't
   *  accidentally bail. */
  closeOnBackdrop?: boolean;
}

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = "sm",
  closeOnBackdrop = true,
}: ModalProps) {
  const titleId = useId();
  return (
    <DialogSurface
      open={isOpen}
      onClose={onClose}
      tier="form"
      size={size === "sm" ? "sm" : "md"}
      ariaLabelledBy={title ? titleId : undefined}
      ariaLabel={title ? undefined : "Dialog"}
      closeOnBackdrop={closeOnBackdrop}
      closeOnEscape={closeOnBackdrop}
    >
      {title ? (
        <DialogHeader
          title={title}
          titleId={titleId}
          onClose={closeOnBackdrop ? onClose : undefined}
        />
      ) : null}
      <DialogBody>{children}</DialogBody>
      {footer ? <DialogFooter>{footer}</DialogFooter> : null}
    </DialogSurface>
  );
}
