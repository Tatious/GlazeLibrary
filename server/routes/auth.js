/**
 * Auth routes (signup with invite-code, delete-own-account).
 *
 * Invite codes + profile docs live in Firestore (Spark / free tier).
 * No content data here.
 */

import { Router } from "express";
import { adminAuth, adminDb } from "../lib/firebase-admin.js";
import { verifyUser } from "../middleware/auth.js";
import { authLimiter, inviteLookupLimiter } from "../middleware/rate-limit.js";
import { UserData } from "../lib/repositories.js";
import { deleteImage, getPhotoOwner } from "../storage.js";
import { inviteCodeError, signupAuthError } from "../lib/signup-errors.js";
import { invitePreview } from "../lib/invite-codes.js";

const router = Router();

// GET /api/auth/invite/:code — what an invite link can show before sign-up:
// whether the code is usable and who sent it. Read-only and rate-limited.
router.get("/invite/:code", inviteLookupLimiter, async (req, res) => {
  try {
    const code = String(req.params.code ?? "").trim();
    if (!code || code.length > 64) return res.json(invitePreview(null));
    if (!adminDb) return res.status(503).json({ error: "Invite check unavailable" });
    const snap = await adminDb.collection("invite_codes").where("code", "==", code).limit(1).get();
    const found = snap.empty ? null : snap.docs[0].data();
    let inviter = null;
    if (found && !found.used_by && found.created_by) {
      const doc = await adminDb.collection("profiles").doc(found.created_by).get();
      inviter = doc.exists ? doc.data() : null;
    }
    res.json(invitePreview(found, inviter));
  } catch (error) {
    console.error("Invite preview error:", error);
    res.status(500).json({ error: "Invite not checked" });
  }
});

// POST /api/auth/signup — create new user with invite-code validation
router.post("/signup", authLimiter, async (req, res) => {
  try {
    const { email, password, displayName, inviteCode } = req.body;
    if (!email || !password || !displayName || !inviteCode) {
      return res.status(400).json({ error: "All fields are required" });
    }
    if (!adminDb || !adminAuth) {
      return res.status(500).json({ error: "Server not configured" });
    }

    const codesSnap = await adminDb
      .collection("invite_codes")
      .where("code", "==", inviteCode.trim())
      .where("used_by", "==", null)
      .limit(1)
      .get();
    if (codesSnap.empty) {
      return res.status(400).json(inviteCodeError());
    }
    const codeRef = codesSnap.docs[0].ref;

    let userRecord;
    try {
      userRecord = await adminAuth.createUser({ email, password, displayName });
    } catch (authErr) {
      return res.status(400).json(signupAuthError(authErr));
    }

    // Claim the code atomically: two sign-ups racing for one code can't both
    // win. The redeemer's name and email are kept on the code so the admin
    // list can show who used it even after that account is deleted.
    const now = new Date().toISOString();
    try {
      await adminDb.runTransaction(async (transaction) => {
        const code = await transaction.get(codeRef);
        if (!code.exists || code.data().used_by) {
          throw Object.assign(new Error("Invite code already used"), { status: 400 });
        }
        transaction.set(adminDb.collection("profiles").doc(userRecord.uid), {
          id: userRecord.uid,
          display_name: displayName,
          role: "user",
          created_at: now,
          updated_at: now,
        });
        transaction.update(codeRef, {
          used_by: userRecord.uid,
          used_at: now,
          used_by_name: displayName,
          used_by_email: userRecord.email ?? email,
        });
      });
    } catch (claimErr) {
      await adminAuth.deleteUser(userRecord.uid).catch(() => {});
      if (claimErr.status === 400) return res.status(400).json(inviteCodeError());
      throw claimErr;
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ error: "Account not created. Try again in a moment." });
  }
});

// DELETE /api/account — delete own account
router.delete("/account", authLimiter, verifyUser, async (req, res) => {
  if (!adminAuth || !adminDb) {
    return res.status(500).json({ error: "Server not configured" });
  }
  try {
    // Cascade SQLite content first so we never have orphaned rows pointing at
    // a deleted Firebase user. Photos are best-effort — a blob failure here
    // shouldn't block the account delete.
    const { photoUrls } = UserData.purge(req.uid);
    for (const url of photoUrls) {
      if (getPhotoOwner(url) !== "piece" && getPhotoOwner(url) !== "upload") {
        continue;
      }
      try {
        await deleteImage(url);
      } catch (err) {
        console.error("Account purge: photo delete failed for", url, err.message);
      }
    }

    await adminAuth.deleteUser(req.uid);
    await adminDb.collection("profiles").doc(req.uid).delete();
    res.json({ success: true });
  } catch (error) {
    console.error("Delete account error:", error);
    res.status(500).json({ error: "Account not deleted. Try again in a moment." });
  }
});

export default router;
