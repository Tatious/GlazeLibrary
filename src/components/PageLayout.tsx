/**
 * Standard page body inside the AppShell: the design system's `.ds-page`
 * (centred column, responsive padding, safe areas). `maxWidth` picks the
 * column width (`wide` for the four section pages and their catalogs);
 * `padY` is kept for existing call sites.
 */

import type { CSSProperties, ReactNode } from "react";

type MaxWidth = "md" | "lg" | "2xl" | "3xl" | "4xl" | "7xl" | "wide";
type PadY = "4" | "6" | "8" | "12";

const WIDTH_CLASS: Record<MaxWidth, string> = {
  md: "ds-page--narrow",
  lg: "ds-page--narrow",
  "2xl": "ds-page--medium",
  "3xl": "ds-page--medium",
  "4xl": "ds-page--medium",
  "7xl": "",
  // Section pages (Glazes, Combinations, Collections, Pieces) share one
  // width, so switching tabs never moves the title, search or grid edge.
  wide: "ds-page--wide",
};

interface PageLayoutProps {
  children: ReactNode;
  maxWidth?: MaxWidth;
  padY?: PadY;
  className?: string;
  style?: CSSProperties;
}

export function PageLayout({ children, maxWidth = "7xl", className = "", style }: PageLayoutProps) {
  return (
    <div className={`ds-page ${WIDTH_CLASS[maxWidth]} ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}
