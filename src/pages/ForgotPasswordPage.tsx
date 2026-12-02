/**
 * Forgot password: one email field that sends a reset link, carrying the
 * email typed on the sign-in page (x-journeys-02, the same flow as Survivor).
 */

import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, Notice, PageHeader, Panel, TextField } from "@tatious/ui";
import { useAuth } from "../hooks/useAuth";
import { PageLayout } from "../components/PageLayout";

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const state: unknown = useLocation().state;
  const initialEmail =
    typeof state === "object" && state !== null && "email" in state && typeof state.email === "string"
      ? state.email
      : "";
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    const { error } = await resetPassword(email.trim());
    setBusy(false);
    if (error) setError(error.message);
    else setSentTo(email.trim());
  };

  return (
    <PageLayout maxWidth="md">
      <PageHeader title="Reset your password" />

      {sentTo ? (
        <Notice tone="success" title="Check your email">
          If {sentTo} has an account, a reset link is on its way. Check your inbox and spam folder.
        </Notice>
      ) : (
        <Panel>
          <form onSubmit={submit} className="account-stack">
            <TextField
              id="reset-email"
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              readOnly={busy}
              onChange={(event) => setEmail(event.target.value)}
            />
            {error && <Notice tone="danger" title="Reset link not sent">{error}</Notice>}
            <Button type="submit" block size="lg" loading={busy} loadingLabel="Sending…">
              Send reset link
            </Button>
          </form>
        </Panel>
      )}

      <p className="account-aside">
        <Link to="/login" className="ds-link">
          Back to sign in
        </Link>
      </p>
    </PageLayout>
  );
}
