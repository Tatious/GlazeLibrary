/**
 * Firestore document types.
 *
 * Profiles + invite codes live in Firestore (Spark tier); every other domain
 * entity is in SQLite — see `server/lib/db.js`. Shapes match the docs as
 * written by `server/routes/admin.js` and `server/routes/auth.js`.
 */

export interface Profile {
  id: string;
  display_name: string;
  photo_data_url?: string | null;
  role: "user" | "admin";
  created_at: string;
  updated_at: string;
  /** The sign-in email; only on the admin People list. */
  email?: string | null;
}

/** Who redeemed an invite code; kept after their account is deleted. */
export interface InviteRedeemer {
  uid: string;
  name: string;
  email: string;
  /** False once that account has been deleted (name/email are the snapshot). */
  exists: boolean;
}

export interface InviteCode {
  id: string;
  code: string;
  created_by: string | null;
  used_by: string | null;
  used_at: string | null;
  created_at: string;
  redeemed_by: InviteRedeemer | null;
}
