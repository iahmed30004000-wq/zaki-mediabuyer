/**
 * v7 · 9-A2 (D273) · result cards as rows of their own, the server half (the pure half is src/core/result-card-rows.ts). Three jobs:
 *  1. `resolveCardNames` — before the run is written: the type and the sources a card names become keys (a name nobody met is fenced and created «new», owner-only; a task that declares its types only takes those);
 *  2. `writeCardRows` — inside the run's own transaction: the card rows, their source rows and the tally, so a card and its count land together or not at all;
 *  3. `recordCardPress` and `backfillResultCards` — a pressed button counts once; the old cards inside `WorkflowRun.cards` are copied once, in small resumable batches (additive, the old JSON is not rewritten).
 * Nothing here talks to Meta, and no customer data is read: a card is text the agent wrote after the privacy filter of `logRun`.
 */
import { Prisma } from "@prisma/client";
import { nameKey } from "@/core/telegram-topics";
import { refuseIfPrivate } from "@/core/refuse-private";
import { NAME_MAX, displayName, normalizeName, typeVisibleTo } from "@/core/result-types";
import { pickButtons } from "@/core/result-buttons";
import { CARD_KINDS, readCards, type CardInputT, type ResultCard } from "@/core/result-cards";
import { HISTORY_PER_CARD, SOURCE_NAMES_PER_CALL, TYPES_PER_CALL, cardRow, mergeSources, tallyDay, thingKeyOf, withoutSource, type ExistingCard } from "@/core/result-card-rows";
import type { RoleKey } from "@/core/roles";
import { db } from "./db";
import { ensureSource, ensureType } from "./result-types";
import { getSetting } from "./settings";

type Tx = Prisma.TransactionClient;

export interface CardNames {
  /** the type key of each card, by its place in the call ("" = none) */
  typeKeys: string[];
  /** the source keys of each card (empty = «—») */
  sourceKeys: string[][];
}
export type Resolved = { ok: true; names: CardNames } | { ok: false; sentence: string };

const unique = (xs: readonly (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];

/**
 * The keys a call's cards name. `origin` "site" is the site's own card jobs: they name no type or source of their own, so nothing is created for them (the kind decides, as before).
 * A task that declares types takes only those (by key or by name); one that declares none lets a card name a type that exists, or a new one that starts «new» and visible to the owner only.
 */
export async function resolveCardNames(cards: readonly CardInputT[], wf: { resultTypes: readonly string[] }, origin: "agent" | "site"): Promise<Resolved> {
  const kinds = unique(cards.map((c) => c.kind));
  const typeNames = unique(cards.map((c) => c.type));
  const sourceNames = unique(cards.flatMap((c) => c.sources ?? []));
  if (origin === "site" && (typeNames.length || sourceNames.length)) return { ok: false, sentence: "cards: بطاقة من كود الموقع ما بتسمّي نوع ولا مصدر" };
  if (typeNames.length > TYPES_PER_CALL) return { ok: false, sentence: `cards: حتى ${TYPES_PER_CALL} أنواع بنداء واحد` };
  if (sourceNames.length > SOURCE_NAMES_PER_CALL) return { ok: false, sentence: `cards: حتى ${SOURCE_NAMES_PER_CALL} مصادر بنداء واحد` };

  // every name is checked BEFORE any row is created: one bad name in a call must not leave the good ones behind as «new» rows (the caps are shared by every agent)
  for (const name of [...typeNames, ...sourceNames]) {
    if (name.length > NAME_MAX * 4) return { ok: false, sentence: `cards: الاسم أطول من ${NAME_MAX} حرف` };
    const private_ = refuseIfPrivate(name, displayName(name), normalizeName(name));
    if (private_) return { ok: false, sentence: `cards: ${private_}` };
  }
  // the types the kinds map to (the eight seeded under their own names); a kind with no row maps to none
  const kindRows = kinds.length ? await db.resultType.findMany({ where: { key: { in: kinds } }, select: { key: true } }) : [];
  const kindHas = new Set(kindRows.map((r) => r.key));

  const declared = [...wf.resultTypes];
  const declaredRows = declared.length && typeNames.length ? await db.resultType.findMany({ where: { key: { in: declared } }, select: { key: true, nameNorm: true } }) : [];
  const typeKeyOf = new Map<string, string>();
  for (const name of typeNames) {
    if (declared.length) {
      const hit = declaredRows.find((r) => r.key === name || r.nameNorm === normalizeName(name));
      if (!hit) return { ok: false, sentence: `cards: النوع «${name.slice(0, 40)}» مش من أنواع هالمهمة` };
      typeKeyOf.set(name, hit.key);
    } else {
      const e = await ensureType(name, "agent");
      if (!e.ok) return { ok: false, sentence: `cards: ${e.sentence}` };
      typeKeyOf.set(name, e.key);
    }
  }
  const sourceKeyOf = new Map<string, string>();
  for (const name of sourceNames) {
    const e = await ensureSource(name, "agent");
    if (!e.ok) return { ok: false, sentence: `cards: ${e.sentence}` };
    sourceKeyOf.set(name, e.key);
  }
  return {
    ok: true,
    names: {
      typeKeys: cards.map((c) => (c.type ? (typeKeyOf.get(c.type) ?? "") : (declared[0] ?? (c.kind && kindHas.has(c.kind) ? c.kind : "")))),
      sourceKeys: cards.map((c) => unique((c.sources ?? []).map((n) => sourceKeyOf.get(n)))),
    },
  };
}

interface WriteOpts {
  workflowId: string;
  runId: string;
  runFailed: boolean;
  /** the card's date: the moment it landed (the backfill: when the run started) */
  at: Date;
  /** an older run copied by the backfill: a newer row of the same thing is not overwritten, the older run only joins its history */
  backfill?: boolean;
}

/**
 * Writes the rows of one run's cards, in the run's transaction. `cards` are the normalized ones (what the run's JSON keeps); `raw` carries the links the JSON does not (the same places). One read for the rows of the
 * same things, one for their source rows, one write per card, one `createMany` per landing for the new source rows, and one atomic add per type and source (never a read followed by a write).
 */
export async function writeCardRows(tx: Tx, o: WriteOpts, cards: readonly ResultCard[], raw: readonly (CardInputT | null)[], names: CardNames): Promise<{ written: number; added: number }> {
  if (!cards.length) return { written: 0, added: 0 };
  const things = cards.map((c, i) => thingKeyOf(o.runId, i, c.key));
  const found = await tx.resultCard.findMany({ where: { workflowId: o.workflowId, thingKey: { in: [...new Set(things)] } }, select: { id: true, thingKey: true, typeKey: true, filterState: true, history: true, cardDate: true, buttons: true } });
  const srcRows = found.length ? await tx.resultCardSource.findMany({ where: { cardId: { in: found.map((f) => f.id) } }, select: { cardId: true, sourceKey: true } }) : [];
  const seen = new Map<string, ExistingCard & { cardDate: Date }>(found.map((f) => [f.thingKey, { id: f.id, typeKey: f.typeKey, filterState: f.filterState, history: f.history, cardDate: f.cardDate, sourceKeys: srcRows.filter((s) => s.cardId === f.id).map((s) => s.sourceKey), buttons: f.buttons }]));
  // the buttons a card names are kept to its type's visible ones: one read, and only when some card names a button
  const wanted = raw.some((r) => r?.buttons?.length);
  const typeButtons = wanted ? await tx.resultButton.findMany({ where: { typeKey: { in: [...new Set(cards.map((_, i) => (raw[i]?.type ? names.typeKeys[i]! : (seen.get(things[i]!)?.typeKey || names.typeKeys[i]!))).filter(Boolean))] }, hidden: false }, select: { key: true, typeKey: true, hidden: true, sortOrder: true } }) : [];
  const newSources: { cardId: string; sourceKey: string; workflowId: string; typeKey: string; cardDate: Date }[] = [];
  const follow = new Map<string, string[]>();
  let written = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i]!;
    const prev = seen.get(things[i]!) ?? null;
    // a card keeps the type it had unless this call names one
    const typeKey = raw[i]?.type ? names.typeKeys[i]! : (prev?.typeKey || names.typeKeys[i]!);
    const row = cardRow({ ...c, links: raw[i]?.links ?? [] }, { workflowId: o.workflowId, runId: o.runId, index: i, typeKey, buttons: raw[i]?.buttons ? pickButtons(raw[i]!.buttons, typeButtons.filter((b) => b.typeKey === typeKey)) : undefined, kind: raw[i] ? (raw[i]!.kind ?? "") : c.kind, runFailed: o.runFailed, at: o.at, existing: prev });
    let id: string;
    if (prev && o.backfill && prev.cardDate > o.at) {
      // an older version of a thing that has a newer one: it only joins the history (newest first, one entry per run); a run already in it changes nothing
      if (!(Array.isArray(prev.history) ? (prev.history as { runId?: string }[]) : []).some((h) => h.runId === o.runId)) {
        const merged = [...row.history].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, HISTORY_PER_CARD);
        await tx.resultCard.update({ where: { id: prev.id }, data: { history: merged as unknown as Prisma.InputJsonValue } });
      }
      continue;
    }
    const data = { ...row, facts: row.facts as unknown as Prisma.InputJsonValue, links: row.links as unknown as Prisma.InputJsonValue, buttons: row.buttons as unknown as Prisma.InputJsonValue, builtBy: (row.builtBy ?? Prisma.DbNull) as unknown as Prisma.InputJsonValue, history: row.history as unknown as Prisma.InputJsonValue };
    if (prev) {
      await tx.resultCard.update({ where: { id: prev.id }, data });
      id = prev.id;
    } else {
      // an upsert, not a create: two runs of one task landing the same thing at the same moment must not abort the run's transaction on the unique key (the second one updates)
      id = (await tx.resultCard.upsert({ where: { workflowId_thingKey: { workflowId: o.workflowId, thingKey: things[i]! } }, create: data, update: data, select: { id: true } })).id;
    }
    written += 1;
    const had = prev?.sourceKeys ?? [];
    const { add, drop } = mergeSources(had, names.sourceKeys[i] ?? []);
    for (const k of add) {
      newSources.push({ cardId: id, sourceKey: k, workflowId: o.workflowId, typeKey, cardDate: o.at });
    }
    if (drop.length) await tx.resultCardSource.deleteMany({ where: { cardId: id, sourceKey: { in: drop } } });
    // a «—» row queued by an earlier occurrence of the same thing in this call goes too
    if (drop.length) for (let k = newSources.length - 1; k >= 0; k--) if (newSources[k]!.cardId === id && drop.includes(newSources[k]!.sourceKey)) newSources.splice(k, 1);
    // the date of every source row follows the card's (an indexed read by source and date stays true): collected here, written once per type below
    if (prev && had.length) (follow.get(typeKey) ?? follow.set(typeKey, []).get(typeKey)!).push(id);
    // a card the call named twice (the same key) is one thing: the second sees what the first wrote
    seen.set(things[i]!, { id, typeKey, filterState: row.filterState, history: row.history, buttons: row.buttons, cardDate: o.at, sourceKeys: [...had.filter((k) => !drop.includes(k)), ...add] });
  }
  for (const [typeKey, ids] of [...follow].sort(([a], [b]) => (a < b ? -1 : 1))) await tx.resultCardSource.updateMany({ where: { cardId: { in: ids } }, data: { cardDate: o.at, typeKey } });
  // the new source rows go in one `createMany` per type and source, and the tally counts what was REALLY inserted (a writer that got there first inserted it, and counted it): groups in a fixed order, so two landings cannot lock each other
  const day = tallyDay(o.at);
  const groups = new Map<string, typeof newSources>();
  for (const n of newSources) (groups.get(`${n.typeKey}\u0000${n.sourceKey}`) ?? groups.set(`${n.typeKey}\u0000${n.sourceKey}`, []).get(`${n.typeKey}\u0000${n.sourceKey}`)!).push(n);
  let added = 0;
  for (const [, rows] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const { count } = await tx.resultCardSource.createMany({ data: rows, skipDuplicates: true });
    if (!count) continue;
    added += count;
    const g = rows[0]!;
    await tx.resultSourceDay.upsert({
      where: { workflowId_typeKey_sourceKey_day: { workflowId: o.workflowId, typeKey: g.typeKey, sourceKey: g.sourceKey, day } },
      create: { workflowId: o.workflowId, typeKey: g.typeKey, sourceKey: g.sourceKey, day, cards: count },
      update: { cards: { increment: count } },
    });
  }
  // the rows this run wrote before and does not send now are gone (the same call twice is the same rows; a shorter or re-keyed call leaves no stale ones). The run's JSON is replaced the same way, so the two do not drift
  if (!o.backfill) {
    const before = await tx.resultCard.findMany({ where: { workflowId: o.workflowId, runId: o.runId }, select: { id: true, thingKey: true } });
    const stale = before.filter((k) => !things.includes(k.thingKey)).map((k) => k.id);
    if (stale.length) await tx.resultCard.deleteMany({ where: { id: { in: stale } } });
  }
  return { written, added };
}

/**
 * A decision was pressed on a card (9-B draws the button; this is the one write it calls): the card becomes «decided» once, and each source that brought it counts one press that day. Repeating the call counts nothing.
 */
export async function recordCardPress(cardId: string, now = new Date()): Promise<{ counted: boolean }> {
  return db.$transaction(async (tx) => {
    const card = await tx.resultCard.findUnique({ where: { id: cardId }, select: { id: true, workflowId: true, typeKey: true } });
    if (!card) return { counted: false };
    // the guard is in the write itself: two presses at once, only one finds it not yet decided
    const won = await tx.resultCard.updateMany({ where: { id: card.id, filterState: { not: "decided" } }, data: { filterState: "decided" } });
    if (!won.count) return { counted: false };
    const sources = (await tx.resultCardSource.findMany({ where: { cardId: card.id }, select: { sourceKey: true } })).sort((a, b) => (a.sourceKey < b.sourceKey ? -1 : 1));
    const day = tallyDay(now);
    for (const s of sources) {
      await tx.resultSourceDay.upsert({
        where: { workflowId_typeKey_sourceKey_day: { workflowId: card.workflowId, typeKey: card.typeKey, sourceKey: s.sourceKey, day } },
        create: { workflowId: card.workflowId, typeKey: card.typeKey, sourceKey: s.sourceKey, day, pressed: 1 },
        update: { pressed: { increment: 1 } },
      });
    }
    return { counted: true };
  });
}

const TALLY_ROWS = 5000;

export interface SourceTallyRow {
  sourceKey: string;
  /** the source's own name; null for «—» (cards that came with none) */
  name: string | null;
  cards: number;
  pressed: number;
}

/**
 * The tally of a task over the last `days` days (it counts arrivals: a card a later call removes keeps its count), built only from cards the viewer may see (a type that needs a capability the viewer lacks does not count). One bounded read; the «—» row (no source) comes
 * back with `name: null`.
 */
export async function loadSourceTally(workflowId: string | null, role: RoleKey, now = new Date(), days = 30): Promise<{ rows: SourceTallyRow[]; withoutSource: number; /** the window held more rows than one read takes: the numbers are not complete and must not be shown as if they were */ truncated: boolean }> {
  const since = tallyDay(new Date(now.getTime() - days * 86_400_000));
  const rows = await db.resultSourceDay.findMany({ where: { ...(workflowId ? { workflowId } : {}), day: { gte: since } }, take: TALLY_ROWS });
  // only the types and sources the rows name are read (not the whole registers)
  const typeKeys = [...new Set(rows.map((r) => r.typeKey).filter(Boolean))];
  const sourceKeys = [...new Set(rows.map((r) => r.sourceKey).filter(Boolean))];
  const [types, sources] = await Promise.all([
    typeKeys.length ? db.resultType.findMany({ where: { key: { in: typeKeys } } }) : [],
    sourceKeys.length ? db.resultSource.findMany({ where: { key: { in: sourceKeys } }, select: { key: true, nameAr: true, status: true, hidden: true, mergedInto: true } }) : [],
  ]);
  const visible = new Set(types.filter((t) => typeVisibleTo(role, t)).map((t) => t.key));
  const names = new Map(sources.filter((s) => role === "OWNER" || (s.status === "accepted" && !s.hidden && !s.mergedInto)).map((s) => [s.key, s.nameAr]));
  const by = new Map<string, SourceTallyRow>();
  for (const r of rows) {
    if (r.typeKey && !visible.has(r.typeKey)) continue;
    // a source the viewer may not see counts under «—» no more than a hidden one would: it is left out (a «new» source is the owner's)
    if (r.sourceKey && !names.has(r.sourceKey)) continue;
    const g = by.get(r.sourceKey) ?? { sourceKey: r.sourceKey, name: r.sourceKey ? (names.get(r.sourceKey) ?? null) : null, cards: 0, pressed: 0 };
    g.cards += r.cards;
    g.pressed += r.pressed;
    by.set(r.sourceKey, g);
  }
  const list = [...by.values()].sort((a, b) => b.cards - a.cards);
  return { rows: list, withoutSource: withoutSource(list), truncated: rows.length >= TALLY_ROWS };
}

const BACKFILL_KEY = "results.backfill";
interface BackfillState {
  after: string | null;
  done: boolean;
  /** `requestedBy` was seeded from the owner's-requests topic once */
  ownerSeeded: boolean;
}

const readState = async (): Promise<BackfillState> => {
  const row = await db.setting.findUnique({ where: { key: BACKFILL_KEY } });
  const v = (row?.value ?? {}) as Partial<BackfillState>;
  return { after: typeof v.after === "string" ? v.after : null, done: v.done === true, ownerSeeded: v.ownerSeeded === true };
};
const writeState = (s: BackfillState) => db.setting.upsert({ where: { key: BACKFILL_KEY }, create: { key: BACKFILL_KEY, value: s as unknown as Prisma.InputJsonValue }, update: { value: s as unknown as Prisma.InputJsonValue } });

export const BACKFILL_BATCH = 40;

/** Is there anything left for `backfillResultCards` to do? (Two small reads; the worker asks before it opens a slot, so a finished job leaves no row behind.) */
export async function backfillPending(): Promise<boolean> {
  const state = await readState();
  if (!state.done) return true;
  return !state.ownerSeeded && (await getSetting("results.ownerTopic")).trim() !== "";
}

/**
 * Copies the cards that sit inside the runs into rows, `BACKFILL_BATCH` runs at a time, in the order of the runs' ids, remembering where it stopped (the worker calls it again until `done`). Safe to repeat: a card is
 * the row of its thing, the same run twice writes the same rows. A card of the old JSON gets its task and «—» for its source; its type is the kind's own (the eight seeded), else none. Also seeds `requestedBy` once, from the
 * tasks whose results go to the topic the owner named in `results.ownerTopic` (empty = it waits, and tries again later).
 */
export async function backfillResultCards(now = new Date(), batch = BACKFILL_BATCH): Promise<{ runs: number; cards: number; done: boolean; seededOwner: number }> {
  const state = await readState();
  let seededOwner = 0;
  if (!state.ownerSeeded) {
    const topic = (await getSetting("results.ownerTopic")).trim();
    if (topic) {
      const want = nameKey(topic);
      const tasks = await db.workflow.findMany({ where: { resultTopic: { not: null }, requestedBy: "schedule" }, select: { id: true, resultTopic: true } });
      const ids = tasks.filter((t) => t.resultTopic && (t.resultTopic === topic || nameKey(t.resultTopic) === want)).map((t) => t.id);
      if (ids.length) seededOwner = (await db.workflow.updateMany({ where: { id: { in: ids }, requestedBy: "schedule" }, data: { requestedBy: "owner" } })).count;
      state.ownerSeeded = true;
    }
  }
  if (state.done) {
    await writeState(state);
    return { runs: 0, cards: 0, done: true, seededOwner };
  }
  const runs = await db.workflowRun.findMany({ where: { cards: { not: Prisma.DbNull }, ...(state.after ? { id: { gt: state.after } } : {}) }, orderBy: { id: "asc" }, take: batch, select: { id: true, workflowId: true, status: true, startedAt: true, cards: true } });
  const kindRows = await db.resultType.findMany({ where: { key: { in: [...CARD_KINDS] } }, select: { key: true } });
  const kindHas = new Set(kindRows.map((r) => r.key));
  let cards = 0;
  for (const r of runs) {
    const list = readCards(r.cards);
    if (!list.length) continue;
    const names: CardNames = { typeKeys: list.map((c) => (kindHas.has(c.kind) ? c.kind : "")), sourceKeys: list.map(() => []) };
    const res = await db.$transaction((tx) => writeCardRows(tx, { workflowId: r.workflowId, runId: r.id, runFailed: r.status === "failed", at: r.startedAt, backfill: true }, list, list.map(() => null), names));
    cards += res.written;
  }
  const done = runs.length < batch;
  await writeState({ ...state, after: runs.length ? runs[runs.length - 1]!.id : state.after, done });
  return { runs: runs.length, cards, done, seededOwner };
}
