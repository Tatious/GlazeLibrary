/**
 * Signup failures as field errors, so the form can mark and focus the field
 * they're about instead of printing a page-top notice the person may never
 * see (they're at the Create account button on a phone).
 */

export const INVITE_CODE_ERROR = "This code is invalid or already used. Ask for a new one.";

export function inviteCodeError() {
  return { error: INVITE_CODE_ERROR, field: "inviteCode" };
}

const AUTH_FIELDS = {
  "auth/email-already-exists": {
    field: "email",
    error: "An account already uses this email. Sign in instead.",
  },
  "auth/invalid-email": { field: "email", error: "Enter a valid email address." },
  "auth/invalid-password": {
    field: "password",
    error: "Password must be at least 6 characters.",
  },
  "auth/invalid-display-name": { field: "displayName", error: "Enter a display name." },
};

/** A Firebase Admin createUser error as `{ error, field? }`. */
export function signupAuthError(authErr) {
  const known = authErr && AUTH_FIELDS[authErr.code];
  if (known) return { ...known };
  return { error: "Account not created. Try again in a moment." };
}
