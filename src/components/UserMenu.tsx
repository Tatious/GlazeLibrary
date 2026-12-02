/**
 * Account menu for the top bar: the shared AccountMenu (an anchored popover
 * on wide screens, the slide-up sheet on phones), with the person's identity,
 * then Your profile, Your results, Account settings, Admin (admins), and Sign out,
 * which stays open and busy while it runs. Signed out, a quiet "Sign in"
 * that comes back to this page after signing in (its icon alone on phones, so large
 * text never clips it).
 */

import { Link, useLocation, useNavigate } from "react-router-dom";
import { AccountIcon, AdministratorIcon, GalleryIcon, SettingsIcon, SignInIcon } from "@tatious/icons";
import { AccountMenu, useIsCompact } from "@tatious/ui";
import { useAuth } from "../hooks/useAuth";
import { loginHref } from "../lib/loginRedirect";

export function UserMenu() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isCompact = useIsCompact();

  // Not logged in: a quiet sign-in action, like the other top-bar utilities.
  if (!user) {
    const signInHref = loginHref(location.pathname + location.search);
    return isCompact ? (
      <Link
        to={signInHref}
        aria-label="Sign in"
        title="Sign in"
        className="ds-icon-button ds-icon-button--ghost gl-sign-in"
      >
        <SignInIcon aria-hidden="true" />
      </Link>
    ) : (
      <Link
        to={signInHref}
        className="ds-button ds-button--ghost ds-button--sm gl-sign-in"
      >
        <SignInIcon aria-hidden="true" />
        Sign in
      </Link>
    );
  }

  const displayName =
    profile?.display_name || user.email?.split("@")[0] || "User";

  const link = (label: string, href: string, icon: React.ReactNode) => ({
    label,
    icon,
    href,
    onSelect: () => navigate(href),
  });

  return (
    <AccountMenu
      user={{
        name: displayName,
        email: user.email ?? undefined,
        photo: profile?.photo_data_url ?? undefined,
      }}
      roleLabel={isAdmin ? "Administrator" : "Member"}
      links={[
        link("Your profile", `/user/${user.uid}`, <AccountIcon aria-hidden="true" />),
        link("Your results", "/my/uploads", <GalleryIcon aria-hidden="true" />),
        link("Account settings", "/settings", <SettingsIcon aria-hidden="true" />),
        ...(isAdmin ? [link("Admin", "/admin", <AdministratorIcon aria-hidden="true" />)] : []),
      ]}
      onSignOut={async () => {
        await signOut();
        navigate("/glazes");
      }}
    />
  );
}
