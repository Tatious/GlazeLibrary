/**
 * Signup Page
 * Create an account with an invite code. Opened from an invite link
 * (`?code=…`), it's a "Join Glaze Library" page that names the inviter and
 * shows the code as a fact (x-journeys-06); a used or unknown code says so
 * before anything is typed.
 */

import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Notice, PageHeader, Panel, TextField } from "@tatious/ui";
import { useAuth } from "../hooks/useAuth";
import { PageLayout } from "../components/PageLayout";
import { PasswordField } from "./LoginPage";
import { fetchInvitePreview, type InvitePreview } from "../api/inviteApi";
import { safeNext } from "../lib/loginRedirect";

type SignupField = "inviteCode" | "displayName" | "email" | "password";

/** Moves focus to the field an error is about, after it renders. */
function focusField(field: SignupField) {
  requestAnimationFrame(() => document.getElementById(field)?.focus());
}

export function SignupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signUp } = useAuth();

  // Pre-fill invite code from URL if present
  const linkCode = (searchParams.get("code") || "").trim();
  const next = safeNext(searchParams.get("next"));
  const [inviteCode, setInviteCode] = useState(linkCode);
  // A code from the link is checked on load; a valid one shows as a fact.
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [editingCode, setEditingCode] = useState(!linkCode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Client-side validation errors sit on the field they're about.
  const [fieldError, setFieldError] = useState<{ field: SignupField; message: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [signedUpEmail, setSignedUpEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!linkCode) return;
    let live = true;
    fetchInvitePreview(linkCode)
      .then((result) => {
        if (!live) return;
        setPreview(result);
        if (!result.valid) {
          setEditingCode(true);
          setFieldError({
            field: "inviteCode",
            message: result.used
              ? "This code has already been used. Ask for a new one."
              : "This code isn't valid. Check it, or ask for a new one.",
          });
        }
      })
      // Unchecked: the field stays, and sign-up checks the code itself.
      .catch(() => live && setEditingCode(true));
    return () => {
      live = false;
    };
  }, [linkCode]);
  const invited = Boolean(preview?.valid) && !editingCode;

  const errorFor = (field: SignupField) =>
    fieldError?.field === field ? fieldError.message : undefined;

  const showFieldError = (field: SignupField, message: string) => {
    setFieldError({ field, message });
    focusField(field);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError(null);
    setFieldError(null);

    // In field order: the invite code is the first field.
    if (!inviteCode.trim()) {
      showFieldError("inviteCode", "Enter the code from your invitation.");
      return;
    }

    if (!displayName.trim()) {
      showFieldError("displayName", "Enter a display name.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showFieldError("email", "Enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      showFieldError("password", "Password must be at least 6 characters.");
      return;
    }

    setIsLoading(true);

    const { error } = await signUp(
      email,
      password,
      displayName,
      inviteCode.trim(),
    );

    if (error) {
      // The server names the field (a used code, an email in use, a weak
      // password); anything else is a page-level notice.
      if (error.field) showFieldError(error.field, error.message);
      else setError(error.message);
      setIsLoading(false);
    } else {
      setSignedUpEmail(email);
      setIsLoading(false);
    }
  };

  if (signedUpEmail) {
    return (
      <PageLayout maxWidth="md">
        <PageHeader
          title="Welcome to Glaze Library!"
          description="Your account is ready."
        />
        <Panel>
          <div className="account-stack" role="status">
            <p className="ds-text-body">
              We sent a verification link to <strong>{signedUpEmail}</strong>.
              Click it to confirm your email — it may take a minute to arrive,
              and check spam if you don’t see it.
            </p>
            <p className="ds-text-caption">
              You can keep using the app while you verify.
            </p>
            <Button
              type="button"
              block
              size="lg"
              onClick={() => navigate(next ?? "/glazes", { replace: true })}
            >
              Continue
            </Button>
          </div>
        </Panel>
      </PageLayout>
    );
  }

  return (
    <PageLayout maxWidth="md">
      <PageHeader
        title={invited ? "Join Glaze Library" : "Create account"}
        description={invited && preview?.inviter ? `${preview.inviter} invited you.` : undefined}
      />

      {error && <Notice tone="danger" title="Account not created">{error}</Notice>}

      <Panel>
        {/* The form validates in field order itself and puts each error on
            its field, so the browser's own bubbles stay out of the way. */}
        <form onSubmit={handleSubmit} className="account-stack" noValidate>
          {invited ? (
            <div className="invite-fact">
              <span className="invite-fact__k">Invite code</span>
              <span className="invite-fact__v account-code">{inviteCode}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="invite-fact__a"
                onClick={() => {
                  setEditingCode(true);
                  focusField("inviteCode");
                }}
              >
                Use another code
              </Button>
            </div>
          ) : (
            <TextField
              id="inviteCode"
              label="Invite code"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              required
              autoComplete="off"
              hint="From your invitation."
              error={errorFor("inviteCode")}
            />
          )}
          <TextField
            id="displayName"
            label="Display name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            autoComplete="nickname"
            placeholder="How should we call you?"
            hint="Shown on your results and profile."
            error={errorFor("displayName")}
          />
          <TextField
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            error={errorFor("email")}
          />
          <PasswordField
            id="password"
            label="Password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            hint="At least 6 characters."
            error={errorFor("password")}
          />
          <Button type="submit" block size="lg" loading={isLoading} loadingLabel="Creating account…">
            Create account
          </Button>
        </form>
      </Panel>

      <p className="account-aside">
        Already have an account?{" "}
        <Link to={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="ds-link">
          Sign in
        </Link>
      </p>
    </PageLayout>
  );
}
