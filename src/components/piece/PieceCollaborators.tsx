import { useDeferredValue, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmailIcon, PersonAddIcon, PersonRemoveIcon, RevokeIcon } from "@tatious/icons";
import {
  Avatar,
  Button,
  FieldRow,
  Ledger,
  Panel,
  Skeleton,
  Spinner,
  Status,
  TextField,
  useConfirm,
  useLoadingGate,
  useToast,
} from "@tatious/ui";
import { describeFailure } from "../../lib/failure";
import {
  invitePieceCollaborator,
  listPieceCollaborators,
  removePieceCollaborator,
  restorePieceCollaborator,
  searchPiecePeople,
} from "../../api/piecesApi";
import type { PieceCollaborator, UserSummary } from "../../types/models";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owner-only panel: invite editors by name or email, and manage them. */
export function PieceCollaborators({ pieceId }: { pieceId: string }) {
  const toast = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const searchId = useId();
  const queryClient = useQueryClient();
  const queryKey = ["pieces", "collaborators", pieceId] as const;
  const [search, setSearch] = useState("");
  const [selectedPerson, setSelectedPerson] = useState<UserSummary | null>(null);
  const [isPickerFocused, setIsPickerFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search.trim());
  const { data: collaborators = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => listPieceCollaborators(pieceId),
  });
  const peopleGate = useLoadingGate(isLoading);
  const { data: people = [], isFetching: isSearching } = useQuery({
    queryKey: ["pieces", "people", pieceId, deferredSearch],
    queryFn: () => searchPiecePeople(pieceId, deferredSearch),
    enabled: deferredSearch.length >= 2 && !selectedPerson,
  });
  const invite = useMutation({
    mutationFn: (person: { userId: string } | { email: string }) =>
      invitePieceCollaborator(pieceId, person),
    onSuccess: () => {
      setSearch("");
      setSelectedPerson(null);
      toast({ message: "Invitation sent" });
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setError(describeFailure(err, "Check your connection, then send it again."));
    },
  });
  const remove = useMutation({
    mutationFn: (collaborator: PieceCollaborator) =>
      removePieceCollaborator(pieceId, collaborator.userId),
    onSuccess: (_, collaborator) => {
      queryClient.invalidateQueries({ queryKey });
      // The removed row's ⋯ menu took focus with it: land on the invite field.
      document.getElementById(searchId)?.focus();
      const pending = collaborator.status === "pending";
      toast({
        message: pending
          ? "Invitation cancelled"
          : `Removed ${collaborator.profile.displayName}`,
        action: {
          label: "Undo",
          onAction: () => {
            restorePieceCollaborator(pieceId, collaborator.userId)
              .then(() => queryClient.invalidateQueries({ queryKey }))
              .catch((err) =>
                toast({
                  message: `${pending ? "Invitation" : collaborator.profile.displayName} not restored. ${describeFailure(err)}`,
                  tone: "danger",
                }),
              );
          },
        },
      });
    },
    onError: (_, collaborator) =>
      toast({
        message: collaborator.status === "pending" ? "Invitation not cancelled" : `${collaborator.profile.displayName} not removed`,
        tone: "danger",
        action: { label: "Try again", onAction: () => remove.mutate(collaborator) },
      }),
  });

  const confirmRemove = async (collaborator: PieceCollaborator) => {
    if (remove.isPending) return;
    const pending = collaborator.status === "pending";
    const name = collaborator.profile.displayName;
    const ok = await confirm(
      pending
        ? {
            title: `Cancel ${name}'s invitation?`,
            description: "They can't accept it any more. You can invite them again later.",
            confirmLabel: "Cancel invitation",
            cancelLabel: "Keep invitation",
            tone: "danger",
          }
        : {
            title: `Remove ${name}?`,
            description: "They can no longer edit this piece. You can invite them again later.",
            confirmLabel: "Remove editor",
            tone: "danger",
          },
    );
    if (ok) remove.mutate(collaborator);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = search.trim();
    const target = selectedPerson
      ? { userId: selectedPerson.userId }
      : EMAIL_PATTERN.test(trimmed)
        ? { email: trimmed }
        : null;
    if (!target || invite.isPending) return;
    setError(null);
    invite.mutate(target);
  };

  const canInvite = !!selectedPerson || EMAIL_PATTERN.test(search.trim());
  const showPicker =
    isPickerFocused && !selectedPerson && deferredSearch.length >= 2;
  const activePerson = people[activeIndex];

  const choosePerson = (person: UserSummary) => {
    setSelectedPerson(person);
    setSearch(person.displayName);
    setIsPickerFocused(false);
  };

  return (
    <Panel
      title="People"
      description="Editors can change this piece, but only you can archive or delete it."
    >
      <form onSubmit={submit} className="pieces-people__form">
        <FieldRow
          stack="compact"
          action={
            <Button
              type="submit"
              disabled={!canInvite}
              loading={invite.isPending}
              loadingLabel={<><PersonAddIcon aria-hidden="true" />Inviting…</>}
            >
              <PersonAddIcon aria-hidden="true" />
              Invite
            </Button>
          }
        >
          <div className="pieces-people__picker">
            <TextField
              id={searchId}
              label="Search people or enter email"
              type="text"
              autoComplete="off"
              value={search}
              error={error}
              onFocus={() => setIsPickerFocused(true)}
              onBlur={() => setIsPickerFocused(false)}
              onChange={(event) => {
                setSearch(event.target.value);
                setSelectedPerson(null);
                setIsPickerFocused(true);
                setActiveIndex(0);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (!showPicker) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveIndex((index) =>
                    people.length ? (index + 1) % people.length : 0,
                  );
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveIndex((index) =>
                    people.length ? (index - 1 + people.length) % people.length : 0,
                  );
                } else if (event.key === "Enter" && activePerson) {
                  event.preventDefault();
                  choosePerson(activePerson);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setIsPickerFocused(false);
                }
              }}
              placeholder="Name or email address"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showPicker}
              aria-controls="piece-people-listbox"
              aria-activedescendant={
                showPicker && activePerson
                  ? `piece-person-${activePerson.userId}`
                  : undefined
              }
            />
            {showPicker && (
              <div
                id="piece-people-listbox"
                role="listbox"
                aria-label="People"
                className="ds-popover pieces-people__listbox"
              >
                {isSearching ? (
                  // The listbox's own wait: the spinner and its caption appear after 300 ms.
                  <p className="pieces-people__hint">
                    <Spinner caption="Searching…" layout="inline" size="sm" />
                  </p>
                ) : people.length > 0 ? (
                  people.map((person, index) => (
                    <button
                      key={person.userId}
                      id={`piece-person-${person.userId}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choosePerson(person)}
                      className="ds-popover__item pieces-people__option"
                    >
                      <Avatar
                        name={person.displayName}
                        src={person.photoDataUrl ?? undefined}
                        size="sm"
                      />
                      <span className="pieces-people__option-text">
                        <span className="truncate">{person.displayName}</span>
                        {person.email && (
                          <span className="pieces-people__option-meta truncate">
                            {person.email}
                          </span>
                        )}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="pieces-people__hint">
                    {EMAIL_PATTERN.test(search.trim())
                      ? "Press Invite to use this email"
                      : "No matching people"}
                  </p>
                )}
              </div>
            )}
          </div>
        </FieldRow>
      </form>

      {peopleGate.holding ? (
        <Skeleton lines={2} label="Loading people" />
      ) : collaborators.length > 0 ? (
        <Ledger
          ariaLabel="Editors and invitations"
          items={collaborators.map((collaborator) => {
            const pending = collaborator.status === "pending";
            const name = collaborator.profile.displayName;
            return {
              id: collaborator.userId,
              leading: pending ? (
                <Avatar name={name} size="md" tone="invited" initials={<EmailIcon aria-hidden="true" />} />
              ) : (
                <Avatar
                  name={name}
                  src={collaborator.profile.photoDataUrl ?? undefined}
                  size="md"
                />
              ),
              title: name,
              textValue: name,
              meta: collaborator.profile.email || undefined,
              status: pending ? (
                <Status tone="info">Invitation pending</Status>
              ) : (
                <Status tone="ok">Can edit</Status>
              ),
              menuDescription: pending ? "Invitation · Pending" : "Editor · Can edit",
              rowActions: [
                pending
                  ? {
                      id: "cancel",
                      label: "Cancel invitation…",
                      icon: <RevokeIcon aria-hidden="true" />,
                      tone: "danger" as const,
                      onSelect: () => void confirmRemove(collaborator),
                    }
                  : {
                      id: "remove",
                      label: "Remove editor…",
                      icon: <PersonRemoveIcon aria-hidden="true" />,
                      tone: "danger" as const,
                      onSelect: () => void confirmRemove(collaborator),
                    },
              ],
            };
          })}
        />
      ) : null}
      {confirmDialog}
    </Panel>
  );
}
