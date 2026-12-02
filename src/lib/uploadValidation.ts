/** Client mirror of server/lib/upload-validation.js for the Share results form. */

/**
 * The glaze a new result still needs, in field order (layers in application
 * order, base first), as the footer hint that names it; null once every
 * layer names its glaze.
 */
export function missingGlazeHint(layers: readonly { glazeId: string }[]): string | null {
  const count = layers.length;
  if (count === 0) return "Choose a glaze to share.";
  const index = layers.findIndex((layer) => !layer.glazeId);
  if (index < 0) return null;
  if (count === 1) return "Choose a glaze to share.";
  if (index === count - 1) return "Choose the top glaze to share.";
  if (index === 0) return "Choose the base glaze to share.";
  return `Choose the glaze for layer ${index + 1} to share.`;
}
