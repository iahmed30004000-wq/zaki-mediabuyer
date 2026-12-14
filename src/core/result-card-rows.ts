/**
 * v7 · 9-A2 (D273) · result cards as rows of their own. Pure: what a card row is, how a card that arrives again (one card per thing) is merged into the row it already has, what its filter state is, and
 * which tally rows a landing adds to. Nothing here reads a database; `src/server/result-cards.ts` does the writing. Every number is counted by code, never by a model.
 */
import { ammanKey } from "./dates";
import { CARD_KINDS, type CardState, type ResultCard } from "./result-cards";

/** The caps of this step (said in the pull request). */
export const LINKS_PER_CARD = 3;
/** sources an agent may name on one card in one call */
export const SOURCES_PER_CALL = 3;
/** sources a card keeps once they add up across runs (the cap of sources a task may declare is 12: no card keeps more than the owner has) */
export const SOURCES_PER_CARD = 12;
export const HISTORY_PER_CARD = 20;
/** distinct type names and source names one call may carry (each one costs a lookup) */
export const TYPES_PER_CALL = 5;
export const SOURCE_NAMES_PER_CALL = 10;

/** where a decision stands: waiting (asked, not made) · decided (a button was pressed) · problem (a danger, or the run failed) · other. Decided wins: a pressed card is done. */
export type FilterState = "waiting" | "decided" | "problem" | "other";
/** what a stored row may hold: the four above, and «deciding» while a press is on its way (9-A3b) */
export type StoredFilterState = FilterState | "deciding";
export function filterStateOf(state: CardState, o: { pressed?: boolean; runFailed?: boolean } = {}): FilterState {
  if (o.pressed) return "decided";
  if (state === "needs_decision") return "waiting";
  if (state === "danger" || o.runFailed) return "problem";
  return "other";
}

/** "the same thing": the key the agent gave, or one built from the run and the place of the card (so the same call twice is the same rows) */
export const thingKeyOf = (runId: string, index: number, key: string | null): string => (key ? `k:${key}` : `r:${runId}:${index}`);

export interface HistoryEntry {
  runId: string;
  at: string;
  state: CardState;
  changed: string | null;
}

/** What goes into a row. */
export interface CardRowData {
  workflowId: string;
  runId: string;
  thingKey: string;
  typeKey: string;
  kind: string;
  title: string;
  state: CardState;
  filterState: StoredFilterState;
  facts: ResultCard["facts"];
  warn: string | null;
  changed: string | null;
  image: string | null;
  details: string | null;
  links: string[];
  /** the keys of the type's buttons this card offers (already kept to the type's visible ones by the server) */
  buttons: string[];
  builtBy: ResultCard["built_by"];
  history: HistoryEntry[];
  cardDate: Date;
}

/** The row as read back (only what the merge needs). */
export interface ExistingCard {
  id: string;
  typeKey: string;
  filterState: string;
  history: unknown;
  sourceKeys: string[];
  /** the keys of the buttons it offers now (read back; a call that names none keeps them) */
  buttons?: unknown;
}

const asHistory = (raw: unknown): HistoryEntry[] =>
  Array.isArray(raw)
    ? raw
        .filter((h): h is Record<string, unknown> => !!h && typeof h === "object")
        .map((h) => ({ runId: String(h.runId ?? ""), at: String(h.at ?? ""), state: (h.state as CardState) ?? "fyi", changed: typeof h.changed === "string" ? h.changed : null }))
        .filter((h) => h.runId)
        .slice(0, HISTORY_PER_CARD)
    : [];

/**
 * A card from a run, as the row it becomes. `existing` is the row of the same thing (same task, same key): it keeps its type unless the card names one, its decision (a pressed card stays decided), and its history,
 * newest first — one entry per run (the same run logging again replaces its own entry, it does not add one).
 */
export function cardRow(c: ResultCard & { links?: readonly string[] }, ctx: { workflowId: string; runId: string; index: number; typeKey: string; /** the card's offered buttons, already picked among its type's */ buttons?: readonly string[]; /** the kind the agent sent ("" = none) */ kind: string; runFailed: boolean; at: Date; existing: ExistingCard | null }): CardRowData {
  const prior = ctx.existing ? asHistory(ctx.existing.history) : [];
  const entry: HistoryEntry = { runId: ctx.runId, at: ctx.at.toISOString(), state: c.state, changed: c.changed };
  const history = [entry, ...prior.filter((h) => h.runId !== ctx.runId)].slice(0, HISTORY_PER_CARD);
  return {
    workflowId: ctx.workflowId,
    runId: ctx.runId,
    thingKey: thingKeyOf(ctx.runId, ctx.index, c.key),
    typeKey: ctx.typeKey,
    kind: (CARD_KINDS as readonly string[]).includes(ctx.kind) ? ctx.kind : "",
    title: c.title,
    state: c.state,
    // a card whose press is on its way stays «deciding» when an agent logs it again (the press finishes or gives it back); a decided one stays decided
    filterState: ctx.existing?.filterState === "deciding" ? "deciding" : filterStateOf(c.state, { pressed: ctx.existing?.filterState === "decided", runFailed: ctx.runFailed }),
    facts: c.facts,
    warn: c.warn,
    changed: c.changed,
    image: c.image,
    details: c.details,
    links: [...new Set(c.links ?? [])].slice(0, LINKS_PER_CARD),
    buttons: [...(ctx.buttons ?? (Array.isArray(ctx.existing?.buttons) && ctx.existing!.typeKey === ctx.typeKey ? (ctx.existing!.buttons as unknown[]).filter((k): k is string => typeof k === "string") : []))],
    builtBy: c.built_by,
    history,
    cardDate: ctx.at,
  };
}

/**
 * The source rows a landing changes: what the card had plus what this run names, none overwritten (up to the cap). A card with no source at all has the «—» row ("") until a real one arrives, then that row goes.
 * `add` are the rows to write (each one is a card a source brought, for the tally), `drop` the rows to remove.
 */
export function mergeSources(had: readonly string[], named: readonly string[]): { add: string[]; drop: string[] } {
  const hadReal = had.filter(Boolean);
  const real = [...new Set([...hadReal, ...named.filter(Boolean)])].slice(0, SOURCES_PER_CARD);
  if (!real.length) return { add: had.length ? [] : [""], drop: [] };
  return { add: real.filter((k) => !hadReal.includes(k)), drop: had.includes("") ? [""] : [] };
}

/** The tally one landing adds: per type and source, how many cards a source brought for the first time (once per group, one atomic add each). */
export function tallyAdds(attached: readonly { typeKey: string; sourceKey: string }[]): { typeKey: string; sourceKey: string; cards: number }[] {
  const by = new Map<string, { typeKey: string; sourceKey: string; cards: number }>();
  for (const a of attached) {
    const k = `${a.typeKey}\u0000${a.sourceKey}`;
    const g = by.get(k);
    if (g) g.cards += 1;
    else by.set(k, { typeKey: a.typeKey, sourceKey: a.sourceKey, cards: 1 });
  }
  return [...by.values()];
}

/** The day a tally row belongs to (the site's own day, Amman). */
export const tallyDay = (d: Date): string => ammanKey(d);

/** Card sources a task's page says: how many cards ARRIVED without any («—»): the count is of arrivals, a card that later got a source keeps its «—» count (nothing is subtracted). */
export function withoutSource(rows: readonly { sourceKey: string; cards: number }[]): number {
  return rows.filter((r) => r.sourceKey === "").reduce((n, r) => n + r.cards, 0);
}
