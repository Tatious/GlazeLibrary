/**
 * A page's first load: its header renders at once (the title as a proof-sheet
 * bar when the name comes with the data) and only the content shows a
 * skeleton in its own shape, never a page-wide spinner.
 */

import type { CSSProperties, ComponentProps, ReactNode } from "react";
import { PageHeader, Skeleton, type PageBackLink } from "@tatious/ui";
import { PageLayout } from "./PageLayout";
import { CardsSkeleton } from "./CardsSkeleton";

interface PageSkeletonProps {
  label: string;
  /** The real title when it is known without data; otherwise a placeholder bar. */
  title?: ReactNode;
  back?: PageBackLink;
  maxWidth?: ComponentProps<typeof PageLayout>["maxWidth"];
  variant?: "rows" | "lines" | "cards";
  count?: number;
}

export function PageSkeleton({ label, title, back, maxWidth, variant = "rows", count }: PageSkeletonProps) {
  return (
    <PageLayout maxWidth={maxWidth}>
      <PageHeader
        back={back}
        title={title ?? (
          <>
            <span aria-hidden="true" className="ds-skeleton-bar" style={{ "--ds-skeleton-w": "14rem" } as CSSProperties} />
            <span className="ds-visually-hidden">{label}</span>
          </>
        )}
      />
      {variant === "cards" ? (
        <CardsSkeleton count={count ?? 6} label={label} />
      ) : variant === "lines" ? (
        <Skeleton lines={count ?? 4} label={label} />
      ) : (
        <Skeleton variant="rows" count={count ?? 4} leading label={label} />
      )}
    </PageLayout>
  );
}
