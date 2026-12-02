/**
 * App chrome: the design system's AppShell (top bar on wide screens, bottom
 * tabs on phones) wired to react-router. Collections and Pieces are
 * user-scoped, so they appear only once a signed-in user has resolved.
 * Share results is the app's one main action (a primary button after the
 * sections, the raised centre tab on phones). Task screens on phones (Share
 * results, Discover) hide the tab bar so their own actions take its place.
 */

import { type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AppShell, useIsCompact, type AppNavItem } from "@tatious/ui";
import { CollectionsIcon, CombinationsIcon, GlazesIcon, PiecesIcon, UploadIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import { UserMenu } from "./UserMenu";

const SECTIONS = [
  { id: "glazes", label: "Glazes", href: "/glazes", match: "/glaze", icon: <GlazesIcon aria-hidden="true" /> },
  { id: "combinations", label: "Combinations", shortLabel: "Combos", href: "/combinations", match: "/combination", icon: <CombinationsIcon aria-hidden="true" /> },
  { id: "collections", label: "Collections", href: "/collections", match: "/collection", icon: <CollectionsIcon aria-hidden="true" />, signedIn: true },
  { id: "pieces", label: "Pieces", href: "/pieces", match: "/piece", icon: <PiecesIcon aria-hidden="true" />, signedIn: true },
] as const;

/** Phone task screens: the tab bar steps aside for their own actions. */
const TASK_PATHS = ["/upload", "/discover/use"];

export function AppFrame({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isLoading } = useAuth();
  const signedIn = !isLoading && Boolean(user);
  const items: AppNavItem[] = SECTIONS
    .filter((section) => !("signedIn" in section) || signedIn)
    .map(({ id, label, href, icon, ...rest }) => ({
      id,
      label,
      href,
      icon,
      ...("shortLabel" in rest ? { shortLabel: rest.shortLabel } : {}),
    }));
  const current = location.pathname === "/upload"
    ? "share"
    : SECTIONS.find((section) => location.pathname.startsWith(section.match))?.id;
  const isCompact = useIsCompact();
  const task = isCompact && TASK_PATHS.includes(location.pathname);

  return (
    <AppShell
      appName="Glaze Library"
      homeHref="/glazes"
      items={items}
      current={current}
      onNavigate={(id) => {
        const section = SECTIONS.find((item) => item.id === id);
        if (section) navigate(section.href);
      }}
      primaryAction={{
        id: "share",
        label: "Share results",
        // The phone tab's visible text; the name stays "Share results".
        shortLabel: "Share",
        // Posting results uploads photos: the straight upload arrow, not the share glyph.
        icon: <UploadIcon aria-hidden="true" />,
        href: "/upload",
        onSelect: () => navigate("/upload"),
      }}
      task={task}
      actions={<UserMenu />}
    >
      {children}
    </AppShell>
  );
}
