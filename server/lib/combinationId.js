/**
 * Shared identifier helpers for combination entries.
 *
 * The "combination ID" groups multiple entries (community + scraped) that share
 * the same ordered glaze layers. Normalized form matches the scraped data:
 *   "amaco-c-01-over-c-47"            (brand-topCode-over-bottomCode)
 * NOT the verbose
 *   "amaco-c-01-over-amaco-c-47"      (topId-over-bottomId)
 * Three or more layers continue the chain, top first:
 *   "amaco-c-01-over-pc-20-over-c-47"
 *
 * The rules live in comboLayers.js; this module keeps the older import path.
 */

export { comboIdForGlazes, makeCombinationId, normalizeComboId } from "./comboLayers.js";
