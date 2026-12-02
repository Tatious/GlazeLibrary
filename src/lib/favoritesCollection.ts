/**
 * Favorites as the first collection (glaze-intent-05): every heart is a
 * one-tap save, so the hearted glazes and combinations show on Collections
 * like any other collection. It's built from the favorites config, so it
 * can't be renamed or deleted; un-hearting is how an item leaves it.
 */

import type { Collection, MyGlazesConfig } from "../types/models";

export const FAVORITES_ID = "favorites";

export function favoritesCollection(config: Pick<MyGlazesConfig, "glazes" | "favoriteCombinations" | "lastUpdated">): Collection {
  const at = config.lastUpdated || new Date(0).toISOString();
  const glazes = Object.entries(config.glazes)
    .filter(([, entry]) => entry.favorite)
    .map(([id]) => ({ type: "glaze" as const, id, likedAt: at }));
  const combinations = (config.favoriteCombinations ?? []).map((id) => ({
    type: "combination" as const,
    id,
    likedAt: at,
  }));
  return {
    id: FAVORITES_ID,
    name: "Favorites",
    createdAt: at,
    updatedAt: at,
    likes: [...glazes, ...combinations],
  };
}
