/**
 * The public invite-link preview (x-journeys-06): whether a code from a link
 * can be used, and who sent it. No sign-in needed.
 */

import { requestError } from "../lib/failure";

export interface InvitePreview {
  valid: boolean;
  used: boolean;
  inviter: string | null;
}

export async function fetchInvitePreview(code: string): Promise<InvitePreview> {
  const res = await fetch(`/api/auth/invite/${encodeURIComponent(code)}`);
  if (!res.ok) throw requestError(res.status, await res.json().catch(() => ({})));
  return (await res.json()) as InvitePreview;
}
