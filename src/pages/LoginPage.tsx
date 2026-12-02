/**
 * Login Page
 * Email/password sign-in for existing users. One sign-in page for the two
 * password apps (x-journeys-02); a `?next=` path comes back after sign-in.
 */

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  IconButton,
  Notice,
  PageHeader,
  Panel,
  TextField,
  type TextFieldProps,
} from "@tatious/ui";
import { HideIcon, ShowIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import { PageLayout } from "../components/PageLayout";
import { nextCaption, safeNext } from "../lib/loginRedirect";

/** A design-system text field for passwords with a show/hide toggle. */
export function PasswordField({
  className,
  ...input
}: Omit<TextFieldProps, "type" | "unit">) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...input}
      type={visible ? "text" : "password"}
      className={`account-password ${className ?? ""}`.trim()}
      unit={
        <IconButton
          type="button"
          variant="ghost"
          size="sm"
          label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <HideIcon aria-hidden="true" /> : <ShowIcon aria-hidden="true" />}
        </IconButton>
      }
    />
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signIn } = useAuth();
  // Where a signed-out deep link was going (x-journeys-01).
  const next = safeNext(searchParams.get("next"));
  const caption = nextCaption(next);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    const { error } = await signIn(email, password);

    if (error) {
      setError(error.message);
      setIsLoading(false);
    } else {
      // Small delay to let auth state update, then go where the link was going.
      setTimeout(() => {
        setIsLoading(false);
        navigate(next ?? "/glazes", { replace: true });
      }, 100);
    }
  };

  return (
    <PageLayout maxWidth="md">
      <PageHeader
        title="Sign in"
        description={caption ? `to continue to ${caption}` : undefined}
      />

      <Panel>
        <form onSubmit={handleSubmit} className="account-stack">
          <TextField
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <PasswordField
            id="password"
            label="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <p className="account-form-aside">
            <Link to="/forgot-password" state={{ email }} className="ds-link">
              Forgot password?
            </Link>
          </p>
          {error && <Notice tone="danger" title="Not signed in">{error}</Notice>}
          <Button type="submit" block size="lg" loading={isLoading} loadingLabel="Signing in…">
            Sign in
          </Button>
        </form>
      </Panel>

      <p className="account-aside">
        Have an invite code?{" "}
        <Link to={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="ds-link">
          Create your account
        </Link>
      </p>
    </PageLayout>
  );
}
