/**
 * Short-lived memory of things a person just removed, so an Undo toast can
 * put back exactly what was there. Entries expire after the toast's window
 * (plus slack) and can be taken once. Server memory only: a restart forgets
 * them, which just means Undo reports that it's too late.
 */
export function createUndoStore({ ttlMs = 2 * 60 * 1000, now = () => Date.now() } = {}) {
  const entries = new Map();
  const sweep = () => {
    const time = now();
    for (const [key, entry] of entries) if (entry.expires <= time) entries.delete(key);
  };
  return {
    put(key, value) {
      sweep();
      entries.set(key, { value, expires: now() + ttlMs });
    },
    take(key) {
      sweep();
      const entry = entries.get(key);
      entries.delete(key);
      return entry ? entry.value : null;
    },
  };
}
