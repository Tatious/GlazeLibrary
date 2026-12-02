/**
 * Dev-only switches for the design studies in the decision hub: a study's
 * capture script sets `localStorage["gl-study"]` (e.g. `{"header":"B"}`), or
 * a "try it live" link adds `?study=header:B` (saved for the session's later
 * pages), to show an option in the real app. Production builds always use
 * the shipped (recommended) option, so swapping after a decision is a
 * one-line change to the default passed here.
 */

const KEY = "gl-study";
let cache: { search: string; study: Record<string, string> } | null = null;

function readStudy(): Record<string, string> {
  if (cache?.search === location.search) return cache.study;
  cache = { search: location.search, study: parseStudy() };
  return cache.study;
}

function parseStudy(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, string>;
    const param = new URLSearchParams(location.search).get("study");
    if (!param) return saved;
    for (const pair of param.split(",")) {
      const [name, value] = pair.split(":");
      if (name && value) saved[name] = value;
    }
    localStorage.setItem(KEY, JSON.stringify(saved));
    return saved;
  } catch {
    return {};
  }
}

export function studyOption<T extends string>(key: string, shipped: T, options: readonly T[]): T {
  if (!import.meta.env.DEV) return shipped;
  const value = readStudy()[key];
  return options.includes(value as T) ? (value as T) : shipped;
}
