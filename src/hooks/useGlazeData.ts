/**
 * TanStack Query hooks for glaze data
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useMemo, useCallback } from "react";
import { useToast } from "@tatious/ui";
import {
  fetchGlazes,
  fetchCombinations,
  fetchUserGlazeResults,
  fetchMyGlazesConfig,
  saveMyGlazesConfig,
} from "../api/glazeApi";
import {
  fetchInventory,
  saveInventory,
  type InventoryResponse,
} from "../api/inventoryApi";
import { useAuth } from "./useAuth";
import { queryKeys } from "../api/queryKeys";
import { STORAGE_KEYS } from "../config/storageKeys";
import { getPrimaryImage } from "../utils/glazeUtils";
import { normalizeComboId, ownsEveryLayer } from "../lib/comboLayers";
import { matchesCombinationFilters } from "../lib/comboFilters";
import type {
  CombinationFilters,
  Glaze,
  GlazeFilters,
  MyGlazesConfig,
} from "../types/models";

// =============================================================================
// Glaze Queries
// =============================================================================

/**
 * Fetch all glazes
 */
export function useGlazes() {
  return useQuery({
    queryKey: queryKeys.glazes,
    queryFn: fetchGlazes,
  });
}

/**
 * Fetch a single glaze by ID.
 *
 * Derives from the shared `useGlazes()` query instead of issuing its own
 * request: `glazes.json` is already loaded app-wide, so filtering it client
 * side avoids a redundant (and uncacheable) download per glaze page.
 */
export function useGlaze(id: string) {
  const query = useGlazes();
  const data = useMemo(
    () =>
      id && query.data ? (query.data.find((g) => g.id === id) ?? null) : undefined,
    [query.data, id],
  );
  return { ...query, data };
}

const thumbMaps = new WeakMap<Glaze[], Map<string, string>>();

/**
 * Each glaze's primary photo by id, built once per glazes payload and shared
 * by every card that asks (combination tickets draw both coats' tiles).
 */
export function useGlazeThumbnails(): Map<string, string> | undefined {
  const { data } = useGlazes();
  if (!data) return undefined;
  let map = thumbMaps.get(data);
  if (!map) {
    map = new Map();
    for (const glaze of data) {
      const url = getPrimaryImage(glaze);
      if (url) map.set(glaze.id, url);
    }
    thumbMaps.set(data, map);
  }
  return map;
}

/**
 * Fetch glazes with filtering
 */
export function useFilteredGlazes(filters: GlazeFilters) {
  const { data: glazes, ...rest } = useGlazes();
  const myGlazes = useMyGlazes();

  const filtered = useMemo(() => {
    if (!glazes) return [];

    return glazes.filter((glaze) => {
      // Search filter
      if (filters.search) {
        const search = filters.search.toLowerCase();
        const matchesSearch =
          glaze.displayName.toLowerCase().includes(search) ||
          glaze.code.toLowerCase().includes(search) ||
          glaze.name.toLowerCase().includes(search) ||
          glaze.tags.some((t) => t.toLowerCase().includes(search));

        if (!matchesSearch) return false;
      }

      // Series filter
      if (filters.series && glaze.series !== filters.series) {
        return false;
      }

      // Brand filter
      if (filters.brand && glaze.brand !== filters.brand) {
        return false;
      }

      // Tags filter (any match)
      if (filters.tags && filters.tags.length > 0) {
        const hasMatchingTag = filters.tags.some((t) => glaze.tags.includes(t));
        if (!hasMatchingTag) return false;
      }

      // Only owned filter
      if (filters.onlyOwned && !myGlazes.glazes[glaze.id]?.owned) {
        return false;
      }

      return true;
    });
  }, [glazes, filters, myGlazes]);

  return { data: filtered, ...rest };
}

// =============================================================================
// Combination Queries
// =============================================================================

/**
 * Fetch all combinations
 */
export function useCombinations() {
  return useQuery({
    queryKey: queryKeys.combinations,
    queryFn: fetchCombinations,
  });
}

/**
 * Fetch a single combination by ID.
 *
 * Derives from the shared `useCombinations()` query. Previously this issued
 * its own `fetchCombinationById`, which re-downloaded the entire (multi-MB)
 * `combinations.json`; on the combination detail page that happened three
 * times (the combo itself + both related-glaze lookups). Deriving from the
 * one cached query collapses those into a single shared fetch.
 */
export function useCombination(id: string) {
  const query = useCombinations();
  const data = useMemo(
    () =>
      // Old links may spell the id with the brand repeated; fold it first.
      id && query.data
        ? (query.data.find((c) => c.id === id || c.id === normalizeComboId(id)) ?? null)
        : undefined,
    [query.data, id],
  );
  return { ...query, data };
}

/**
 * Fetch combinations that use a specific glaze in any layer.
 *
 * Also derives from the shared `useCombinations()` query — see `useCombination`.
 */
export function useCombinationsForGlaze(glazeId: string) {
  const query = useCombinations();
  const data = useMemo(
    () =>
      glazeId && query.data
        ? query.data.filter(
            (c) => c.layers.some((layer) => layer.glazeId === glazeId),
          )
        : [],
    [query.data, glazeId],
  );
  return { ...query, data };
}

/**
 * Fetch single-glaze community results for a specific glaze
 */
export function useUserGlazeResults(glazeId: string | undefined) {
  return useQuery({
    queryKey: ["userGlazeResults", glazeId],
    queryFn: () => fetchUserGlazeResults(glazeId!),
    enabled: !!glazeId,
  });
}

/**
 * Fetch combinations with filtering
 */
export function useFilteredCombinations(filters: CombinationFilters) {
  const { data: combinations, ...rest } = useCombinations();
  const { data: glazes } = useGlazes();
  const myGlazes = useMyGlazes();

  // Build a lookup map for glaze tags
  const glazeTagsMap = useMemo(() => {
    if (!glazes) return new Map<string, string[]>();
    return new Map(glazes.map((g) => [g.id, g.tags || []]));
  }, [glazes]);

  const filtered = useMemo(() => {
    if (!combinations) return [];
    const context = {
      glazeTags: glazeTagsMap,
      isOwned: (glazeId: string) => myGlazes.glazes[glazeId]?.owned ?? false,
      favoriteIds: myGlazes.favoriteCombinations ?? [],
    };
    return combinations.filter((combo) => matchesCombinationFilters(combo, filters, context));
  }, [combinations, filters, myGlazes, glazeTagsMap]);

  return { data: filtered, ...rest };
}

// =============================================================================
// Shared inventory + per-user favorites
// -----------------------------------------------------------------------------
// Ownership ("which glazes does the studio have in stock?") is a single
// shared list. Anyone can read it; only admins write it. Personal favorites
// stay per-user.
//
// `useMyGlazes()` returns the merged view in the legacy `MyGlazesConfig`
// shape so existing call sites (which read `myGlazes.glazes[id].owned` and
// `.favorite`) keep working unchanged.
// =============================================================================

const DEFAULT_FAVORITES: MyGlazesConfig = {
  version: "2.0",
  lastUpdated: "",
  glazes: {},
  favoriteCombinations: [],
};

/** Shared inventory cache key — no uid; everyone sees the same list. */
const INVENTORY_KEY = ["inventory"] as const;

/** Per-user favorites cache key. */
function favoritesKey(uid?: string) {
  return ["myGlazes", uid ?? "guest"] as const;
}

/**
 * Per-uid localStorage key for the favorites snapshot used as TanStack
 * Query `initialData`. Keeps a signed-in user's favorited state visible on
 * first paint before the server round-trip lands.
 */
function favoritesLocalKey(uid?: string): string {
  return `${STORAGE_KEYS.MY_GLAZES_PREFIX}:${uid ?? "guest"}`;
}

/** Shared localStorage key for the inventory snapshot — same idea, no uid. */
const INVENTORY_LOCAL_KEY = `${STORAGE_KEYS.MY_GLAZES_PREFIX}:inventory`;

function readFavoritesLocal(uid?: string): MyGlazesConfig | undefined {
  try {
    const raw = localStorage.getItem(favoritesLocalKey(uid));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as MyGlazesConfig;
    if (!parsed || typeof parsed !== "object" || !parsed.glazes) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function writeFavoritesLocal(uid: string | undefined, config: MyGlazesConfig): void {
  try {
    localStorage.setItem(favoritesLocalKey(uid), JSON.stringify(config));
  } catch {
    // Storage full or disabled — non-fatal.
  }
}

function readInventoryLocal(): InventoryResponse | undefined {
  try {
    const raw = localStorage.getItem(INVENTORY_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as InventoryResponse;
    if (!parsed || !Array.isArray(parsed.ownedGlazeIds)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function writeInventoryLocal(inv: InventoryResponse): void {
  try {
    localStorage.setItem(INVENTORY_LOCAL_KEY, JSON.stringify(inv));
  } catch {
    // Non-fatal.
  }
}

/** Read the current favorites doc, falling back to the empty default. */
function readFavorites(queryClient: QueryClient, uid?: string): MyGlazesConfig {
  return (
    queryClient.getQueryData<MyGlazesConfig>(favoritesKey(uid)) ??
    DEFAULT_FAVORITES
  );
}

/** Read the current inventory, falling back to an empty list. */
function readInventory(queryClient: QueryClient): InventoryResponse | undefined {
  return queryClient.getQueryData<InventoryResponse>(INVENTORY_KEY);
}

/**
 * Merge inventory + favorites into the legacy `MyGlazesConfig` shape so
 * existing consumers (`myGlazes.glazes[id].owned` / `.favorite`) don't
 * need to change.
 *
 * `inv` may be `undefined` if the inventory fetch hasn't resolved yet \u2014
 * in that case we trust the legacy per-user `owned` flags as a best-effort
 * fallback (the inventory snapshot will arrive shortly and re-render). We
 * intentionally do NOT strip stale `owned: true` entries in that window:
 * doing so would briefly show every glaze as un-owned on first load,
 * which is the bug we're fixing here.
 */
function mergeConfig(
  inv: InventoryResponse | undefined,
  favs: MyGlazesConfig,
): MyGlazesConfig {
  if (!inv) {
    // Inventory not loaded yet \u2014 keep favorites as-is so users see the
    // last-known `owned` state instead of an empty grid.
    return favs;
  }
  const out: MyGlazesConfig["glazes"] = { ...favs.glazes };
  // Overlay shared ownership on top of per-user favorites. Inventory wins on
  // the `owned` field; favorites contribute `favorite` and `notes`.
  for (const id of inv.ownedGlazeIds) {
    const entry = out[id];
    out[id] = {
      owned: true,
      favorite: entry?.favorite ?? false,
      notes: entry?.notes,
    };
  }
  // Strip stale `owned: true` from the legacy per-user blob for glazes no
  // longer in shared inventory \u2014 otherwise un-stocking would silently
  // leave the old per-user flag in place.
  const ownedSet = new Set(inv.ownedGlazeIds);
  for (const id of Object.keys(out)) {
    if (!ownedSet.has(id) && out[id]?.owned) {
      out[id] = { ...out[id], owned: false };
    }
  }
  return {
    version: favs.version,
    lastUpdated:
      inv.updatedAt > favs.lastUpdated ? inv.updatedAt : favs.lastUpdated,
    glazes: out,
    favoriteCombinations: favs.favoriteCombinations,
  };
}

/**
 * Shared inventory query — public, no uid in the key. Hydrated from
 * localStorage for instant first paint and refetched on mount. Returns
 * `undefined` while neither localStorage nor the network has answered yet,
 * so the merge layer can distinguish "not loaded" from "empty".
 */
function useInventory(): InventoryResponse | undefined {
  const { data } = useQuery({
    queryKey: INVENTORY_KEY,
    queryFn: async () => {
      const inv = await fetchInventory();
      writeInventoryLocal(inv);
      return inv;
    },
    staleTime: 30 * 1000,
    initialData: () => readInventoryLocal(),
    initialDataUpdatedAt: 0,
  });
  return data;
}

/**
 * Per-user favorites query. Returns the default empty doc for guests; their
 * favorites stay client-side only until they sign in (handled by
 * `saveMyGlazesConfig`, which no-ops without a current user).
 */
function useFavoritesConfig(): MyGlazesConfig {
  const { user } = useAuth();
  const uid = user?.uid;
  const { data } = useQuery({
    queryKey: favoritesKey(uid),
    queryFn: async () => {
      const config = await fetchMyGlazesConfig();
      writeFavoritesLocal(uid, config);
      return config;
    },
    staleTime: 30 * 1000,
    initialData: () => readFavoritesLocal(uid),
    initialDataUpdatedAt: 0,
  });
  return data ?? DEFAULT_FAVORITES;
}

/**
 * Hook to get the merged view of studio inventory + per-user favorites in
 * the legacy `MyGlazesConfig` shape. Existing callers stay unchanged.
 */
export function useMyGlazes(): MyGlazesConfig {
  const inventory = useInventory();
  const favorites = useFavoritesConfig();
  return useMemo(() => mergeConfig(inventory, favorites), [inventory, favorites]);
}

/**
 * Apply an optimistic favorites update, persist to the server, roll back
 * on failure. Used by both the glaze-favorite and combo-favorite toggles.
 * Resolves false when the save failed and the change was rolled back.
 */
function applyOptimisticFavoritesUpdate(
  queryClient: QueryClient,
  uid: string | undefined,
  next: MyGlazesConfig,
  prev: MyGlazesConfig,
  label: string,
): Promise<boolean> {
  const key = favoritesKey(uid);
  queryClient.setQueryData(key, next);
  writeFavoritesLocal(uid, next);
  return saveMyGlazesConfig(next).then(
    () => true,
    (error) => {
      queryClient.setQueryData(key, prev);
      writeFavoritesLocal(uid, prev);
      console.error(`Failed to ${label}:`, error);
      return false;
    },
  );
}

/**
 * An optimistic toggle that rolled back says so: a danger toast in the
 * "<Thing> not <done>" voice, with Try again as its one action.
 */
function useToggleFailureToast() {
  const toast = useToast();
  return useCallback(
    (thing: string, retry: () => void) =>
      toast({
        tone: "danger",
        message: `${thing} not saved. Check your connection.`,
        action: { label: "Try again", onAction: retry },
      }),
    [toast],
  );
}

/**
 * Toggle a glaze's owned flag in the SHARED studio inventory. Optimistic
 * UI; rolls back on failure (which includes 403 for non-admin users). The
 * caller doesn't need to gate on admin status — the server is the source of
 * truth, and a failed write just snaps the UI back.
 */
export function useToggleGlazeOwned() {
  const queryClient = useQueryClient();
  const failed = useToggleFailureToast();

  return useCallback(
    async function toggleOwned(glazeId: string): Promise<void> {
      // Make sure we never POST a partial inventory derived from a
      // not-yet-loaded cache \u2014 that would wipe other admins' work. If the
      // inventory hasn't been fetched yet, kick the query off and wait.
      let prev = readInventory(queryClient);
      if (!prev) {
        try {
          prev = await queryClient.fetchQuery({
            queryKey: INVENTORY_KEY,
            queryFn: fetchInventory,
          });
        } catch (error) {
          console.error("Failed to load inventory before toggle:", error);
          failed("Owned", () => void toggleOwned(glazeId));
          return;
        }
      }
      if (!prev) return;
      const owned = new Set(prev.ownedGlazeIds);
      if (owned.has(glazeId)) owned.delete(glazeId);
      else owned.add(glazeId);
      const next: InventoryResponse = {
        ...prev,
        ownedGlazeIds: Array.from(owned).sort(),
        updatedAt: new Date().toISOString(),
      };
      queryClient.setQueryData(INVENTORY_KEY, next);
      writeInventoryLocal(next);
      try {
        const server = await saveInventory(next.ownedGlazeIds);
        // Server may dedup/normalize; reconcile with its response.
        queryClient.setQueryData(INVENTORY_KEY, server);
        writeInventoryLocal(server);
      } catch (error) {
        queryClient.setQueryData(INVENTORY_KEY, prev);
        writeInventoryLocal(prev);
        console.error("Failed to toggle owned:", error);
        failed("Owned", () => void toggleOwned(glazeId));
      }
    },
    [queryClient, failed],
  );
}

/**
 * Toggle a glaze's favorite flag. Per-user; doesn't touch shared inventory.
 */
export function useToggleGlazeFavorite() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const uid = user?.uid;
  const failed = useToggleFailureToast();

  return useCallback(
    async function toggleFavorite(glazeId: string): Promise<void> {
      const prev = readFavorites(queryClient, uid);
      const prevEntry = prev.glazes[glazeId];
      const next: MyGlazesConfig = {
        ...prev,
        lastUpdated: new Date().toISOString(),
        glazes: {
          ...prev.glazes,
          [glazeId]: {
            // Don't carry `owned` here — it lives in shared inventory now.
            // We keep the field for shape-compat but always set it to false;
            // `mergeConfig` overlays the real value on read.
            owned: false,
            favorite: !(prevEntry?.favorite ?? false),
            notes: prevEntry?.notes,
          },
        },
      };
      const saved = await applyOptimisticFavoritesUpdate(
        queryClient,
        uid,
        next,
        prev,
        "toggle favorite",
      );
      if (!saved) failed("Favorite", () => void toggleFavorite(glazeId));
    },
    [queryClient, uid, failed],
  );
}

/**
 * Toggle a combination's favorite flag.
 */
export function useToggleCombinationFavorite() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const uid = user?.uid;
  const failed = useToggleFailureToast();

  return useCallback(
    async function toggleCombinationFavorite(combinationId: string): Promise<void> {
      const prev = readFavorites(queryClient, uid);
      const favs = prev.favoriteCombinations ?? [];
      const newFavs = favs.includes(combinationId)
        ? favs.filter((id) => id !== combinationId)
        : [...favs, combinationId];
      const next: MyGlazesConfig = {
        ...prev,
        lastUpdated: new Date().toISOString(),
        favoriteCombinations: newFavs,
      };
      const saved = await applyOptimisticFavoritesUpdate(
        queryClient,
        uid,
        next,
        prev,
        "toggle combination favorite",
      );
      if (!saved) failed("Favorite", () => void toggleCombinationFavorite(combinationId));
    },
    [queryClient, uid, failed],
  );
}

/**
 * Hook to import/export my glazes config
 */
export function useMyGlazesManager() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const uid = user?.uid;

  const importConfig = useCallback(
    async (json: string) => {
      const config = JSON.parse(json) as MyGlazesConfig;
      const prev = readFavorites(queryClient, uid);
      await applyOptimisticFavoritesUpdate(
        queryClient,
        uid,
        config,
        prev,
        "import config",
      );
    },
    [queryClient, uid],
  );

  const exportConfig = useCallback(() => {
    return JSON.stringify(readFavorites(queryClient, uid), null, 2);
  }, [queryClient, uid]);

  const resetConfig = useCallback(async () => {
    const prev = readFavorites(queryClient, uid);
    const next: MyGlazesConfig = {
      ...DEFAULT_FAVORITES,
      lastUpdated: new Date().toISOString(),
    };
    await applyOptimisticFavoritesUpdate(queryClient, uid, next, prev, "reset config");
  }, [queryClient, uid]);

  return { importConfig, exportConfig, resetConfig };
}

// =============================================================================
// Derived Data Hooks
// =============================================================================

/**
 * Get unique tags from all glazes, combination entries, and AI analysis
 */
export function useGlazeTags() {
  const { data: glazes } = useGlazes();
  const { data: combinations } = useCombinations();

  return useMemo(() => {
    const tags = new Set<string>();

    // Add tags from glazes
    if (glazes) {
      glazes.forEach((g) => {
        g.tags?.forEach((tag) => tags.add(tag));
      });
    }

    // Add tags from combination entries and AI analysis
    if (combinations) {
      combinations.forEach((c) => {
        // Entry tags
        c.entries?.forEach((entry) => {
          entry.tags?.forEach((tag: string) => tags.add(tag));
        });

        // AI-generated tags
        if (c.ai) {
          c.ai.tags?.forEach((tag) => tags.add(tag));
          c.ai.colors?.forEach((color) => tags.add(color));
          c.ai.effects?.forEach((effect) => tags.add(effect));
          if (c.ai.finish) tags.add(c.ai.finish);
          if (c.ai.style) tags.add(c.ai.style);
        }
      });
    }

    return Array.from(tags).sort();
  }, [glazes, combinations]);
}

/**
 * Get statistics about the glaze library
 */
export function useGlazeStats() {
  const { data: glazes } = useGlazes();
  const { data: combinations } = useCombinations();
  const myGlazes = useMyGlazes();

  return useMemo(() => {
    // Only count owned/favorite glazes that actually exist in the glazes list
    const glazeIds = new Set(glazes?.map((g) => g.id) ?? []);
    const ownedCount = Object.entries(myGlazes.glazes).filter(
      ([id, g]) => g.owned && glazeIds.has(id),
    ).length;
    const favoriteCount = Object.entries(myGlazes.glazes).filter(
      ([id, g]) => g.favorite && glazeIds.has(id),
    ).length;

    return {
      totalGlazes: glazes?.length ?? 0,
      totalCombinations: combinations?.length ?? 0,
      ownedGlazes: ownedCount,
      favoriteGlazes: favoriteCount,
      availableCombinations:
        combinations?.filter(
          (c) => ownsEveryLayer(c, (id) => myGlazes.glazes[id]?.owned ?? false),
        ).length ?? 0,
    };
  }, [glazes, combinations, myGlazes]);
}
