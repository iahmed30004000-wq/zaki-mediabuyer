/**
 * A SHORT MEMORY BETWEEN REQUESTS (D201) — for the few reads that are heavy, that the worker (another process) changes only every few minutes, and that every page of every person asked again: the spend and the orders of two
 * months. `memo(key, ttlMs, read)` keeps the answer for `ttlMs` and shares one read between requests that ask while it is running; a failed read is not kept. It is OFF in tests (every test reads what it just wrote) and
 * in the worker (it is only the site's process that serves pages), and `forget` drops what a write made old.
 */
const store = new Map<string, { at: number; value: Promise<unknown> }>();
const MAX_KEYS = 64;

/** On in the site's own process only: Next sets NEXT_RUNTIME there; the worker (tsx) and the tests (vitest) read fresh, as before. */
export const memoOn = () => process.env.NEXT_RUNTIME === "nodejs" && !process.env.VITEST;

export function memo<T>(key: string, ttlMs: number, read: () => Promise<T>, now: () => number = Date.now, on: boolean = memoOn()): Promise<T> {
  if (!on) return read();
  const hit = store.get(key);
  if (hit && now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = read();
  store.set(key, { at: now(), value });
  // a failed read is not remembered; the oldest keys go when too many different windows were asked
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  if (store.size > MAX_KEYS) for (const k of [...store.keys()].slice(0, store.size - MAX_KEYS)) store.delete(k);
  return value;
}

/** D215: when this process last wrote something the numbers stand on (`forget("numbers:")`): a stored daily summary made before it is not served. */
let numbersWrittenAt = 0;
export const lastNumbersWrite = (): number => numbersWrittenAt;

/** Drops every kept answer whose key starts with `prefix` (all of them with no prefix). */
export function forget(prefix = ""): void {
  if ("numbers:".startsWith(prefix) || prefix.startsWith("numbers:")) numbersWrittenAt = Date.now();
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
