/**
 * The design switch (server/lib/design.js): /design/classic sets the
 * `gl-design` cookie, clears the service worker and comes back to `next`.
 */

export type Design = "new" | "classic";

/** Where to go to switch design and return to the same page. */
export function designSwitchHref(design: Design, location: { pathname: string; search?: string; hash?: string }): string {
  const next = `${location.pathname}${location.search ?? ""}${location.hash ?? ""}`;
  return `/design/${design}?next=${encodeURIComponent(next)}`;
}
