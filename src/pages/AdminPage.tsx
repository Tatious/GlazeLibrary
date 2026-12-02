/**
 * Admin Page
 * Admin-only features: invite codes (built like Accounts' invite links: who
 * redeemed a code is a person row under it) and the People list.
 */

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Avatar,
  Button,
  ConfirmDialog,
  EmptyState,
  Ledger,
  Notice,
  PageHeader,
  Panel,
  RedeemerList,
  formatDate,
  useCopy,
  useToast,
  type LedgerItem,
  useLoadingGate,
} from "@tatious/ui";
import { AddIcon, AdministratorIcon, CopyIcon, DeleteIcon, RevokeAdminIcon, RevokeIcon } from "@tatious/icons";
import { useAuth } from "../hooks/useAuth";
import {
  createInviteCode as createInviteCodeApi,
  deleteUser as deleteUserApi,
  listInviteCodes,
  listUsers,
  revokeInviteCode as revokeInviteCodeApi,
  updateUserRole,
} from "../api/adminApi";
import { PageLayout } from "../components/PageLayout";
import type { InviteCode, Profile } from "../types/firestore";
import { PageSkeleton } from "../components/PageSkeleton";
import { describeFailure } from "../lib/failure";

const userName = (user: Profile) => user.display_name || "Unnamed";
const inviteLink = (code: string) => `${window.location.origin}/signup?code=${code}`;

/** Copy link confirms on the button itself: ✓ "Link copied" (x-patterns-02). */
function CopyLinkButton({ code }: { code: string }) {
  const copy = useCopy();
  const toast = useToast();
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      done={copy.done}
      doneLabel="Link copied"
      onClick={() => {
        void copy.copy(inviteLink(code)).then((copied) => {
          if (!copied) toast({ tone: "danger", message: "Link not copied. Select the code and copy it instead." });
        });
      }}
    >
      <CopyIcon aria-hidden="true" />
      Copy link
    </Button>
  );
}

export function AdminPage() {
  const { user: currentUser, isAdmin, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("Admin data not loaded");
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [confirmRevokeCodeId, setConfirmRevokeCodeId] = useState<string | null>(null);
  const [isRevokingCode, setIsRevokingCode] = useState(false);
  // Role changes confirm first: they change what someone can do.
  const [confirmRoleUserId, setConfirmRoleUserId] = useState<string | null>(null);
  const [isChangingRole, setIsChangingRole] = useState(false);

  // Redirect if not admin
  useEffect(() => {
    if (!authLoading && !isAdmin) {
      navigate("/glazes", { replace: true });
    }
  }, [authLoading, isAdmin, navigate]);

  // Fetch data
  useEffect(() => {
    if (!isAdmin) return;

    async function fetchData() {
      setIsLoading(true);
      setError(null);

      try {
        // Fetch invite codes via server endpoint (requires admin auth)
        const codes = await listInviteCodes();
        setInviteCodes(codes);

        // Fetch all profiles via server endpoint (also admin-gated; the page
        // used to read Firestore directly which bypassed the API layer).
        const profiles = await listUsers();
        setUsers(profiles);
      } catch (err) {
        setError(describeFailure(err, "Check your connection, then reload the page."));
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [isAdmin]);

  // Generate new invite code
  const generateInviteCode = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      // Generate a random code (8 characters, alphanumeric)
      const code = Array.from(crypto.getRandomValues(new Uint8Array(4)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();

      const newCode = await createInviteCodeApi(code);
      setInviteCodes((prev) => [newCode, ...prev]);
      // Offer the link straight away. Writing to the clipboard needs a press,
      // so the copy happens on the toast's action.
      toast({
        message: `Invite code ${newCode.code} created`,
        action: { label: "Copy link", onAction: () => copyInviteLink(newCode.code) },
      });
    } catch (err) {
      setError(describeFailure(err));
      setErrorTitle("Code not generated");
    } finally {
      setIsGenerating(false);
    }
  };

  // From a toast or a ⋯ menu row, whose surface closes: a toast confirms.
  const copyInviteLink = (code: string) => {
    navigator.clipboard.writeText(inviteLink(code)).then(
      () => toast({ message: "Link copied" }),
      () => toast({ message: "Link not copied. Select the code and copy it instead.", tone: "danger" }),
    );
  };

  const copyInviteCode = (code: string) => {
    navigator.clipboard.writeText(code).then(
      () => toast({ message: "Code copied" }),
      () => toast({ message: "Code not copied. Select it and copy it instead.", tone: "danger" }),
    );
  };

  // Toggle admin status (after the confirm)
  const toggleAdmin = async (target: Profile) => {
    const newRole = target.role === "admin" ? "user" : "admin";
    setIsChangingRole(true);
    setError(null);
    try {
      await updateUserRole(target.id, newRole);
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, role: newRole } : u)),
      );
      setConfirmRoleUserId(null);
      toast({
        message:
          newRole === "admin"
            ? `${userName(target)} is now an admin`
            : `${userName(target)} is no longer an admin`,
      });
    } catch (err) {
      setError(describeFailure(err));
    } finally {
      setIsChangingRole(false);
    }
  };

  // Delete a user account
  const deleteUser = async (userId: string) => {
    setIsDeletingUser(true);
    setError(null);
    try {
      await deleteUserApi(userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setConfirmDeleteUserId(null);
    } catch (err) {
      setError(describeFailure(err));
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Revoke an invite code
  const revokeInviteCode = async (codeId: string) => {
    setIsRevokingCode(true);
    setError(null);
    try {
      await revokeInviteCodeApi(codeId);
      setInviteCodes((prev) => prev.filter((c) => c.id !== codeId));
      setConfirmRevokeCodeId(null);
    } catch (err) {
      setError(describeFailure(err));
    } finally {
      setIsRevokingCode(false);
    }
  };

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(authLoading || isLoading);
  if (pageGate.holding || authLoading || isLoading) {
    return (
      <PageSkeleton maxWidth="7xl" title="Admin dashboard" label="Loading admin dashboard" />
    );
  }

  if (!isAdmin) {
    return null;
  }

  // One grammar with Accounts' invite links: no state pills; a used code
  // shows who joined with it as a person row.
  const codeItems: LedgerItem[] = inviteCodes.map((code) => {
    const redeemer = code.redeemed_by;
    return {
      id: code.id,
      title: <span className="account-code">{code.code}</span>,
      textValue: `Invite code ${code.code}`,
      meta: `Created ${formatDate(code.created_at)}`,
      // The row's job is sharing its link; the rest live in its ⋯ menu.
      primaryAction: code.used_by ? undefined : <CopyLinkButton code={code.code} />,
      menuDescription: `Invite code · Created ${formatDate(code.created_at)}`,
      rowActions: code.used_by
        ? undefined
        : [
            {
              id: "copy-code",
              label: "Copy code",
              icon: <CopyIcon aria-hidden="true" />,
              onSelect: () => copyInviteCode(code.code),
            },
            {
              id: "revoke",
              label: "Revoke code…",
              icon: <RevokeIcon aria-hidden="true" />,
              tone: "danger",
              onSelect: () => setConfirmRevokeCodeId(code.id),
            },
          ],
      below: redeemer ? (
        <RedeemerList
          ariaLabel={`Joined with ${code.code}`}
          people={[
            {
              id: redeemer.uid,
              name: redeemer.name,
              email: redeemer.email,
              at: code.used_at ?? code.created_at,
              removed: !redeemer.exists,
              href: redeemer.exists ? `/user/${redeemer.uid}` : undefined,
              onSelect: redeemer.exists ? () => navigate(`/user/${redeemer.uid}`) : undefined,
            },
          ]}
        />
      ) : undefined,
    };
  });

  const isSelf = (user: Profile) => user.id === currentUser?.uid;

  const userActions = (user: Profile) => [
    {
      id: "role",
      label: user.role === "admin" ? "Remove admin…" : "Make admin…",
      icon:
        user.role === "admin" ? (
          <RevokeAdminIcon aria-hidden="true" />
        ) : (
          <AdministratorIcon aria-hidden="true" />
        ),
      disabled: isSelf(user),
      description: isSelf(user) ? "You can't remove your own admin role" : undefined,
      onSelect: () => setConfirmRoleUserId(user.id),
    },
    {
      id: "delete",
      label: "Delete user…",
      icon: <DeleteIcon aria-hidden="true" />,
      tone: "danger" as const,
      disabled: isSelf(user),
      description: isSelf(user) ? "Delete your own account in Account settings" : undefined,
      onSelect: () => setConfirmDeleteUserId(user.id),
    },
  ];

  // People as person rows, like Accounts' People: the role is printed only
  // when it's the exception (Admin).
  const userItems: LedgerItem[] = users.map((user) => ({
    id: user.id,
    leading: <Avatar name={userName(user)} src={user.photo_data_url ?? undefined} size="sm" />,
    title: userName(user),
    textValue: userName(user),
    meta: [user.email, user.role === "admin" && "Admin", `Joined ${formatDate(user.created_at)}`]
      .filter(Boolean)
      .join(" · "),
    menuDescription: `${user.role === "admin" ? "Admin" : "Member"} · Joined ${formatDate(user.created_at)}`,
    href: `/user/${user.id}`,
    onSelect: () => navigate(`/user/${user.id}`),
    rowActions: userActions(user),
  }));

  const revokingCode = inviteCodes.find((c) => c.id === confirmRevokeCodeId);
  const deletingUser = users.find((u) => u.id === confirmDeleteUserId);
  const roleUser = users.find((u) => u.id === confirmRoleUserId);

  return (
    <PageLayout maxWidth="7xl" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader eyebrow="Admin" title="Admin dashboard" />

      {error && !confirmDeleteUserId && !confirmRevokeCodeId && !confirmRoleUserId && (
        <Notice tone="danger" title={errorTitle}>{error}</Notice>
      )}

      <Panel
        title="Invite codes"
        flush={inviteCodes.length > 0}
        actions={
          <Button
            type="button"
            size="sm"
            onClick={generateInviteCode}
            loading={isGenerating}
            loadingLabel={<><AddIcon aria-hidden="true" />Generating…</>}
          >
            <AddIcon aria-hidden="true" />
            Generate code
          </Button>
        }
      >
        {inviteCodes.length === 0 ? (
          <EmptyState
            title="No invite codes yet"
            description="Generate one to invite users."
          />
        ) : (
          <Ledger ariaLabel="Invite codes" items={codeItems} />
        )}
      </Panel>

      <Panel title={`People · ${users.length}`} flush={users.length > 0}>
        {users.length === 0 ? (
          <EmptyState title="No people yet" />
        ) : (
          <Ledger ariaLabel="People" items={userItems} />
        )}
      </Panel>

      <ConfirmDialog
        open={confirmRevokeCodeId !== null}
        tone="danger"
        title="Revoke this code?"
        description={`${revokingCode?.code ?? "This code"} will no longer work for signing up.`}
        confirmLabel="Revoke code"
        busy={isRevokingCode}
        busyLabel="Revoking…"
        onConfirm={() => {
          if (confirmRevokeCodeId) void revokeInviteCode(confirmRevokeCodeId);
        }}
        onCancel={() => {
          setConfirmRevokeCodeId(null);
          setError(null);
        }}
      >
        {error ? <Notice tone="danger" title="Code not revoked">{error}</Notice> : undefined}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmRoleUserId !== null}
        title={
          roleUser?.role === "admin"
            ? `Remove ${userName(roleUser)} as an admin?`
            : `Make ${roleUser ? userName(roleUser) : "this user"} an admin?`
        }
        description={
          roleUser?.role === "admin"
            ? "They keep their account but can no longer invite people or manage users."
            : "Admins can invite people, change roles, manage the studio inventory and delete accounts."
        }
        confirmLabel={roleUser?.role === "admin" ? "Remove admin" : "Make admin"}
        busy={isChangingRole}
        busyLabel={roleUser?.role === "admin" ? "Removing…" : "Saving…"}
        onConfirm={() => {
          if (roleUser) void toggleAdmin(roleUser);
        }}
        onCancel={() => {
          setConfirmRoleUserId(null);
          setError(null);
        }}
      >
        {error ? <Notice tone="danger" title="Role not changed">{error}</Notice> : undefined}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmDeleteUserId !== null}
        tone="danger"
        title="Delete this user?"
        description={`${deletingUser ? userName(deletingUser) : "This user"}’s account and data are permanently deleted.`}
        confirmLabel="Delete user"
        busy={isDeletingUser}
        busyLabel="Deleting…"
        onConfirm={() => {
          if (confirmDeleteUserId) void deleteUser(confirmDeleteUserId);
        }}
        onCancel={() => {
          setConfirmDeleteUserId(null);
          setError(null);
        }}
      >
        {error ? <Notice tone="danger" title="User not deleted">{error}</Notice> : undefined}
      </ConfirmDialog>
    </PageLayout>
  );
}
