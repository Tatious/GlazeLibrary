/**
 * A shared result has to say which glazes it shows, or it is filed where
 * nobody can find it: every layer of a layered combo needs its glaze, a single
 * glaze result its glaze. Returns the message for the first missing glaze, or
 * null when the upload names everything it needs.
 *
 * Current clients send `layers` (application order, base first). Older ones
 * send top/bottom fields with `isSingleGlaze` as "true"/"false"; a cached PWA
 * may not send the flag and marks a single glaze by leaving the bottom glaze
 * empty, so without the flag only the top glaze is required.
 */
import { layersFromUploadBody } from "./comboLayers.js";

export function missingUploadGlaze(body = {}) {
  const { layers, error } = layersFromUploadBody(body);
  if (error) return error;
  if (layers === null) return "Choose the top glaze to share.";
  return null;
}
