/**
 * Loading placeholder for Glaze's media grids: the shared card skeleton with
 * square photos, sized like the catalog grid (two columns on phones), so the
 * page keeps its header and filters while the catalogue loads and nothing
 * jumps when it arrives.
 */

import { Skeleton } from "@tatious/ui";

export function CardsSkeleton({ count = 10, label }: { count?: number; label: string }) {
  return (
    <Skeleton
      variant="cards"
      count={count}
      mediaAspect="1"
      label={label}
      className="gl-cards-skeleton"
    />
  );
}
