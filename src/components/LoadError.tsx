/**
 * A failed load: a danger Notice with Try again, in place of the content (and
 * never an empty state, which would say the person's things are gone).
 */

import { useState } from "react";
import { Button, Notice } from "@tatious/ui";

export function LoadError({
  title,
  onRetry,
  retrying = false,
}: {
  title: string;
  onRetry: () => void;
  /** A refetch is running; it shows on Try again only when Try again started it. */
  retrying?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  const [wasRetrying, setWasRetrying] = useState(retrying);
  if (wasRetrying !== retrying) {
    setWasRetrying(retrying);
    if (!retrying) setPressed(false);
  }
  return (
    <Notice
      tone="danger"
      title={title}
      action={
        <Button
          size="sm"
          variant="secondary"
          loading={pressed && retrying}
          loadingLabel="Retrying…"
          onClick={() => {
            setPressed(true);
            onRetry();
          }}
        >
          Try again
        </Button>
      }
    >
      Check your connection and try again.
    </Notice>
  );
}
