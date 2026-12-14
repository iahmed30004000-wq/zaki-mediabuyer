/**
 * «النتائج» (v7 · 9-B, D278) — the server half of the card list. A FIXED number of reads whatever the number of cards: the registers (types, sources), the owner's own tasks when «طلباتي» is on, ONE count by type and ONE count by source over the
 * window, ONE page of cards, and the names of the page's tasks and sources. Search runs here over the title and the type's name; nothing is counted in the browser. The page read writes nothing.
 * A role reads only the cards of the types it may see (a type that needs a capability, or one the owner has not accepted yet, is not its own), and the source counts are made from those cards alone.
 */
import type { Prisma } from "@prisma/client";
import { windowOf, chipsOf, decodeCursor, encodeCursor, keysOfChip, sourceLabel, PAGE_SIZE, type Chip, type ResultFilters } from "@/core/results-filter";
import type { ResultPeriod } from "@/core/compare";
import { typeVisibleTo } from "@/core/result-types";
import { readCards, type ResultCard } from "@/core/result-cards";
import type { RoleKey } from "@/core/roles";
import { db } from "./db";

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
  /** the keys of the buttons it offers (the words and the effects come with the press) */
  buttons: string[];
}

export interface ResultList {
  /** every card the role may read in the window (with the filters but the type) */
  all: number;
  chips: Chip[];
  sources: SourceOption[];
  cards: ListedCard[];
  nextCursor: string | null;
}

const TYPE_ROWS = 200;
const SOURCE_ROWS = 300;
const MINE_TASKS = 500;
const SOURCE_GROUPS = 200;

export async function loadResultList(f: ResultFilters, period: ResultPeriod, role: RoleKey | null): Promise<ResultList> {
  const { start, end } = windowOf(period);
  const [types, sources, mine] = await Promise.all([
    db.resultType.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: TYPE_ROWS }),
    db.resultSource.findMany({ select: { key: true, nameAr: true, status: true, mergedInto: true, hidden: true }, take: SOURCE_ROWS }),
    f.mine ? db.workflow.findMany({ where: { requestedBy: "owner" }, select: { id: true }, take: MINE_TASKS }) : Promise.resolve(null),
  ]);
  // the types this role reads, and the one search by the type's name
  const visible = types.filter((t) => typeVisibleTo(role, t));
  const visibleKeys = visible.map((t) => t.key);
  const typeScope: Prisma.ResultCardWhereInput = { OR: [{ typeKey: "" }, { typeKey: { in: visibleKeys } }] };
  const words = f.q?.toLowerCase() ?? null;
  const byName = words ? visible.filter((t) => t.nameAr.toLowerCase().includes(words)).map((t) => t.key) : [];
  const base: Prisma.ResultCardWhereInput[] = [
    typeScope,
    { cardDate: { gte: start, lt: end } },
    ...(f.state === "new" ? [{ state: { in: ["new", "changed"] } }] : f.state ? [{ filterState: f.state }] : []),
    ...(f.source ? [{ sources: { some: { sourceKey: { in: sourceKeysOf(sources, f.source) } } } }] : []),
    ...(mine ? [{ workflowId: { in: mine.map((w) => w.id) } }] : []),
    ...(words && f.q ? [{ OR: [{ title: { contains: f.q, mode: "insensitive" as const } }, ...(byName.length ? [{ typeKey: { in: byName } }] : [])] }] : []),
  ];
  // the chip chosen narrows the page; the counts of the chips are made WITHOUT it (so the others stay visible)
  const chipKeys = f.type ? keysOfChip(visible, f.type) : null;
  const where: Prisma.ResultCardWhereInput = { AND: [...base, ...(chipKeys ? [{ typeKey: { in: chipKeys } }] : [])] };
  const cursor = decodeCursor(f, period);
  const pageWhere: Prisma.ResultCardWhereInput = cursor ? { AND: [where, { OR: [{ cardDate: { lt: cursor.at } }, { cardDate: cursor.at, id: { lt: cursor.id } }] }] } : where;
  const [byType, bySource, rows] = await Promise.all([
    db.resultCard.groupBy({ by: ["typeKey"], where: { AND: base }, _count: { _all: true } }),
    // the sources offered are made from the cards the role may read in the window (the source filter itself is not applied to its own counts)
    db.resultCardSource.groupBy({ by: ["sourceKey"], where: { cardDate: { gte: start, lt: end }, OR: [{ typeKey: "" }, { typeKey: { in: visibleKeys } }] }, _count: { _all: true }, orderBy: { _count: { sourceKey: "desc" } }, take: SOURCE_GROUPS }),
    db.resultCard.findMany({ where: pageWhere, orderBy: [{ cardDate: "desc" }, { id: "desc" }], take: PAGE_SIZE + 1, include: { sources: { select: { sourceKey: true } } } }),
  ]);
  const more = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  const taskIds = [...new Set(page.map((r) => r.workflowId))];
  const workflows = taskIds.length ? await db.workflow.findMany({ where: { id: { in: taskIds } }, select: { id: true, key: true, name: true } }) : [];
  const wf = new Map(workflows.map((w) => [w.id, w]));
  const names = new Map(types.map((t) => [t.key, t.nameAr]));
  const { all, chips } = chipsOf(types, new Map(byType.map((g) => [g.typeKey, g._count._all])), role);
  const seeSource = (s: { status: string; hidden: boolean; mergedInto: string | null }) => role === "OWNER" || role === null || (s.status === "accepted" && !s.hidden && !s.mergedInto);
  const sourceOptions = sourcesOffered(sources, seeSource, bySource.map((g) => ({ key: g.sourceKey, count: g._count._all })));
  const last = page[page.length - 1];
  return {
    all,
    chips,
    sources: sourceOptions,
    cards: page.map((r) => {
      const w = wf.get(r.workflowId);
      const card = readCards([toCardInput(r)])[0];
      return {
        id: r.id,
        card: card ?? { kind: "summary", key: null, title: r.title, state: "fyi", facts: [], warn: null, changed: null, image: null, details: null, links: [], built_by: null } as unknown as ResultCard,
        filterState: r.filterState,
        typeName: r.typeKey ? (names.get(r.typeKey) ?? null) : null,
        taskKey: w?.key ?? "",
        label: sourceLabel(w?.name ?? "—", r.sources.map((s) => s.sourceKey), sources, role),
        at: r.cardDate.toISOString(),
        buttons: asKeys(r.buttons),
      };
    }),
    nextCursor: more && last ? encodeCursor(f, period, { at: last.cardDate, id: last.id }) : null,
  };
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

const asKeys = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 3) : []);

/** the row as the shape `readCards` reads (it validates every part again: a row with a bad part is shown as its title alone) */
function toCardInput(r: { kind: string; title: string; state: string; facts: unknown; warn: string | null; changed: string | null; image: string | null; details: string | null; links: unknown; builtBy: unknown; thingKey: string }) {
  return { kind: r.kind || "summary", key: r.thingKey, title: r.title, state: r.state, facts: r.facts, warn: r.warn, changed: r.changed, image: r.image, details: r.details, links: r.links, built_by: r.builtBy };
}
