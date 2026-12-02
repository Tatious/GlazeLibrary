/**
 * App button API, rendered by the design system's `Button` / `IconButton`.
 *
 * Variants map onto the system's set:
 * - primary   → primary (one per area)
 * - secondary → secondary
 * - ghost     → ghost
 * - chip      → the system's toggle chip (`Chip`): flat until on, then the slab with a tick
 * - nav       → ghost; `active` sets `aria-pressed`
 * - icon      → ghost icon button
 *
 * `color="danger"` gives the quiet in-page destructive style (`danger-quiet`);
 * the other legacy colours follow the theme. Press and hover motion come from
 * the system's ink offset, not scale effects.
 */

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import {
  Button as DsButton,
  Chip,
  IconButton as DsIconButton,
  type ButtonVariant as DsButtonVariant,
} from "@tatious/ui";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "chip"
  | "icon"
  | "nav";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonColor =
  | "default"
  | "moss"
  | "sage"
  | "terracotta"
  | "butter"
  | "danger";

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color" | "children"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  color?: ButtonColor;
  active?: boolean;
  children?: ReactNode;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

function dsVariant(variant: ButtonVariant, color: ButtonColor): DsButtonVariant {
  if (color === "danger") return "danger-quiet";
  if (variant === "primary") return "primary";
  if (variant === "secondary" || variant === "chip") return "secondary";
  return "ghost";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "secondary",
      size = "md",
      color = "default",
      active = false,
      children,
      leftIcon,
      rightIcon,
      ...props
    },
    ref,
  ) => {
    if (variant === "icon") {
      const label = props["aria-label"] ?? props.title ?? "";
      return (
        <DsIconButton
          ref={ref}
          label={label}
          variant="ghost"
          size={size === "sm" ? "sm" : "md"}
          aria-pressed={active || undefined}
          {...props}
        >
          {children}
        </DsIconButton>
      );
    }
    if (variant === "chip") {
      return (
        <Chip ref={ref} pressed={active} icon={leftIcon} {...props}>
          {children}
          {rightIcon}
        </Chip>
      );
    }
    const toggles = variant === "nav";
    return (
      <DsButton
        ref={ref}
        variant={dsVariant(variant, color)}
        size={size}
        aria-pressed={toggles ? active : undefined}
        {...props}
      >
        {leftIcon}
        {children}
        {rightIcon}
      </DsButton>
    );
  },
);

Button.displayName = "Button";

// Convenience component for icon-only buttons
interface IconButtonProps extends Omit<
  ButtonProps,
  "variant" | "leftIcon" | "rightIcon" | "children"
> {
  icon: ReactNode;
  label: string; // Required for accessibility
  /** Outlined (with the ink offset) for in-page actions; ghost (default) for toolbars and close. */
  outlined?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    { icon, label, size = "md", active = false, outlined = false, color: _color, ...props },
    ref,
  ) => {
    void _color;
    return (
      <DsIconButton
        ref={ref}
        label={label}
        variant={outlined ? "outlined" : "ghost"}
        size={size === "sm" ? "sm" : "md"}
        aria-pressed={active || undefined}
        {...props}
      >
        {icon}
      </DsIconButton>
    );
  },
);

IconButton.displayName = "IconButton";
