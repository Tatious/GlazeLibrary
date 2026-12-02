/**
 * The one not-found shape (x-journeys-04, @tatious/ui NotFoundPage) on a
 * Glaze page: the standard header names what's missing and the way back. A
 * missing item carries the back link to its list; an unknown address offers
 * one way home ("Go to Glazes") instead of silently becoming the catalog.
 */

import { useNavigate } from "react-router-dom";
import { NotFoundPage as SharedNotFoundPage } from "@tatious/ui";
import { PageLayout } from "./PageLayout";

interface NotFoundPageProps {
  /** "<Thing> not found"; defaults to "Page not found". */
  title?: string;
  /** The list the item belongs to. */
  back?: { label: string; href: string };
}

export function NotFoundPage({ title, back }: NotFoundPageProps) {
  const navigate = useNavigate();
  return (
    <PageLayout>
      <SharedNotFoundPage
        title={title}
        back={back ? { ...back, onSelect: () => navigate(back.href) } : undefined}
        home={back ? undefined : { label: "Glazes", href: "/glazes", onSelect: () => navigate("/glazes") }}
      />
    </PageLayout>
  );
}
