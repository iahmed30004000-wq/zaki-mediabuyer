import { currentStore } from "./timing";

/**
 * D207 · reading the same rows again and again within one page. A page asked the database 31–43 times (the shell alone ~12: the person, the directory, the countries, stores, pages, accounts, the settings…), most of it
 * the same few small tables read by different parts of the screen. Two layers, both only for a PAGE request (a GET that is not an `/api/` route — a save, the worker and a script never use them):
 *   1. inside the request: the same question (model · operation · arguments) is asked once; the others get a copy of its answer.
 *   2. between requests, for a few tables, for a few seconds: «steady» ones (settings, countries, stores, pages, accounts, the team's directory, goals, products' economics, jobs…) 15 s; «live» ones
 *      (approvals, change sets, job runs, hand-offs…) 4 s.
 *    The big ones (months of spend and orders, the ad tree) are NOT here on purpose: copying thousands of rows for every caller cost more than it saved — they have their own short memory (src/server/memo.ts) where the code that reads them is known to only read.
 * ANY write this process makes (any table, a `…Many` that changed at least one row, a raw `execute`) throws every cached answer away at once — so what the owner just saved is what the next page shows; only a change made by
 * ANOTHER process (the worker) waits for the seconds above. Each caller gets its own COPY (dates, lists and plain objects are copied; a Decimal is immutable and shared), so one part of a page changing its rows cannot change another's.
 * `READ_CACHE=off` switches it off. Nothing here knows a meaning: it never decides what a row says.
 */
const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
const STEADY = new Set(["Setting", "Country", "Store", "Page", "AdAccount", "Actor", "ActorReach", "SystemRow", "SystemObject", "SlotValue", "SentenceRule", "ProductEconomics", "ProductAlias", "Goal", "BusinessLine", "StandingOrder", "Workflow", "MetaConnection", "ConnectionSetting", "AccountHealth"]);
const LIVE = new Set(["Approval", "ChangeSet", "JobRun", "Handoff", "WorkflowRun", "AgentRun", "Task", "Alert"]);
export const STEADY_MS = 15_000;
export const LIVE_MS = 4_000;
const MAX_SHARED = 400;

type Entry = { at: number; epoch: number; value: Promise<unknown> };
const g = globalThis as unknown as { __mbReadCache?: { epoch: number; shared: Map<string, Entry> } };
const state = (g.__mbReadCache ??= { epoch: 0, shared: new Map<string, Entry>() });

/** A copy a caller may change: dates, lists and plain objects are copied; anything else (a Decimal, a Buffer) is immutable or shared on purpose. */
export function copyOf<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(copyOf) as T;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return v;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v as object)) out[k] = copyOf((v as Record<string, unknown>)[k]);
  return out as T;
}

function keyOf(model: string, op: string, args: unknown): string | null {
  try {
    return `${model}.${op}.${JSON.stringify(args ?? null)}`;
  } catch {
    return null; // a BigInt or a cycle in the arguments: not cached, just asked
  }
}

const ttlOf = (model: string): number => (STEADY.has(model) ? STEADY_MS : LIVE.has(model) ? LIVE_MS : 0);

/** Runs a read through the layers. `run` really asks the database. */
export function cachedRead<T>(model: string | undefined, op: string, args: unknown, run: () => Promise<T>): Promise<T> {
  const store = currentStore();
  if (!model || !store?.reads || !READS.has(op) || process.env.READ_CACHE === "off") return run();
  const key = keyOf(model, op, args);
  if (key === null) return run();
  const mine = store.reads.get(key);
  if (mine) {
    store.hits += 1;
    return (mine as Promise<T>).then(copyOf);
  }
  const ttl = ttlOf(model);
  const now = Date.now();
  if (ttl > 0) {
    const hit = state.shared.get(key);
    if (hit && hit.epoch === state.epoch && now - hit.at < ttl) {
      store.hits += 1;
      store.reads.set(key, hit.value);
      return (hit.value as Promise<T>).then(copyOf);
    }
  }
  const epoch = state.epoch;
  const first = run();
  // the stored answer is copied the moment it arrives, BEFORE the asker (who gets the original) can touch it: this handler is attached first
  const kept = first.then(copyOf);
  kept.catch(() => undefined);
  store.reads.set(key, kept);
  if (ttl > 0) {
    state.shared.set(key, { at: now, epoch, value: kept });
    if (state.shared.size > MAX_SHARED) state.shared.delete(state.shared.keys().next().value as string);
  }
  first.catch(() => {
    store.reads?.delete(key);
    if (state.shared.get(key)?.value === kept) state.shared.delete(key);
  });
  return first;
}

/** A write finished: every cached answer goes (a `…Many` that changed nothing — the expiry sweep every page runs — does not count as a write). */
export function noteWrite(op: string, result: unknown, model?: string): void {
  if (READS.has(op) || op.startsWith("$queryRaw")) return;
  if (op.endsWith("Many") && (result as { count?: number } | null)?.count === 0) return;
  if (model) wroteAt.set(model, Date.now());
  state.epoch += 1;
  state.shared.clear();
  currentStore()?.reads?.clear();
}

/** D215: when this process last wrote each model — a stored summary made before the last write to a model it stands on is not served. */
const wroteAt = new Map<string, number>();
export const lastWriteOf = (models: readonly string[]): number => Math.max(0, ...models.map((m) => wroteAt.get(m) ?? 0));

/** How many writes this process has made: a memory that must not outlive a write keys itself with it (D211). */
export const writeEpoch = (): number => state.epoch;

/** Used by the tests. */
export function resetReadCache(): void {
  state.epoch += 1;
  state.shared.clear();
}
