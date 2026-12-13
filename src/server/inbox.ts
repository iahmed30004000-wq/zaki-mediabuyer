/**
 * «بانتظارك», the server side: reads the tables that already exist (ChangeSet, Approval, Handoff — no new table) and turns every open
 * decision into one `InboxItem` (src/core/inbox.ts). The ACTIONS stay on the endpoints that already do them
 * (/api/changes/[id], /api/approvals/[id], /api/handoffs/[id]) — nothing new can spend money.
 */
import { ENDED_STATUSES, ENDED_WORD } from "@/core/approval-end";
import { cache } from "react";
import { GraphSchema } from "@/core/workflow";
import { fitsRow, type RowDecision } from "@/core/row-decision";
import { handoffNeedsOwner, itemId, fromAdvice, fromApproval, fromOrder, fromChange, fromHandoff, inboxFor, sortInbox, splitItemId, type InboxDomain, type InboxItem } from "@/core/inbox";
import { isDemo } from "@/core/readiness";
import { trialSentence } from "@/core/reached-meta";
import { can } from "@/core/roles";
import { loadChanges, type ChangeView } from "@/lib/changes-view";
import { countsInBadge, GENERAL, splitByTask, type Placement } from "@/core/country-scope";
import type { Caller } from "./auth";
import { jobPlacements } from "./country";
import { db } from "./db";
import { listApprovals, type ApprovalView } from "./approvals";
import { listHandoffs } from "./handoffs";
import { closeLapsed } from "./orders";

const demo = () => isDemo(process.env);

function changeIn(c: ChangeView) {
  return { id: c.id, state: c.state, by: c.by, reasonCode: c.reasonCode, sentence: c.sentence, target: c.target, before: c.before, after: c.after, spendDeltaDaily: c.spendDeltaDaily, atIso: c.atIso ?? null, launch: c.launch ?? false, auto: c.auto, live: c.live };
}

const approvalIn = (a: ApprovalView) => a;

/** The jobs whose agent gave advice the owner has not answered (switched off, finished and archived ones are not asked about). */
async function adviceItems(): Promise<InboxItem[]> {
  const rows = await db.workflow.findMany({ where: { advice: { not: null }, decision: null, enabled: true, finishedAt: null, archivedAt: null }, orderBy: { number: "asc" } });
  return rows.map((r) => fromAdvice({ key: r.key, number: r.number, name: r.name, domain: r.domain === "ops" ? "ops" : "ads", advice: r.advice!, adviceText: r.adviceText, runsFrom: r.runsFrom, at: r.updatedAt.toISOString() }));
}

/** The standing orders that wait for the owner: a loosening one not yet approved, and an active one Claude asked to end. */
async function orderItems(): Promise<InboxItem[]> {
  await closeLapsed();
  const rows = await db.standingOrder.findMany({ where: { OR: [{ status: "pending" }, { status: "active", endRequestedAt: { not: null } }] }, orderBy: { createdAt: "desc" } });
  return rows.map((o) => fromOrder({ id: o.id, text: o.text, domain: o.domain, pending: o.status === "pending", endRequested: !!o.endRequestedAt, source: o.source, createdAt: (o.endRequestedAt ?? o.createdAt).toISOString() }));
}

/**
 * D201: the five reads every open decision comes from, once per request — the red number in the header, the list and the office's decisions each ran all five (and the rows of 60 change sets with their items) on every page.
 * It never changes what is shown: the same rows, read once.
 */
const openSources = cache(async () => {
  const [changes, approvals, handoffs, advice, orders] = await Promise.all([
    loadChanges(),
    demo() ? Promise.resolve([]) : listApprovals({ status: ["pending"] }),
    demo() ? Promise.resolve([]) : listHandoffs({ status: ["open", "claimed"] }),
    demo() ? Promise.resolve([]) : adviceItems(),
    demo() ? Promise.resolve([]) : orderItems(),
  ]);
  return { changes, approvals, handoffs, advice, orders };
});

/** Every open decision, in the order it should be read, for the areas this caller's role may look at (docs/rebuild/05-permissions.md §3). */
export async function loadInbox(caller: Caller, opts: { limit?: number; domain?: InboxDomain; /** T11 · D180: only what belongs under this country: a request or an approval takes its country from its task; one with no task (a change to a campaign, a standing order) is not hidden */ country?: string | null; /** only the ones whose task has no country yet (the list that opens from the strip) */ unplaced?: boolean } = {}): Promise<InboxItem[]> {
  const { changes, approvals, handoffs, advice, orders } = await openSources();
  const items = [
    ...changes.filter((c) => c.state === "pending_approval").map((c) => fromChange(changeIn(c))),
    ...approvals.map((a) => fromApproval(approvalIn(a))),
    ...handoffs.filter(handoffNeedsOwner).map((h) => fromHandoff(h)),
    ...advice,
    ...orders,
  ];
  const mine = byCountry(inboxFor(items, caller.role), await countryOf(opts), opts);
  const sorted = sortInbox(opts.domain ? mine.filter((i) => i.domain === opts.domain) : mine);
  return opts.limit ? sorted.slice(0, opts.limit) : sorted;
}

/**
 * v7 · 1-B — THE DECISION IS ON THE ROW: for each task that has an open request, the decision (the same card's item) and whether its compact form is enough (src/core/row-decision.ts). It reads ONLY the open requests (the tasks page does not
 * need the other four reads of the inbox: change sets, handoffs, advice, orders), plus one query for the drawings of the tasks that have one — never one read per row.
 */
const rowSources = cache(async () => {
  const approvals = demo() ? [] : await listApprovals({ status: ["pending"], limit: 200 });
  const tied = approvals.filter((a) => a.workflowKey && a.runRef);
  if (!tied.length) return { tied, red: new Set<string>() };
  const wfs = await db.workflow.findMany({ where: { key: { in: [...new Set(tied.map((a) => a.workflowKey!))] } }, select: { key: true, graph: true } });
  const red = new Set<string>();
  for (const w of wfs) {
    const g = GraphSchema.safeParse(w.graph);
    if (g.success) for (const n of g.data.nodes) if (n.permission === "red") red.add(`${w.key}:${n.id}`);
  }
  return { tied, red };
});

export async function rowDecisions(caller: Caller): Promise<Map<string, RowDecision>> {
  if (demo()) return new Map();
  const { tied, red } = await rowSources();
  const byId = new Map(tied.map((a) => [itemId("approval", a.id), a]));
  const items = inboxFor(tied.map((a) => fromApproval(approvalIn(a))), caller.role).sort((a, b) => b.at.localeCompare(a.at));
  const out = new Map<string, RowDecision>();
  for (const item of items) {
    const a = byId.get(item.id)!;
    // the newest request of a task is the one its row shows (one open request per task and step)
    if (!out.has(a.workflowKey!)) out.set(a.workflowKey!, { item, compact: fitsRow(item, !!a.nodeId && red.has(`${a.workflowKey}:${a.nodeId}`)) });
  }
  return out;
}

type CountryOpts = { country?: string | null; unplaced?: boolean };
const countryOf = async (o: CountryOpts) => (o.country || o.unplaced ? await jobPlacements() : null);

/** T11 · D180: keeps what belongs under the country (a task's rows by their task), or — with `unplaced` — only what waits on a task without a country. */
function byCountry<T extends { from?: { jobKey?: string } | null }>(items: T[], places: Map<string, Placement> | null, o: CountryOpts): T[] {
  if (!places || (!o.country && !o.unplaced)) return items;
  const { shown, unplaced } = splitByTask(items, (i) => i.from?.jobKey, places, o.country ?? "");
  return o.unplaced ? unplaced : shown;
}

/** What the owner put off, and when it comes back. */
export async function loadInboxLater(caller: Caller, opts: CountryOpts = {}): Promise<InboxItem[]> {
  if (demo()) return [];
  const rows = await listApprovals({ status: ["postponed"] });
  return byCountry(inboxFor(rows.map((a) => fromApproval(approvalIn(a))), caller.role), await countryOf(opts), opts).sort((a, b) => (a.postponedUntil ?? "").localeCompare(b.postponedUntil ?? ""));
}

export interface DoneItem {
  id: string;
  /** the task it came from (an approval's), when it has one: its country is the task's */
  jobKey?: string;
  title: string;
  /** what happened: «وافقت» · «رفضت» · «تنفّذ» · «انرجع» · «فشل» · «انتهى وقته» */
  outcome: string;
  tone: "ok" | "neutral" | "danger";
  /** who decided: «إنت» · «قاعدة الخاسر» · «Claude» … */
  by: string;
  at: string;
  /** decided by a rule on its own (the safety net), not by the owner */
  auto: boolean;
  /** a change that ran and can be reverted */
  canRollback: boolean;
  href: string;
}

const OUTCOME: Record<string, { text: string; tone: DoneItem["tone"] }> = {
  approved: { text: "وافقت", tone: "ok" },
  rejected: { text: "رفضت", tone: "neutral" },
  cancelled: { text: "انلغى", tone: "neutral" },
  expired: { text: "انتهى وقته", tone: "neutral" },
  executed: { text: "تنفّذ", tone: "ok" },
  rolled_back: { text: "انرجع", tone: "neutral" },
  executing: { text: "عم يتنفّذ", tone: "neutral" },
  failed: { text: "فشل", tone: "danger" },
  // v7 · 1-B: a request that ended with no decision says its own word (never the raw status), and it is nobody's decision
  ended_day: { text: ENDED_WORD.ended_day, tone: "neutral" },
  ended_time: { text: ENDED_WORD.ended_time, tone: "neutral" },
  superseded: { text: ENDED_WORD.superseded, tone: "neutral" },
};

/** The last 30 days of decisions: the owner's answers and what the rules did by themselves. */
export async function loadInboxDone(_caller: Caller, opts: { days?: number; autoOnly?: boolean } & CountryOpts = {}): Promise<DoneItem[]> {
  const since = new Date(Date.now() - (opts.days ?? 30) * 86_400_000);
  const [changes, approvals] = await Promise.all([
    loadChanges(),
    demo() ? Promise.resolve([]) : listApprovals({ status: ["approved", "rejected", "cancelled", "expired", ...ENDED_STATUSES], since, limit: 200 }),
  ]);
  const fromChanges: DoneItem[] = changes
    .filter((c) => c.state !== "pending_approval")
    .map((c) => {
      const base = OUTCOME[c.state] ?? { text: c.state, tone: "neutral" as const };
      // R-22: a change that ran as a trial says so — «تنفّذ» is only for what really reached Meta
      const trial = c.state === "executed" && !c.reached;
      const o = trial ? { text: "تجربة: ما انبعت لميتا", tone: "neutral" as const } : base;
      return { id: `change:${c.id}`, title: c.state === "executed" ? trialSentence(c.reached, c.sentence) : c.sentence, outcome: o.text, tone: o.tone, by: c.auto ? c.by : "إنت", at: c.atIso ?? c.at, auto: c.auto, canRollback: c.state === "executed" && c.live, href: `/inbox/${encodeURIComponent(`change:${c.id}`)}` };
    });
  const fromApprovals: DoneItem[] = approvals.map((a) => {
    const o = OUTCOME[a.status] ?? { text: a.status, tone: "neutral" as const };
    return { id: `approval:${a.id}`, ...(a.workflowKey ? { jobKey: a.workflowKey } : {}), title: a.title, outcome: o.text, tone: o.tone, by: a.decidedBy ?? ((ENDED_STATUSES as readonly string[]).includes(a.status) ? "الموقع" : "إنت"), at: a.decidedAt ?? a.createdAt, auto: false, canRollback: false, href: `/inbox/${encodeURIComponent(`approval:${a.id}`)}` };
  });
  const places = await countryOf(opts);
  const split = places ? splitByTask([...fromChanges, ...fromApprovals], (d) => d.jobKey, places, opts.country ?? "") : null;
  const all = (split ? (opts.unplaced ? split.unplaced : split.shown) : [...fromChanges, ...fromApprovals]).sort((a, b) => b.at.localeCompare(a.at));
  return opts.autoOnly ? all.filter((d) => d.auto) : all;
}

export interface InboxLookup {
  state: "open" | "later" | "done" | "missing";
  item: InboxItem | null;
  /** for a decided one: what happened */
  outcome?: string;
}

/** One item by its id (`approval:…`): open, put off, already decided — or not there. Telegram and the ring screen open this. */
export async function getInboxItem(caller: Caller, id: string): Promise<InboxLookup> {
  const parts = splitItemId(id);
  if (!parts) return { state: "missing", item: null };
  const open = (await loadInbox(caller)).find((i) => i.id === id);
  if (open) return { state: "open", item: open };
  const later = (await loadInboxLater(caller)).find((i) => i.id === id);
  if (later) return { state: "later", item: later };
  if (parts.source === "approval" && !demo()) {
    const [a] = await listApprovals({ ids: [parts.rowId] });
    if (a) return { state: "done", item: fromApproval(approvalIn(a)), outcome: OUTCOME[a.status]?.text ?? a.status };
  }
  if (parts.source === "advice" && !demo()) {
    const done = await db.workflow.findUnique({ where: { key: parts.rowId } });
    if (done && done.decision) return { state: "done", item: fromAdvice({ key: done.key, number: done.number, name: done.name, domain: done.domain === "ops" ? "ops" : "ads", advice: done.advice ?? "keep", adviceText: done.adviceText, runsFrom: done.runsFrom, at: done.updatedAt.toISOString() }), outcome: done.decision === "cancel" ? "ألغيتها" : done.decision === "merge" ? "دمجتها" : "خلّيتها" };
  }
  if (parts.source === "change") {
    const c = (await loadChanges()).find((x) => x.id === parts.rowId);
    if (c) return { state: "done", item: fromChange(changeIn(c)), outcome: OUTCOME[c.state]?.text ?? c.state };
  }
  return { state: "missing", item: null };
}

/** What the red number counts under the header's country (T11 · D185, D190): the same rows the number counts, so the office's decisions and its count read one rule. `limit` cuts the list, never the count. */
export async function loadInboxForBadge(caller: Caller, country: string, opts: { limit?: number } = {}): Promise<InboxItem[]> {
  const places = await jobPlacements();
  const rows = (await loadInbox(caller)).filter((i) => countsInBadge(i.from?.jobKey ? (places.get(i.from.jobKey) ?? ({ kind: "unset", why: "empty" } as const)) : null, country));
  return opts.limit ? rows.slice(0, opts.limit) : rows;
}

/** The office's decisions at the door and their number (T11 · D190): one rule with the red number — under a country its own, what has no country, and «عام»; under «عام» all of them. */
export async function officeDecisions(caller: Caller, country: string, limit: number): Promise<{ items: InboxItem[]; count: number }> {
  const [items, count] = await Promise.all([country === GENERAL ? loadInbox(caller, { limit }) : loadInboxForBadge(caller, country, { limit }), countInbox(caller, country)]);
  return { items, count };
}

/** The red number beside «بانتظارك»: cheap (counts, no rows), the same conditions as `loadInbox`; with a country it reads the rows to place each one. */
export async function countInbox(caller?: Caller | null, country?: string | null): Promise<number> {
  try {
    if (caller && !can(caller.role, "inbox.view")) return 0;
    // T11 · D185: under a country the number is that country's, plus everything that has no country (so nothing is hidden), plus what is «عام»; the exact rows are read, the same as the list
    if (caller && country) return (await loadInboxForBadge(caller, country)).length;
    // a role that sees only some areas gets the exact count of what it sees (the cheap count below is for the ones that see all three)
    if (caller && !(can(caller.role, "ads.view") && can(caller.role, "ops.view") && can(caller.role, "work.view"))) return (await loadInbox(caller)).length;
    if (demo()) return (await loadChanges()).filter((c) => c.state === "pending_approval").length;
    const [changes, asks, handoffs, advice, orders] = await Promise.all([
      db.changeSet.count({ where: { state: { in: ["pending_approval", "simulated"] } } }),
      db.approval.count({ where: { status: "pending" } }),
      listHandoffs({ status: ["open", "claimed"], limit: 200 }),
      db.workflow.count({ where: { advice: { not: null }, decision: null, enabled: true, finishedAt: null, archivedAt: null } }),
      db.standingOrder.count({ where: { OR: [{ status: "pending" }, { status: "active", endRequestedAt: { not: null } }] } }),
    ]);
    return changes + asks + handoffs.filter(handoffNeedsOwner).length + advice + orders;
  } catch {
    // a database that does not answer must not break every page: no number is shown
    return 0;
  }
}
