/**
 * Account (/settings): the profile photo and name, how you sign in,
 * appearance, the design switch (new or classic), and deleting the account. The menu row is "Account settings".
 */

import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  BUTTON_TIMING,
  AppearanceSettings,
  Avatar,
  Button,
  ConfirmDialog,
  FieldRow,
  Notice,
  PageHeader,
  Panel,
  Status,
  TextField,
  useToast,
  useLoadingGate,
} from "@tatious/ui";
import { AddPhotoIcon, RemoveIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import { PageLayout } from "../components/PageLayout";
import { DesignSwitch } from "../components/DesignSwitch";
import { saveProfilePhoto } from "../api/profileApi";
import { prepareProfilePhoto } from "../lib/profilePhoto";
import { PasswordField } from "./LoginPage";
import { PageSkeleton } from "../components/PageSkeleton";
import { describeFailure } from "../lib/failure";
import { loginHref } from "../lib/loginRedirect";

type Message = { type: "success" | "error"; text: string };

function MessageNotice({ message, titles }: { message: Message | null; titles: Record<Message["type"], string> }) {
  if (!message) return null;
  return (
    <Notice tone={message.type === "success" ? "success" : "danger"} title={titles[message.type]}>
      {message.text}
    </Notice>
  );
}

/** Avatar with add/change/remove; the file input keeps its accessible name for e2e. */
function ProfilePhotoControl({
  hasPhoto,
  userName,
  photoDataUrl,
  onSave,
}: {
  hasPhoto: boolean;
  userName: string;
  photoDataUrl?: string | null;
  onSave: (photoDataUrl: string | null) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Which press is running: only its own button shows the wait.
  const [running, setRunning] = useState<"upload" | "remove" | null>(null);
  const isBusy = running !== null;
  const [error, setError] = useState<string | null>(null);

  const save = async (next: string | null) => {
    setRunning("remove");
    setError(null);
    try {
      await onSave(next);
    } catch (saveError) {
      setError(describeFailure(saveError));
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className="account-stack">
      <div className="account-photo">
        <Avatar name={userName} src={photoDataUrl ?? undefined} size="lg" tone="self" />
        <div className="account-photo__body">
          <strong className="ds-text-ui">Profile photo</strong>
          <span className="ds-text-caption">JPEG, PNG or WebP. Shown on your profile and pieces.</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Choose profile photo for ${userName}`}
            className="ds-visually-hidden"
            disabled={isBusy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setRunning("upload");
              setError(null);
              prepareProfilePhoto(file)
                .then(onSave)
                .catch((photoError: unknown) => {
                  setError(
                    photoError instanceof Error
                      ? photoError.message
                      : "Photo could not be prepared.",
                  );
                })
                .finally(() => setRunning(null));
            }}
          />
          <div className="account-actions">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isBusy}
              loading={running === "upload"}
              loadingLabel={<><AddPhotoIcon aria-hidden="true" />Uploading…</>}
              onClick={() => inputRef.current?.click()}
            >
              <AddPhotoIcon aria-hidden="true" />
              {hasPhoto ? "Change photo" : "Add photo"}
            </Button>
            {hasPhoto && (
              <Button
                type="button"
                variant="danger-quiet"
                size="sm"
                disabled={isBusy}
                loading={running === "remove"}
                loadingLabel={<><RemoveIcon aria-hidden="true" />Removing…</>}
                onClick={() => void save(null)}
              >
                <RemoveIcon aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>
      {error && <Notice tone="danger" title="Photo not saved">{error}</Notice>}
    </div>
  );
}

export function SettingsPage() {
  const {
    user,
    profile,
    isLoading: authLoading,
    updateProfile,
    updateEmail,
    updatePassword,
    resendVerificationEmail,
    deleteAccount,
    refreshProfile,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [displayName, setDisplayName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  useEffect(() => {
    if (!profileSaved) return undefined;
    const timer = window.setTimeout(() => setProfileSaved(false), BUTTON_TIMING.doneHold);
    return () => window.clearTimeout(timer);
  }, [profileSaved]);
  const [message, setMessage] = useState<Message | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);
  const [emailMessage, setEmailMessage] = useState<Message | null>(null);

  const [isEditingPassword, setIsEditingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<Message | null>(null);

  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<Message | null>(null);

  // Refresh the cached emailVerified flag once on mount — the value on
  // `auth.currentUser` is whatever it was at sign-in time.
  useEffect(() => {
    if (user && !user.emailVerified) {
      user.reload().catch(() => {});
    }
  }, [user]);

  // Redirect if not logged in
  useEffect(() => {
    if (!authLoading && !user) {
      navigate(loginHref(location.pathname + location.search), { replace: true });
    }
  }, [authLoading, user, navigate, location.pathname, location.search]);

  // Initialize form with current profile
  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || "");
    }
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setIsSaving(true);

    const { error } = await updateProfile({ display_name: displayName.trim() });

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      // The button stays in view: its ✓ "Saved" confirms it (no toast as well).
      setProfileSaved(true);
    }

    setIsSaving(false);
  };

  const handleDeleteAccount = async () => {
    setIsDeletingAccount(true);
    setDeleteError(null);
    const { error } = await deleteAccount();
    if (error) {
      setDeleteError(error.message);
      setIsDeletingAccount(false);
    } else {
      navigate("/", { replace: true });
    }
  };

  const handlePhotoSave = async (photoDataUrl: string | null) => {
    await saveProfilePhoto(photoDataUrl);
    await refreshProfile();
  };

  const resetEmailForm = () => {
    setIsEditingEmail(false);
    setNewEmail("");
    setEmailPassword("");
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMessage(null);

    const trimmed = newEmail.trim();
    if (!trimmed || trimmed === user?.email) {
      setEmailMessage({ type: "error", text: "Enter a different email address." });
      return;
    }

    setIsUpdatingEmail(true);
    const { error } = await updateEmail(trimmed, emailPassword);
    setIsUpdatingEmail(false);

    if (error) {
      setEmailMessage({ type: "error", text: error.message });
      return;
    }

    setEmailMessage({
      type: "success",
      text: `Verification link sent to ${trimmed}. Your sign-in email stays ${user?.email} until you click the link in that inbox.`,
    });
    resetEmailForm();
  };

  const resetPasswordForm = () => {
    setIsEditingPassword(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword.length < 6) {
      setPasswordMessage({
        type: "error",
        text: "New password must be at least 6 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: "error", text: "New passwords don’t match." });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordMessage({
        type: "error",
        text: "New password must be different from your current one.",
      });
      return;
    }

    setIsUpdatingPassword(true);
    const { error } = await updatePassword(currentPassword, newPassword);
    setIsUpdatingPassword(false);

    if (error) {
      setPasswordMessage({ type: "error", text: error.message });
      return;
    }

    toast({ message: "Password updated" });
    resetPasswordForm();
  };

  const handleResendVerification = async () => {
    setVerificationMessage(null);
    setIsSendingVerification(true);
    const { error } = await resendVerificationEmail();
    setIsSendingVerification(false);
    if (error) {
      setVerificationMessage({ type: "error", text: error.message });
    } else {
      setVerificationMessage({
        type: "success",
        text: `Verification link sent to ${user?.email}. Check your inbox (and spam).`,
      });
    }
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(authLoading);
  if (pageGate.holding || authLoading) {
    return (
      <PageSkeleton maxWidth="2xl" title="Account" label="Loading account" variant="lines" />
    );
  }

  if (!user) {
    return null;
  }

  const userName = displayName || user.email || "User";

  return (
    <PageLayout maxWidth="2xl" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        title="Account"
        actions={
          <Link
            to={`/user/${user.uid}`}
            className="ds-button ds-button--secondary ds-button--md"
          >
            View your profile
          </Link>
        }
      />

      {!user.emailVerified && (
        <Notice
          tone="warning"
          title="Your email isn’t verified yet."
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleResendVerification}
              loading={isSendingVerification}
              loadingLabel="Sending…"
            >
              Resend verification email
            </Button>
          }
        >
          We sent a verification link to {user.email} when you signed up.
          If you didn’t get it, resend it.
        </Notice>
      )}
      <MessageNotice message={verificationMessage} titles={{ success: "Link sent", error: "Link not sent" }} />

      <Panel title="Profile" shape="feature">
        <div className="account-stack">
          <ProfilePhotoControl
            hasPhoto={!!profile?.photo_data_url}
            userName={userName}
            photoDataUrl={profile?.photo_data_url}
            onSave={handlePhotoSave}
          />
          <form onSubmit={handleSubmit} className="account-stack account-divided">
            <FieldRow
              stack="compact"
              action={
                <Button
                  type="submit"
                  loading={isSaving}
                  loadingLabel="Saving…"
                  done={profileSaved}
                  doneLabel="Saved"
                  disabled={!profileSaved && displayName.trim() === profile?.display_name}
                >
                  Save changes
                </Button>
              }
            >
              <TextField
                id="displayName"
                label="Display name"
                autoComplete="nickname"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                hint="Shown on your results, pieces and profile."
              />
            </FieldRow>
            <MessageNotice message={message} titles={{ success: "Profile saved", error: "Profile not saved" }} />
          </form>
        </div>
      </Panel>

      <Panel title="Sign-in">
        <div className="account-rows">
          <div className="account-row">
            <div className="account-row__head">
              <div className="account-row__text">
                <strong>Email</strong>
                <span className="account-row__value">
                  <span className="account-break">{user.email}</span>
                  {user.emailVerified ? (
                    <Status tone="ok">Verified</Status>
                  ) : (
                    <Status tone="warn">Not verified</Status>
                  )}
                </span>
              </div>
              {!isEditingEmail && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIsEditingEmail(true);
                    setEmailMessage(null);
                  }}
                >
                  Change email
                </Button>
              )}
            </div>
            <MessageNotice message={emailMessage} titles={{ success: "Check your inbox", error: "Email not changed" }} />
            {isEditingEmail && (
              <form onSubmit={handleEmailSubmit} className="ds-inset account-stack">
                <TextField
                  id="newEmail"
                  label="New email"
                  type="email"
                  autoComplete="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  autoFocus
                />
                <PasswordField
                  id="emailPassword"
                  label="Current password"
                  autoComplete="current-password"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  required
                  hint="We’ll email a confirmation link to the new address. Your current email keeps working until you click that link."
                />
                <div className="account-actions account-actions--end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      resetEmailForm();
                      setEmailMessage(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={isUpdatingEmail}
                    loadingLabel="Sending…"
                    disabled={!newEmail.trim() || !emailPassword}
                  >
                    Send verification link
                  </Button>
                </div>
              </form>
            )}
          </div>

          <div className="account-row">
            <div className="account-row__head">
              <div className="account-row__text">
                <strong>Password</strong>
                <span className="account-row__value">Used with your email to sign in.</span>
              </div>
              {!isEditingPassword && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIsEditingPassword(true);
                    setPasswordMessage(null);
                  }}
                >
                  Change password
                </Button>
              )}
            </div>
            <MessageNotice message={passwordMessage} titles={{ success: "Password changed", error: "Password not changed" }} />
            {isEditingPassword && (
              <form onSubmit={handlePasswordSubmit} className="ds-inset account-stack">
                <PasswordField
                  id="currentPassword"
                  label="Current password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoFocus
                />
                <PasswordField
                  id="newPassword"
                  label="New password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  hint="At least 6 characters."
                />
                <PasswordField
                  id="confirmNewPassword"
                  label="Confirm new password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
                <div className="account-actions account-actions--end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      resetPasswordForm();
                      setPasswordMessage(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={isUpdatingPassword}
                    loadingLabel="Updating…"
                    disabled={!currentPassword || !newPassword || !confirmPassword}
                  >
                    Update password
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </Panel>

      <AppearanceSettings appName="Glaze Library" />

      <DesignSwitch />

      <Panel title="Delete account">
        <div className="account-row__head">
          <p className="ds-text-body account-muted">
            Permanently delete your account and all associated data. This cannot be undone.
          </p>
          <Button
            type="button"
            variant="danger-quiet"
            onClick={() => {
              setDeleteError(null);
              setShowDeleteConfirm(true);
            }}
          >
            Delete account
          </Button>
        </div>
      </Panel>

      <ConfirmDialog
        open={showDeleteConfirm}
        tone="danger"
        title="Delete your account?"
        description="Your account and all associated data are permanently deleted. This cannot be undone."
        confirmLabel="Delete account"
        busy={isDeletingAccount}
        busyLabel="Deleting…"
        onConfirm={() => void handleDeleteAccount()}
        onCancel={() => {
          setShowDeleteConfirm(false);
          setDeleteError(null);
        }}
      >
        {deleteError ? <Notice tone="danger" title="Account not deleted">{deleteError}</Notice> : undefined}
      </ConfirmDialog>
    </PageLayout>
  );
}
