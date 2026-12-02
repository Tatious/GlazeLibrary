/**
 * Invite-code redeemer details. Every invite surface shows WHO redeemed it
 * (name, email, time), not just "used". Signup stores a snapshot of the
 * redeemer on the code, so a deleted account still shows its last known
 * identity; live profile and auth records win while the account exists.
 */

/** UIDs of every redeemer, for one batched lookup. */
export function redeemerIds(codes) {
  return [...new Set(codes.map((code) => code.used_by).filter(Boolean))];
}

/**
 * Adds `redeemed_by` to each code: null while unused, otherwise
 * `{ uid, name, email, exists }`. `profiles` and `users` map uid → profile
 * document / Firebase user record for accounts that still exist.
 */
export function withRedeemers(codes, { profiles = new Map(), users = new Map() } = {}) {
  return codes.map((code) => {
    if (!code.used_by) return { ...code, redeemed_by: null };
    const profile = profiles.get(code.used_by);
    const user = users.get(code.used_by);
    return {
      ...code,
      redeemed_by: {
        uid: code.used_by,
        name: profile?.display_name || user?.displayName || code.used_by_name || "",
        email: user?.email || code.used_by_email || "",
        exists: Boolean(profile || user),
      },
    };
  });
}

/**
 * What an invite link may say before sign-up (x-journeys-06): whether the
 * code can be used, and the inviter's display name. Nothing else about the
 * code or its redeemer leaves the server.
 */
export function invitePreview(code, inviterProfile) {
  if (!code) return { valid: false, used: false, inviter: null };
  if (code.used_by) return { valid: false, used: true, inviter: null };
  return { valid: true, used: false, inviter: inviterProfile?.display_name || null };
}

/** Adds each account's sign-in email to its profile, for the admin People list. */
export function withEmails(profiles, users = new Map()) {
  return profiles.map((profile) => ({ ...profile, email: users.get(profile.id)?.email ?? null }));
}
