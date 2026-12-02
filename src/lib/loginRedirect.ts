/**
 * Signed-out deep links come back after sign-in (x-journeys-01). Every guard
 * and the top bar's Sign in carry the page as `/login?next=<path+search>`;
 * the sign-in page accepts only same-origin paths.
 */

/** `/login?next=…` for the page being left, or plain `/login` when there's nothing to return to. */
export function loginHref(pathAndSearch: string, base = "/login"): string {
  const next = safeNext(pathAndSearch);
  if (!next || next === "/" || next.startsWith("/login") || next.startsWith("/signup")) return base;
  return `${base}?next=${encodeURIComponent(next)}`;
}

/** The path to return to, only if it stays on this site. */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  return raw;
}

/** Where a pending sign-in is going, in words for "to continue to …"; null when it's not worth naming. */
export function nextCaption(next: string | null): string | null {
  if (!next) return null;
  const path = next.split(/[?#]/)[0];
  if (path === "/pieces" || path.startsWith("/pieces/")) return "your pieces";
  if (path === "/collections" || path.startsWith("/collections/")) return "your collections";
  if (path === "/upload") return "Share results";
  if (path === "/settings") return "account settings";
  if (path.startsWith("/my/")) return "your results";
  return null;
}
