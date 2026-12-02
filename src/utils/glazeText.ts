/** Plain-text helpers for scraped glaze data (no browser or Vite globals). */

/**
 * A series as its manufacturer code and its name: "(PC) Potter's Choice" →
 * { code: "PC", name: "Potter's Choice" }. Headings print the code as a quiet
 * prefix; eyebrows and facts use the name alone (the glaze code already
 * carries the prefix). The data keeps the full string for filters and search.
 */
export function splitSeries(series: string): { code: string | null; name: string } {
  const match = /^\((\w{1,4})\)\s+(.+)$/.exec(series.trim());
  return match ? { code: match[1], name: match[2] } : { code: null, name: series.trim() };
}

/**
 * Scraped photo captions carry raw markup ("Speckled Brown, <br> cone 6
 * oxidation", "Dark Clay <br>cone 6"). Breaks become commas, other tags go,
 * and whitespace collapses, so captions, labels and tooltips read as plain
 * text ("Dark Clay, cone 6").
 */
export function cleanCaption(text: string | undefined | null): string | undefined {
  if (!text) return undefined;
  // A line break separates two parts of the caption: print it as a comma.
  const clean = text
    .replace(/\s*,?\s*<br\s*\/?>\s*/gi, ", ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim()
    .replace(/^,\s*|,$/g, "")
    .trim();
  return clean || undefined;
}
