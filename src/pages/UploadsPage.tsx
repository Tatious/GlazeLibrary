/**
 * Your results (/my/uploads, also /my/results)
 * Every result the signed-in user has shared (layered combinations AND
 * single-glaze results) as a grid of photo cards.
 */

import { Link, useLocation, useNavigate } from "react-router-dom";
import { EmptyState, PageHeader, Tag, useLoadingGate } from "@tatious/ui";
import { CardsSkeleton } from "../components/CardsSkeleton";
import { AddIcon, ImageIcon } from "@tatious/icons";
import { useGlazes } from "../hooks/useGlazeData";
import { useUserUploads } from "../hooks/useUploads";
import { toUploadCard } from "../api/uploadsApi";
import { useAuth } from "../hooks/useAuth";
import { PageLayout } from "../components/PageLayout";
import { prefixCdnUrl } from "../utils/glazeUtils";
import { loginHref } from "../lib/loginRedirect";

export function UploadsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: glazes = [] } = useGlazes();
  const { data: uploads = [], isLoading } = useUserUploads(user?.uid);

  const cards = uploads.map((u) => toUploadCard(u, glazes));
  const totalEntries = cards.length;

  // The page's skeleton keeps the loading rule (never under 300 ms, then at least 500 ms); the content then settles in.
  const pageGate = useLoadingGate(isLoading);
  if (!user) {
    return (
      <PageLayout maxWidth="2xl">
        <EmptyState
          centered
          title="Sign in to see your results"
          action={
            <Link to={loginHref(location.pathname + location.search)} className="ds-button ds-button--primary ds-button--md">
              Sign in
            </Link>
          }
        />
      </PageLayout>
    );
  }

  if (pageGate.holding || isLoading) {
    return (
      <PageLayout maxWidth="2xl">
        <PageHeader title="Your results" />
        <CardsSkeleton count={4} label="Loading results" />
      </PageLayout>
    );
  }

  return (
    <PageLayout maxWidth="2xl" className={pageGate.settle ? "gl-page-arrive" : undefined}>
      <PageHeader
        back={{
          label: "Profile",
          href: `/user/${user.uid}`,
          onSelect: () => navigate(`/user/${user.uid}`),
        }}
        title="Your results"
        description={totalEntries > 0 ? `${totalEntries} result${totalEntries === 1 ? "" : "s"}` : undefined}
        actions={
          cards.length > 0 ? (
            <Link to="/upload" className="ds-button ds-button--primary ds-button--md">
              <AddIcon aria-hidden="true" />
              Share a result
            </Link>
          ) : undefined
        }
      />

      {cards.length === 0 ? (
        <EmptyState
          title="No results yet"
          description="Photos of your fired tests show up here."
          action={
            <Link to="/upload" className="ds-button ds-button--primary ds-button--md">
              Share your first result
            </Link>
          }
        />
      ) : (
        <ul className="ds-cards gl-photo-cards" aria-label="Your results">
          {cards.map((card) => (
            <li key={card.entryId}>
              <Link to={card.linkTo} className="ds-card gl-photo-card">
                <div className="ds-card__media ds-card__media--bleed">
                  {card.imageUrl ? (
                    <img
                      src={prefixCdnUrl(card.imageUrl)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="gl-photo-card__empty">
                      <ImageIcon aria-hidden="true" />
                    </span>
                  )}
                </div>
                <h2 className="ds-card__title">{card.displayName}</h2>
                <span className="ds-card__meta">
                  {card.isSingleGlaze && <Tag>Single</Tag>}
                  {card.meta}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageLayout>
  );
}
