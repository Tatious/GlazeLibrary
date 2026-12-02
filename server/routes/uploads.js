/**
 * /api/upload + /api/user-combinations \u2014 community combo entries (SQLite).
 *
 * Photo ownership: when an upload references a photo URL belonging to another
 * feature (e.g. publishing a piece's fired photo), `assembleImages` COPIES
 * the file into the upload's namespace. Deleting the piece never affects the
 * upload, and vice versa.
 */

import { Router } from "express";
import fs from "fs";
import { randomUUID } from "crypto";
import { deleteImage, isPhotoOwnedByUser } from "../storage.js";
import { upload, assembleImages } from "../lib/images.js";
import {
  comboIdForGlazes,
  keepHiddenUploadLayers,
  layersFromUploadBody,
} from "../lib/comboLayers.js";
import { Pieces, ResourceMembers, Uploads } from "../lib/repositories.js";
import { verifyUser } from "../middleware/auth.js";
import { loadAndAuthorize } from "../middleware/loadAndAuthorize.js";
import { parseJsonOrDefault } from "../lib/json.js";

const router = Router();

// Multer leaves `req.body` untouched when the request isn't multipart
// (bot probes, malformed clients, `curl -X POST` with no body). Without this
// guard the first `req.body.X` read throws `Cannot read properties of
// undefined`. Apply to every multipart route below so the handlers can
// destructure freely.
function ensureBody(req, _res, next) {
  if (req.body == null) req.body = {};
  next();
}

// A rejected multipart request leaves multer's local temp files behind.
function discardTempFiles(files = []) {
  for (const file of files) {
    if (file.path) fs.rm(file.path, { force: true }, () => {});
  }
}

async function deleteOwnedPhotos(urls, userId) {
  for (const url of urls) {
    if (!isPhotoOwnedByUser(url, "upload", userId)) continue;
    await deleteImage(url);
  }
}

// POST /api/upload — create a new entry for the authenticated user.
router.post(
  "/upload",
  verifyUser,
  upload.array("images", 10),
  ensureBody,
  async (req, res) => {
  try {
    const slotOrder = parseJsonOrDefault(req.body.slotOrder, null);
    const existingPieceUrls = parseJsonOrDefault(req.body.existingPieceUrls, []);
    const hasSlotContent = Array.isArray(slotOrder) && slotOrder.length > 0;

    if (
      (!req.files || req.files.length === 0) &&
      existingPieceUrls.length === 0 &&
      !hasSlotContent
    ) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    // `layers` (application order, base first), or the legacy top/bottom pair.
    const { layers, error: layersError } = layersFromUploadBody(req.body);
    if (layersError || !layers) {
      discardTempFiles(req.files);
      return res.status(400).json({ error: layersError || "Choose the top glaze to share." });
    }

    const userId = req.uid;
    const { cone, clayBody, notes, tags } = req.body;
    const parsedTags = parseJsonOrDefault(tags, []);

    const imageUrls = await assembleImages({
      files: req.files || [],
      slotOrder,
      existingFallback: existingPieceUrls,
      userId,
      destOwner: "upload",
    });

    const combinationId = comboIdForGlazes(layers.map((layer) => layer.glazeId));
    const isSingleGlaze = layers.length === 1;

    const entry = Uploads.insert({
      id: randomUUID(),
      combinationId,
      userId,
      layers,
      cone: cone || null,
      clayBody: clayBody || null,
      notes: notes || null,
      tags: parsedTags,
      imageUrls,
      createdAt: new Date().toISOString(),
    });

    // If the upload was published from a piece, link the entry back to it so
    // PieceDetailPage's "Published results" section knows about it. Best-effort
    // — a missing or foreign piece is silently ignored so the upload still
    // succeeds.
    const pieceId = req.body.pieceId || req.body.piece;
    let linkedPieceId = null;
    if (pieceId) {
      try {
        const piece = Pieces.get(pieceId);
        const canEditPiece = piece && (
          piece.userId === userId ||
          ResourceMembers.getRole("piece", pieceId, userId) === "editor"
        );
        if (canEditPiece) {
          const already = (piece.publishedEntries || []).some(
            (p) => p.entryId === entry.id,
          );
          if (!already) {
            Pieces.update(pieceId, {
              publishedEntries: [
                ...(piece.publishedEntries || []),
                { comboId: combinationId, entryId: entry.id },
              ],
            });
          }
          linkedPieceId = pieceId;
        }
      } catch (err) {
        console.error("Link to piece failed:", err.message);
      }
    }

    res.json({
      success: true,
      combination: entry,
      combinationId,
      entryId: entry.id,
      isSingleGlaze,
      pieceId: linkedPieceId,
    });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/user-combinations \u2014 list all uploads (legacy shape preserved)
router.get("/user-combinations", async (req, res) => {
  try {
    res.json({ combinations: Uploads.list() });
  } catch (error) {
    console.error("Error reading combinations:", error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/user-combinations/:id — owner only.
router.delete(
  "/user-combinations/:id",
  verifyUser,
  loadAndAuthorize(Uploads, "id", { notFound: "Combination not found" }),
  async (req, res) => {
    try {
      const { id } = req.params;
      const existing = req.resource;
      const urls = existing.imageUrls || (existing.imageUrl ? [existing.imageUrl] : []);

      // Unlink this entry from any piece's publishedEntries so the piece's
      // "Published results" doesn't show a card pointing to a deleted upload.
      for (const piece of Pieces.listLinkedToPublishedEntry(id)) {
        Pieces.update(piece.id, {
          publishedEntries: piece.publishedEntries.filter((entry) => entry.entryId !== id),
        });
      }
      Uploads.delete(id);
      try {
        await deleteOwnedPhotos(urls, existing.userId);
      } catch (error) {
        console.error("Upload delete: photo cleanup failed:", error.message);
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Delete error:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

// PUT /api/user-combinations/:id — owner only.
router.put(
  "/user-combinations/:id",
  verifyUser,
  loadAndAuthorize(Uploads, "id", { notFound: "Entry not found" }),
  upload.array("images", 10),
  ensureBody,
  async (req, res) => {
    try {
      const { id } = req.params;
      const existing = req.resource;

      // An edit may leave the glazes alone (no `layers` and no top/bottom);
      // legacy clients may send only the coats.
      const parsedLayers = layersFromUploadBody(req.body);
      const layersError = parsedLayers.error;
      // An older result shared without glazes stays editable without naming them.
      const sentLayers = layersError
        ? null
        : keepHiddenUploadLayers(existing.layers, parsedLayers.layers, req.body);
      if (layersError && existing.layers.length > 0) {
        discardTempFiles(req.files);
        return res.status(400).json({ error: layersError });
      }
      const { topCoats, bottomCoats, cone, clayBody, notes, tags } = req.body;
      const parsedTags = parseJsonOrDefault(tags, existing.tags || []);
      const slotOrder = parseJsonOrDefault(req.body.slotOrder, null);

      const existingImageUrls = existing.imageUrls || (existing.imageUrl ? [existing.imageUrl] : []);
      const userId = existing.userId;

      const imageUrls = await assembleImages({
        files: req.files || [],
        slotOrder,
        existingFallback: existingImageUrls,
        userId,
        destOwner: "upload",
      });

      const kept = new Set(imageUrls);
      const removedImageUrls = existingImageUrls.filter(
        (url) =>
          !kept.has(url) &&
          isPhotoOwnedByUser(url, "upload", existing.userId),
      );

      let nextLayers = sentLayers ?? existing.layers;
      if (!sentLayers && (topCoats !== undefined || bottomCoats !== undefined)) {
        // Legacy coats-only edit of a 1–2 layer result.
        nextLayers = existing.layers.map((layer, index, all) => {
          const isTop = index === all.length - 1;
          const value = isTop ? topCoats : index === 0 ? bottomCoats : undefined;
          const coats = value !== undefined ? parseInt(value) : NaN;
          return Number.isInteger(coats) && coats > 0 ? { ...layer, coats } : layer;
        });
      }
      const glazesChanged = !!sentLayers;

      const updated = Uploads.update(id, {
        layers: nextLayers,
        cone: cone !== undefined ? cone.trim() || null : existing.cone,
        clayBody:
          clayBody !== undefined ? clayBody.trim() || null : existing.clayBody,
        notes: notes !== undefined ? notes.trim() || null : existing.notes,
        tags: parsedTags,
        imageUrls,
        combinationId: glazesChanged
          ? comboIdForGlazes(nextLayers.map((layer) => layer.glazeId))
          : existing.combinationId,
      });

      if (updated.combinationId !== existing.combinationId) {
        Pieces.updatePublishedEntryCombination(id, updated.combinationId);
      }
      for (const url of removedImageUrls) {
        try {
          await deleteImage(url);
        } catch (error) {
          console.error("Upload update: photo cleanup failed for", url, error.message);
        }
      }

      res.json({
        success: true,
        entry: updated,
        combinationId: updated.combinationId,
        entryId: updated.id,
      });
    } catch (error) {
      console.error("Update error:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

export default router;
