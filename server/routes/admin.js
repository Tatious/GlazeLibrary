/**
 * /api/admin \u2014 invite codes + role + user-delete (Firebase Auth + Firestore).
 *
 * Profiles + invite_codes live in Firestore (free Spark tier). No content
 * data here.
 */

import { Router } from "express";
import { adminAuth, adminDb } from "../lib/firebase-admin.js";
import { verifyAdmin } from "../middleware/auth.js";
import { adminLimiter } from "../middleware/rate-limit.js";
import { UserData } from "../lib/repositories.js";
import { deleteImage, getPhotoOwner } from "../storage.js";
import { redeemerIds, withEmails, withRedeemers } from "../lib/invite-codes.js";
import { roleChangeError } from "../lib/admin-roles.js";

const router = Router();

/** Firebase user records by uid (getUsers takes at most 100 identifiers per call). */
async function usersById(ids) {
  const users = new Map();
  for (let start = 0; start < ids.length; start += 100) {
    const { users: found } = await adminAuth.getUsers(
      ids.slice(start, start + 100).map((uid) => ({ uid })),
    );
    for (const user of found) users.set(user.uid, user);
  }
  return users;
}

// GET /invite-codes — each used code carries who redeemed it.
router.get("/invite-codes", verifyAdmin, async (req, res) => {
  try {
    const snap = await adminDb
      .collection("invite_codes")
      .orderBy("created_at", "desc")
      .get();
    const codes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = redeemerIds(codes);
    const profiles = new Map();
    let users = new Map();
    if (ids.length) {
      const docs = await adminDb.getAll(
        ...ids.map((uid) => adminDb.collection("profiles").doc(uid)),
      );
      for (const doc of docs) if (doc.exists) profiles.set(doc.id, doc.data());
      users = await usersById(ids);
    }
    res.json(withRedeemers(codes, { profiles, users }));
  } catch (error) {
    console.error("Fetch invite codes error:", error);
    res.status(500).json({ error: error.message });
  }
});

// GET /users — admin-only list of every profile (newest first).
// Previously the AdminPage queried Firestore directly; routing through the
// server keeps the API surface uniform and means the client never needs to
// know the Firestore collection layout.
router.get("/users", verifyAdmin, async (req, res) => {
  try {
    const snap = await adminDb
      .collection("profiles")
      .orderBy("created_at", "desc")
      .get();
    res.json(withEmails(snap.docs.map((d) => d.data()), await usersById(snap.docs.map((d) => d.id))));
  } catch (error) {
    console.error("Fetch users error:", error);
    res.status(500).json({ error: error.message });
  }
});

// POST /invite-codes
router.post("/invite-codes", verifyAdmin, adminLimiter, async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: "code is required" });
    const now = new Date().toISOString();
    const ref = await adminDb.collection("invite_codes").add({
      code,
      created_by: req.uid,
      used_by: null,
      used_at: null,
      created_at: now,
    });
    res.json({
      id: ref.id,
      code,
      created_by: req.uid,
      used_by: null,
      used_at: null,
      created_at: now,
    });
  } catch (error) {
    console.error("Create invite code error:", error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /invite-codes/:id
router.delete("/invite-codes/:id", verifyAdmin, adminLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    const codeDoc = await adminDb.collection("invite_codes").doc(id).get();
    if (!codeDoc.exists) {
      return res.status(404).json({ error: "Code not found" });
    }
    if (codeDoc.data().used_by) {
      return res
        .status(400)
        .json({ error: "Cannot revoke an already used code" });
    }
    await adminDb.collection("invite_codes").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    console.error("Revoke invite code error:", error);
    res.status(500).json({ error: error.message });
  }
});

// POST /update-role
router.post("/update-role", verifyAdmin, adminLimiter, async (req, res) => {
  try {
    const { userId, newRole } = req.body;
    const invalid = roleChangeError({ actorId: req.uid, userId, newRole });
    if (invalid) return res.status(400).json({ error: invalid });
    await adminDb.collection("profiles").doc(userId).update({ role: newRole });
    res.json({ success: true, userId, newRole });
  } catch (error) {
    console.error("Update role error:", error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /delete-user/:userId
router.delete("/delete-user/:userId", verifyAdmin, adminLimiter, async (req, res) => {
  try {
    const { userId } = req.params;
    if (userId === req.uid) {
      return res.status(400).json({ error: "Cannot delete your own account" });
    }
    // Cascade SQLite first so we never have orphaned uploads/collections/pieces
    // pointing at a deleted Firebase user. Photos are best-effort.
    const { photoUrls } = UserData.purge(userId);
    for (const url of photoUrls) {
      if (getPhotoOwner(url) !== "piece" && getPhotoOwner(url) !== "upload") {
        continue;
      }
      try {
        await deleteImage(url);
      } catch (err) {
        console.error("Admin purge: photo delete failed for", url, err.message);
      }
    }

    await adminAuth.deleteUser(userId);
    await adminDb.collection("profiles").doc(userId).delete();
    res.json({ success: true });
  } catch (error) {
    console.error("Delete user error:", error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
