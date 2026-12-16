/**
 * «النتائج» (v7 · 9-B, D278) — the server half of the card list. A FIXED number of reads whatever the number of cards: the registers (types, sources), the owner's own tasks when «طلباتي» is on, ONE count by type and ONE count by source over the
 * window, ONE page of cards, and the names of the page's tasks and sources. Search runs here over the title and the type's name; nothing is counted in the browser. The page read writes nothing.
 * A role reads only the cards of the types it may see (a type that needs a capability, or one the owner has not accepted yet, is not its own), and the source counts are made from those cards alone.
 */
import type { Prisma } from "@prisma/client";
import { windowOf, chipsOf, decodeCursor, encodeCursor, keysOfChip, sourceLabel, PAGE_SIZE, type Chip, type ResultFilters } from "@/core/results-filter";
import type { ResultPeriod } from "@/core/compare";
import { standingType, typeVisibleTo } from "@/core/result-types";
import { readCards, type ResultCard } from "@/core/result-cards";
import { canReadRunResult, cardsFor } from "@/core/run-access";
import { can, type RoleKey } from "@/core/roles";
import { offerButtons, sourceLink, type OfferedButton, type SourceLink } from "@/core/result-actions";
import { ownHosts } from "@/core/auth-guards";
import { carriesLine, lineChoiceOf, needsLine, offeredLines, type LineChoice } from "@/core/business-lines";
import { db } from "./db";
import { loadLines } from "./business-lines";

export interface SourceOption {
  key: string;
  name: string;
  count: number;
}

export interface ListedCard {
  id: string;
  card: ResultCard;
  /** the stored words of where it stands: waiting · decided · problem · other · deciding */
  filterState: string;
  typeName: string | null;
  taskKey: string;
  /** «اسم المهمة · اسم المصدر»: drawn by code from the keys */
  label: string;
  at: string;
  /** the buttons it offers this reader, with the words of the owner and the reason one is disabled */
  buttons: OfferedButton[];
  /** «اضغط هنا»: the page where the thing was found (https, never this site) */
  link: SourceLink | null;
}

/** v7 · 9-C: the lines the filter offers — the owner's lines in his order (no count: «النتايج» carries none), and «بلا خط» when a task this reader may see has none */
export interface ResultLineFilter {
  options: { key: string; nameAr: string }[];
  none: boolean;
  chosen: LineChoice;
}

export interface ResultList {
  /** v7 · 9-C: null when the lines could not be read */
  lineFilter: ResultLineFilter | null;
  /** every card the role may read in the window (with the filters but the type) */
  all: number;
  chips: Chip[];
  sources: SourceOption[];
  cards: ListedCard[];
  nextCursor: string | null;
}

const TYPE_ROWS = 200;
const SOURCE_ROWS = 300;
const TASK_ROWS = 2000;
/** every button there can be: six a type (the cap of `BUTTONS_PER_TYPE`) over the types read, so the read has no silent cut */
const BUTTON_ROWS = 6 * TYPE_ROWS;
/** what a card of the list reads: not its history, which only the card's own page needs */
const CARD_COLUMNS = { id: true, workflowId: true, thingKey: true, typeKey: true, kind: true, title: true, state: true, filterState: true, facts: true, warn: true, changed: true, image: true, details: true, links: true, builtBy: true, buttons: true, cardDate: true, sources: { select: { sourceKey: true } } } as const;
const SOURCE_GROUPS = 200;

export async function loadResultList(f: ResultFilters, period: ResultPeriod, role: RoleKey | null): Promise<ResultList> {
  const { start, end } = windowOf(period);
  const [types, sources, tasks, buttons, lineRows] = await Promise.all([
    db.resultType.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: TYPE_ROWS }),
    db.resultSource.findMany({ select: { key: true, nameAr: true, status: true, mergedInto: true, hidden: true }, take: SOURCE_ROWS }),
    // the tasks once: their names for the labels, the area each belongs to (a role reads only the results of the areas it may), and who asked for them («طلباتي»)
    db.workflow.findMany({ select: { id: true, key: true, name: true, domain: true, requestedBy: true, assigneeKey: true, lines: true, archivedAt: true, mergedInto: true }, take: TASK_ROWS }),
    // the words and the effect of every button, once (a card only carries the keys it picked)
    db.resultButton.findMany({ select: { key: true, typeKey: true, words: true, effect: true, hidden: true, sortOrder: true }, where: { hidden: false }, orderBy: [{ typeKey: "asc" }, { sortOrder: "asc" }], take: BUTTON_ROWS }),
    // v7 · 9-C: the owner's lines (small, steady, cached): the filter box, and the line chosen resolved in memory into the keys of the tasks that carry it
    loadLines().catch(() => null),
  ]);
  // the types this role reads: the type itself AND the one it stands for after a merge (a type merged into one that needs a capability is read by those who hold it)
  const visible = types.filter((t) => typeVisibleTo(role, t) && (() => { const end = standingType(types, t.key); return !!end && typeVisibleTo(role, end); })());
  // the tasks this role reads the results of; «طلباتي» is the owner's alone
  const readable = tasks.filter((w) => canReadRunResult(role, w.domain));
  const everyTask = readable.length === tasks.length;
  const mine = f.mine && (role === "OWNER" || role === null) ? readable.filter((w) => w.requestedBy === "owner") : null;
  const taskScope: Prisma.ResultCardWhereInput[] = everyTask ? [] : [{ workflowId: { in: readable.map((w) => w.id) } }];
  // v7 · 9-C: a line chosen = the tasks (of those this role reads) that carry it, worked out here in memory, never a query per line; a result is under the line of its task («عام» serves them all)
  const lineChoice: LineChoice = lineRows ? lineChoiceOf(f.line, lineRows) : { kind: "all" };
  const lineTasks = lineRows && lineChoice.kind !== "all" ? readable.filter((w) => !w.archivedAt && !w.mergedInto).filter((w) => (lineChoice.kind === "none" ? needsLine(w.lines) : carriesLine(w.lines, lineRows, lineChoice.key))) : null;
  const lineScope: Prisma.ResultCardWhereInput[] = lineTasks ? [{ workflowId: { in: lineTasks.map((w) => w.id) } }] : [];
  const visibleKeys = visible.map((t) => t.key);
  const typeScope: Prisma.ResultCardWhereInput = { OR: [{ typeKey: "" }, { typeKey: { in: visibleKeys } }] };
  // Prisma passes the search word to `ILIKE` as it is (it does not escape `%` and `_`), so the wildcards are escaped here with Postgres' own escape character
  const words = f.q?.toLowerCase() ?? null;
  // a role without `money.view` reads the card with its figures blanked, so the search does not look in the title (a figure typed would tell it that a card holding it exists): the type's name only
  const searchTitle = !role || can(role, "money.view");
  const byName = words ? visible.filter((t) => t.nameAr.toLowerCase().includes(words)).map((t) => t.key) : [];
  // a source the role may not see filters nothing in: it finds no card (the label and the options hide it the same way)
  const seeSource = (x: { status: string; hidden: boolean; mergedInto: string | null }) => role === "OWNER" || role === null || (x.status === "accepted" && !x.hidden && !x.mergedInto);
  const sourceOk = !f.source || sources.some((x) => x.key === f.source && seeSource(x));
  const base: Prisma.ResultCardWhereInput[] = [
    typeScope,
    ...taskScope,
    ...lineScope,
    { cardDate: { gte: start, lt: end } },
    ...(f.state === "new" ? [{ state: { in: ["new", "changed"] } }] : f.state ? [{ filterState: f.state }] : []),
    ...(f.source ? [{ sources: { some: { sourceKey: { in: sourceOk ? sourceKeysOf(sources, f.source) : [] }, cardDate: { gte: start, lt: end } } } }] : []),
    ...(mine ? [{ workflowId: { in: mine.map((w) => w.id) } }] : []),
    ...(words && f.q ? [{ OR: [...(searchTitle ? [{ title: { contains: f.q.replace(/[\\%_]/g, (c) => `\\${c}`), mode: "insensitive" as const } }] : []), ...(byName.length ? [{ typeKey: { in: byName } }] : [])] }] : []),
  ];
  // the chip chosen narrows the page; the counts of the chips are made WITHOUT it (so the others stay visible)
  const chipKeys = f.type ? keysOfChip(visible, f.type) : null;
  const where: Prisma.ResultCardWhereInput = { AND: [...base, ...(chipKeys ? [{ typeKey: { in: chipKeys } }] : [])] };
  const cursor = decodeCursor(f, period);
  const pageWhere: Prisma.ResultCardWhereInput = cursor ? { AND: [where, { OR: [{ cardDate: { lt: cursor.at } }, { cardDate: cursor.at, id: { lt: cursor.id } }] }] } : where;
  const [byType, bySource, rows] = await Promise.all([
    db.resultCard.groupBy({ by: ["typeKey"], where: { AND: base }, _count: { _all: true } }),
    // the sources offered are made from the cards the role may read in the window (the source filter itself is not applied to its own counts)
    db.resultCardSource.groupBy({ by: ["sourceKey"], where: { cardDate: { gte: start, lt: end }, OR: [{ typeKey: "" }, { typeKey: { in: visibleKeys } }], ...(everyTask ? {} : { workflowId: { in: readable.map((w) => w.id) } }) }, _count: { _all: true }, orderBy: { _count: { sourceKey: "desc" } }, take: SOURCE_GROUPS }),
    db.resultCard.findMany({ where: pageWhere, orderBy: [{ cardDate: "desc" }, { id: "desc" }], take: PAGE_SIZE + 1, select: CARD_COLUMNS }),
  ]);
  const more = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  // this site's own address (the same fallback the rest of the site uses when `APP_URL` is not set), so a link back to the site is never offered as a source
  const own = ownHosts({ host: null, forwardedHost: null, appUrl: process.env.APP_URL?.trim() || "https://mediabuyer.zakiai.io" });
  const sourceByKey = new Map(sources.map((x) => [x.key, x]));
  const buttonByKey = new Map(buttons.map((b) => [b.key, b]));
  const wf = new Map(tasks.map((w) => [w.id, w]));
  const names = new Map(types.map((t) => [t.key, t.nameAr]));
  const { all, chips: counted } = chipsOf(types, new Map(byType.map((g) => [g.typeKey, g._count._all])), role);
  // the type or the source chosen stays in its row with a zero when the window leaves it without a card: the screen keeps saying what is on
  const chipPicked = f.type && !counted.some((c) => c.key === f.type) ? visible.find((t) => t.key === f.type && !t.mergedInto) : undefined;
  const chips = chipPicked ? [...counted, { key: chipPicked.key, name: chipPicked.nameAr, count: 0 }] : counted;
  const sourceOptions0 = sourcesOffered(sources, seeSource, bySource.map((g) => ({ key: g.sourceKey, count: g._count._all })));
  const sourcePicked = f.source && !sourceOptions0.some((o) => o.key === f.source) ? sources.find((x) => x.key === f.source && !x.mergedInto && seeSource(x)) : undefined;
  const sourceOptions = sourcePicked ? [...sourceOptions0, { key: sourcePicked.key, name: sourcePicked.nameAr, count: 0 }] : sourceOptions0;
  const last = page[page.length - 1];
  // the lines on offer come from the tasks that are alive (a put-away or merged task adds neither a line nor «بلا خط»), the same tasks «المهام» counts
  const alive = readable.filter((w) => !w.archivedAt && !w.mergedInto);
  const lineFilter: ResultLineFilter | null = lineRows
    ? {
        // the lines on offer; a role is offered only the lines of the tasks it reads (the owner: every line he has)
        options: offeredLines(lineRows)
          .filter((l) => role === "OWNER" || role === null || alive.some((w) => carriesLine(w.lines, lineRows, l.key)))
          .map((l) => ({ key: l.key, nameAr: l.nameAr })),
        none: alive.some((w) => needsLine(w.lines)),
        chosen: lineChoice,
      }
    : null;
  return {
    lineFilter,
    all,
    chips,
    sources: sourceOptions,
    cards: page.map((r) => {
      const w = wf.get(r.workflowId);
      // a card a role may not read the money of is read as the run lines read it: the figures are blanked (a row that does not read as a card is shown by its title alone, through the same redaction)
      const parsed = readCards([toCardInput(r)])[0] ?? titleOnly(r.title);
      return {
        id: r.id,
        card: cardsFor(role, [parsed])[0]!,
        filterState: r.filterState,
        typeName: r.typeKey ? (names.get(r.typeKey) ?? null) : null,
        taskKey: w?.key ?? "",
        label: sourceLabel(w?.name ?? "—", r.sources.map((s) => s.sourceKey), sourceByKey, role),
        at: r.cardDate.toISOString(),
        buttons: offerButtons({ typeKey: r.typeKey, filterState: r.filterState, buttons: asKeys(r.buttons) }, buttonByKey, role, w?.assigneeKey ?? null),
        link: sourceLink(asStrings(r.links), own, !role || can(role, "money.view")),
      };
    }),
    nextCursor: more && last ? encodeCursor(f, period, { at: last.cardDate, id: last.id }) : null,
  };
}

/** a row that does not read as a card: shown by its title alone */
function titleOnly(title: string): ResultCard {
  return { kind: "summary", key: null, title, state: "fyi", facts: [], warn: null, changed: null, image: null, details: null, links: [], built_by: null } as ResultCard;
}

/** the key a source filter means: itself and every source merged into it (a card keeps the key it was written with) */
function sourceKeysOf(sources: readonly { key: string; mergedInto: string | null }[], key: string): string[] {
  const out = new Set([key]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of sources) if (s.mergedInto && out.has(s.mergedInto) && !out.has(s.key)) (out.add(s.key), (grew = true));
  }
  return [...out];
}

/** the sources the filter offers: one per source that stands, with the cards of the sources merged into it, the most cards first */
function sourcesOffered<S extends { key: string; nameAr: string; status: string; hidden: boolean; mergedInto: string | null }>(sources: readonly S[], seen: (s: S) => boolean, counts: readonly { key: string; count: number }[]): SourceOption[] {
  const by = new Map(sources.map((s) => [s.key, s]));
  const stand = (k: string): string => {
    let cur = k;
    const seen = new Set<string>();
    while (by.get(cur)?.mergedInto && !seen.has(cur)) {
      seen.add(cur);
      cur = by.get(cur)!.mergedInto!;
    }
    return cur;
  };
  const sum = new Map<string, number>();
  for (const c of counts) {
    if (!c.key || !by.has(c.key)) continue;
    const s = stand(c.key);
    const end = by.get(s);
    // a source the role may not see is not offered, and its cards are not counted under another name
    if (end && seen(end) && !end.mergedInto) sum.set(s, (sum.get(s) ?? 0) + c.count);
  }
  return [...sum].map(([key, count]) => ({ key, name: by.get(key)!.nameAr, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const asStrings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 3) : []);
const asKeys = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 3) : []);

/** the row as the shape `readCards` reads (it validates every part again: a row with a bad part is shown as its title alone) */
function toCardInput(r: { kind: string; title: string; state: string; facts: unknown; warn: string | null; changed: string | null; image: string | null; details: string | null; links: unknown; builtBy: unknown; thingKey: string }) {
  return { kind: r.kind || "summary", key: r.thingKey, title: r.title, state: r.state, facts: r.facts, warn: r.warn, changed: r.changed, image: r.image, details: r.details, links: r.links, built_by: r.builtBy };
}


/**
 * D341 · «ليش آخر نتيجة قديمة؟»: when the newest RUN the site knows is newer than the newest CARD, the page says so (a run that sent no cards is a run, not a result). Two small reads; the owner sees the real answer: «اشتغلت ولا بعتت بطاقات» or «ما اشتغلت».
 */
export async function loadRunVsCard(role: RoleKey | null): Promise<{ runAt: Date; runName: string; cardAt: Date | null } | null> {
  // only the runs of the areas this role reads (an ops role does not learn the name of an ads job)
  const domains = (["ads", "ops"] as const).filter((d) => canReadRunResult(role, d));
  if (domains.length === 0) return null;
  const [run, card] = await Promise.all([
    db.workflowRun.findFirst({ where: { status: { in: ["ok", "failed", "running", "waiting"] }, workflow: { domain: { in: [...domains] } } }, orderBy: { startedAt: "desc" }, select: { startedAt: true, workflow: { select: { name: true } } } }),
    db.resultCard.findFirst({ orderBy: { cardDate: "desc" }, select: { cardDate: true } }),
  ]);
  return run ? { runAt: run.startedAt, runName: run.workflow.name, cardAt: card?.cardDate ?? null } : null;
}
