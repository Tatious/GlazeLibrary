/**
 * Uploads API client — talks to /api/upload + /api/user-combinations/*.
 *
 * Mutations attach a Firebase ID token via `authFetchForm`; the server
 * derives the owner uid from that token. The list endpoint is public
 * (it backs the community feed) so it uses plain fetch.
 *
 * Photo ownership: when an upload references a piece's photo URL via
 * `slotOrder`, the server transparently copies the file into the upload's
 * own namespace. The client never needs to think about it.
 */

import type { Glaze, PlanLayer } from "../types/models";
import { requestError } from "../lib/failure";
import { authFetch, authFetchForm } from "../lib/authFetch";
import { layersText, uploadLayers } from "../lib/comboLayers";

interface UploadResponse {
  success: true;
  combinationId: string;
  entryId: string;
  /** Derived server-side from the layer count. Don't rely on it. */
  isSingleGlaze?: boolean;
  /** Set when the server linked this entry back to a piece. */
  pieceId?: string | null;
}

/**
 * Raw upload row as returned by GET /api/user-combinations. `layers` is the
 * truth (application order, base first; one layer = a single-glaze result);
 * the top/bottom fields mirror the last/first layer, and are all an older
 * server sends. Read both through `uploadLayers`.
 */
export interface UserUpload {
  id: string;
  userId: string;
  combinationId: string;
  layers?: { glazeId: string | null; coats?: number | null }[];
  topGlazeId: string | null;
  bottomGlazeId: string | null;
  topCoats: number;
  bottomCoats: number;
  cone: string | null;
  clayBody: string | null;
  notes: string | null;
  tags: string[];
  imageUrl: string;
  imageUrls: string[];
  createdAt: string;
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw requestError(res.status, await res.json().catch(() => ({})));
  }
  return res.json();
}

/**
 * Slot order item: either a freshly uploaded file (referenced by index into
 * the FormData "images" array) or an existing image URL we're keeping.
 */
export type SlotOrderItem = { t: "f"; i: number } | { t: "e"; u: string };

export interface UploadInput {
  /** Application order (base first); one layer is a single-glaze result. */
  layers: PlanLayer[];
  cone: string;
  clayBody: string;
  notes: string;
  tags: string[];
  files: File[];
  slotOrder: SlotOrderItem[];
  /** If set, server links this upload back to that piece's `publishedEntries`. */
  pieceId?: string;
}

function buildForm(input: UploadInput): FormData {
  const form = new FormData();
  for (const file of input.files) form.append("images", file);
  form.append("slotOrder", JSON.stringify(input.slotOrder));
  form.append("layers", JSON.stringify(input.layers));
  // The top/bottom pair, for a server from before N-layer combos (it reads
  // only the top and base layers).
  const top = input.layers[input.layers.length - 1];
  const bottom = input.layers.length > 1 ? input.layers[0] : null;
  form.append("topGlazeId", top?.glazeId ?? "");
  form.append("bottomGlazeId", bottom?.glazeId ?? "");
  form.append("isSingleGlaze", String(input.layers.length === 1));
  form.append("topCoats", String(top?.coats ?? 2));
  form.append("bottomCoats", String(bottom?.coats ?? 2));
  form.append("cone", input.cone);
  form.append("clayBody", input.clayBody);
  form.append("notes", input.notes);
  form.append("tags", JSON.stringify(input.tags));
  if (input.pieceId) form.append("pieceId", input.pieceId);
  return form;
}

export async function createUpload(
  input: UploadInput,
): Promise<UploadResponse> {
  return authFetchForm<UploadResponse>("/api/upload", buildForm(input));
}

export async function updateUpload(
  entryId: string,
  input: UploadInput,
): Promise<UploadResponse> {
  return authFetchForm<UploadResponse>(
    `/api/user-combinations/${entryId}`,
    buildForm(input),
    "PUT",
  );
}

export async function deleteUpload(entryId: string): Promise<void> {
  await authFetch<{ success: true }>(`/api/user-combinations/${entryId}`, {
    method: "DELETE",
  });
}

/**
 * Fetch a single upload by id (helper used by the edit form so it doesn't have
 * to scan the whole list). Reads from the public list endpoint.
 */
export async function fetchUpload(entryId: string): Promise<UserUpload | null> {
  const data = await jsonFetch<{ combinations: UserUpload[] }>(
    "/api/user-combinations",
  );
  return (data.combinations || []).find((u) => u.id === entryId) ?? null;
}

/**
 * Fetch every upload (layered + single-glaze) belonging to one user, newest
 * first. Reads from the public list endpoint and filters client-side.
 */
export async function fetchUserUploads(userId: string): Promise<UserUpload[]> {
  const data = await jsonFetch<{ combinations: UserUpload[] }>(
    "/api/user-combinations",
  );
  return (data.combinations || [])
    .filter((u) => u.userId === userId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/**
 * What to put in a card / link for one upload, no matter whether it's a
 * single-glaze result or a layered combo.
 */
export interface UploadCard {
  entryId: string;
  isSingleGlaze: boolean;
  imageUrl: string;
  displayName: string;
  meta: string;
  /** Router path to navigate to when the card is clicked. */
  linkTo: string;
}

/**
 * Build a display-ready card from a raw upload + the glaze lookup. Single-
 * glaze uploads link to the glaze detail page; layered uploads link to the
 * combination detail page (with `?entry=` so the right entry is selected).
 */
export function toUploadCard(
  upload: UserUpload,
  glazes: Glaze[],
): UploadCard {
  const layers = uploadLayers(upload);
  const named = layers.map((layer) => {
    const glaze = layer.glazeId ? glazes.find((g) => g.id === layer.glazeId) : undefined;
    return { glazeId: layer.glazeId, name: glaze?.displayName ?? glaze?.code ?? "Unknown", coats: layer.coats };
  });
  const isSingleGlaze = layers.length <= 1;
  // Coats read top first, like the name.
  const coats = [...layers].reverse().map((layer) => layer.coats ?? "?").join("/");

  if (isSingleGlaze) {
    const glazeId = layers[0]?.glazeId;
    return {
      entryId: upload.id,
      isSingleGlaze: true,
      imageUrl: upload.imageUrls[0] ?? upload.imageUrl,
      displayName: glazeId ? named[0].name : "Single glaze",
      meta: `Cone ${upload.cone ?? "?"} • ${coats || "?"} coats`,
      linkTo: glazeId
        ? `/glaze/${glazeId}`
        : `/combination/${upload.combinationId}?entry=${upload.id}`,
    };
  }

  return {
    entryId: upload.id,
    isSingleGlaze: false,
    imageUrl: upload.imageUrls[0] ?? upload.imageUrl,
    displayName: layersText(named.map(({ name }) => ({ name }))),
    meta: `Cone ${upload.cone ?? "?"} • ${coats} coats`,
    linkTo: `/combination/${upload.combinationId}?entry=${upload.id}`,
  };
}
