/**
 * THE CHANGE SERVICE (spec 10.2) — the only path from a decision to Meta.
 *
 *   propose   → stored as draft, with one item per object and a unique idempotency key
 *   simulate  → caps, learning guard, conflicts, cooldown, money per day (nothing changes)
 *   decide    → by the account's EFFECTIVE autonomy level: auto (safety from level 1) · approval · owner · suggest
 *   approve   → a person with the right role, on the site (Telegram can only pause — spec 9.6)
 *   execute   → dry_run or live (src/meta/write.ts), then read back = verify
 *   rollback  → a new change with the inverse items; the original is marked rolled_back. An inverse that brings spend back (anything
 *               switched on again, a bigger budget) is only proposed: it waits for approval on the site
 * The loop guard freezes an object whose direction flipped twice in 48 h, and sends the change to a person.
 */
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { HttpError, type Caller } from "./auth";
import { can } from "@/core/roles";
import { effectiveLevel, type ActionKind, type AutonomyLevel } from "@/core/autonomy";
import { accountRestricted } from "@/jobs/account-safety";
import { parseAdSetName } from "@/core/naming";
import { assertMove, directionOf, flipFlopped, isSignificant, simulate, spendDeltaDaily, type ChangeItemDraft, type ChangeState } from "@/core/changeset";
import { foreignMoneyBlock, MONEY_OPS, plannedDaily } from "@/core/rulebook";
import { BASE_CURRENCY } from "@/core/currency";
import { applyItem, writeMode } from "@/meta/write";
import { refreshWriteMode } from "./write-mode";
import { metaWriteGate } from "@/core/readiness";
import { resolveRefs } from "@/core/templates";
import { MetaClient } from "@/meta/client";
import { readCampaigns } from "@/meta/read";
import { metaToken } from "@/jobs/meta-sync";
import { stopResult, type StopResult } from "@/core/stop-result";
import { FIRST_TRIAL_NOTE, itemVerdict, lowersSpendOnly, skippedSentence } from "@/core/account-permission";
import { claimCleanMark, loadAccountStates } from "./account-permission";
import { CHOICE_OWN_STAMP, isEditable, mayRunByItself, resolveMode } from "@/core/who-executes";
import { loadChoices } from "./who-executes";

export interface Proposal {
  source: "rule" | "agent" | "user" | "kill_switch" | "telegram";
  sourceRef?: string;
  reasonCode: string;
  sentence: string;
  kind: ActionKind;
  accountMetaId?: string | null;
  items: ChangeItemDraft[];
  cooldownHours?: number;
  /** this change is only ever a trial (nothing is sent to Meta even when the site writes live): a thing whose write is not verified yet */
  forceDryRun?: boolean;
  /** the rule is in «تنفيذي بزر تأكيد»: it never runs by itself, whatever the level says — it waits for one press on the site */
  forceApproval?: boolean;
}

const SAFETY = new Set<ActionKind>(["safety_pause", "safety_reduce"]);
const json = (v: unknown) => v as Prisma.InputJsonValue;

const STATE_AR: Record<string, string> = { executed: "تنفّذ", rolled_back: "انرجع", rejected: "انرفض", failed: "فشل", pending_approval: "بانتظار الموافقة", simulated: "اقتراح", approved: "انوافق", executing: "عم يتنفّذ", draft: "مسودة" };

async function move(id: string, from: ChangeState, to: ChangeState, data: Prisma.ChangeSetUpdateInput = {}) {
  try {
    assertMove(from, to);
  } catch {
    throw new HttpError(409, `هالتغيير ${STATE_AR[from] ?? from} — ما بينفع هالخطوة عليه`);
  }
  // compare-and-set: the row moves only if it is STILL in `from`. Two approvals at the same moment (a double click, two people) cannot both pass: the second finds 0 rows and stops.
  const moved = await db.changeSet.updateMany({ where: { id, state: from }, data: { ...data, state: to } });
  if (moved.count !== 1) throw new HttpError(409, "هالتغيير انتقل لحالة تانية قبل لحظة — حدّث الصفحة");
  return db.changeSet.findUniqueOrThrow({ where: { id } });
}

/** The kinds only the owner decides (and rolls back), and a change the loop guard froze. */
const OWNER_ONLY_KINDS = ["above_cap", "test_campaign", "connect_asset", "customer_audience", "safety_net"];
// a replacement group built by the button (D363) is the owner's to approve, like a launch: it creates a group that spends
const isOwnerOnly = (cs: { kind: string; error: string | null; sourceRef?: string | null }) => OWNER_ONLY_KINDS.includes(cs.kind) || cs.error === "loop_guard" || !!cs.sourceRef?.startsWith("group_build:");

async function tokenExpired(): Promise<boolean> {
  const c = await db.metaConnection.findFirst({ where: { status: { not: "revoked" } }, orderBy: { createdAt: "desc" } });
  return !!c && (c.status === "expired" || (!!c.expiresAt && c.expiresAt < new Date()));
}

/**
 * What an account plans to spend per day: every active ad set budget and campaign budget it has now, plus the raises already waiting or
 * running (so two raises that each fit alone are not both let through). Null when the account is unknown — the cap check then fails closed.
 * `skip`: objects the change itself switches on again with their budget — never counted twice (a trial stop leaves them active in the copy).
 */
export async function plannedDailyOf(accountMetaId: string | null | undefined, excludeId?: string, skip: Set<string> = new Set()): Promise<number | null> {
  if (!accountMetaId) return null;
  const account = await db.adAccount.findUnique({ where: { metaId: accountMetaId }, include: { campaigns: { include: { adsets: true } } } });
  if (!account) return null;
  const base = plannedDaily(account.campaigns.filter((c) => !skip.has(c.metaId)).map((c) => ({ status: c.status, dailyBudget: c.dailyBudget ? Number(c.dailyBudget) : null, adsets: c.adsets.filter((x) => !skip.has(x.metaId)).map((x) => ({ status: x.status, dailyBudget: x.dailyBudget ? Number(x.dailyBudget) : null })) })));
  const waiting = await db.changeSet.findMany({ where: { accountMetaId, state: { in: ["pending_approval", "approved", "executing"] }, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { spendDeltaDaily: true } });
  return Math.round((base + waiting.reduce((n, w) => n + Math.max(0, Number(w.spendDeltaDaily)), 0)) * 100) / 100;
}

async function simulationContext(p: Proposal, excludeId?: string) {
  const account = p.accountMetaId ? await db.adAccount.findUnique({ where: { metaId: p.accountMetaId } }) : null;
  const ids = p.items.map((i) => i.objectId);
  // a rolled-back change still happened: it counts for the learning guard and the loop guard
  const history = await db.changeItem.findMany({ where: { objectId: { in: ids }, changeSet: { state: { in: ["executed", "rolled_back"] } } }, include: { changeSet: true }, orderBy: { createdAt: "desc" } });
  const hoursSinceSignificant: Record<string, number> = {};
  for (const h of history) {
    if (hoursSinceSignificant[h.objectId] !== undefined) continue;
    // only a change Meta counts as significant restarts the learning clock: a +20% step does not (R-18)
    if (h.op === "resume" || (h.op === "set_budget" && isSignificant({ op: "set_budget", objectType: "adset", objectId: h.objectId, before: h.before as ChangeItemDraft["before"], after: h.after as ChangeItemDraft["after"] }))) hoursSinceSignificant[h.objectId] = (Date.now() - (h.changeSet.executedAt ?? h.createdAt).getTime()) / 3_600_000;
  }
  const busy = await db.changeItem.findMany({ where: { objectId: { in: ids }, op: { not: "rename" }, changeSet: { state: { in: ["pending_approval", "approved", "executing"] }, ...(excludeId ? { id: { not: excludeId } } : {}) } }, select: { objectId: true } });
  let hoursSinceRuleActed: number | undefined;
  if (p.source === "rule" && p.sourceRef) {
    const last = await db.ruleRun.findFirst({ where: { rule: p.sourceRef, targetId: { in: ids }, changeSetId: { not: null } }, orderBy: { createdAt: "desc" } });
    if (last) hoursSinceRuleActed = (Date.now() - last.createdAt.getTime()) / 3_600_000;
  }
  const back = new Set(p.items.filter((i) => i.op === "resume" && i.after.dailyBudget).map((i) => i.objectId));
  // undoing a stop that spanned accounts names none: each account's share of the money is checked against that account
  let accounts: { plannedDaily: number | null; dailyCap: number | null; delta: number }[] | undefined;
  if (!p.accountMetaId && isRollback(p.sourceRef)) {
    const share = new Map<string | null, number>();
    for (const i of p.items) {
      const delta = spendDeltaDaily([i]);
      if (delta <= 0) continue;
      const owner = await accountOfObject(i.objectType, i.objectId);
      share.set(owner, (share.get(owner) ?? 0) + delta);
    }
    accounts = [];
    for (const [metaId, delta] of share) {
      const row = metaId ? await db.adAccount.findUnique({ where: { metaId } }) : null;
      accounts.push({ plannedDaily: await plannedDailyOf(metaId, excludeId, back), dailyCap: row?.dailyCap ? Number(row.dailyCap) : null, delta });
    }
  }
  return {
    ctx: {
      accounts,
      plannedDaily: await plannedDailyOf(p.accountMetaId, excludeId, back),
      dailyCap: account?.dailyCap ? Number(account.dailyCap) : null,
      hoursSinceSignificant,
      busyObjects: new Set(busy.map((b) => b.objectId)),
      hoursSinceRuleActed,
      cooldownHours: p.cooldownHours,
      safety: SAFETY.has(p.kind),
    },
    // a restricted account, a payment problem or an expired token: the account runs at level 0 (spec 10.1, T4.5)
    level: effectiveLevel((account?.autonomyLevel ?? 1) as AutonomyLevel, { accountHealthAlert: p.accountMetaId ? await accountRestricted(p.accountMetaId) : false, tokenExpired: await tokenExpired(), sourceDown: false, bigGap: false }).level,
    history,
  };
}

/**
 * v6 · P11: no amount of the site's goes into an account of another currency — the account the change names, and the account of EVERY budget in it (a draft may
 * name none, or mix two). A «رجّع» puts Meta's own earlier figure back, so it passes.
 */
async function refuseForeignMoney(accountMetaId: string | null | undefined, items: ChangeItemDraft[], sourceRef: string | null | undefined): Promise<void> {
  const money = items.filter((i) => MONEY_OPS.has(i.op));
  if (!money.length || sourceRef?.startsWith("rollback:")) return;
  const accounts = new Set<string>(accountMetaId ? [accountMetaId] : []);
  for (const item of money) {
    if (item.op !== "set_budget") continue;
    const owner = await accountOfObject(item.objectType, item.objectId);
    if (owner) accounts.add(owner);
  }
  for (const metaId of accounts) {
    const account = await db.adAccount.findUnique({ where: { metaId } });
    const why = foreignMoneyBlock(account?.currency, money);
    if (why) throw new HttpError(409, why);
  }
}

async function accountOfObject(objectType: string, metaId: string): Promise<string | null> {
  if (objectType === "ad") {
    const ad = await db.ad.findUnique({ where: { metaId }, select: { adSet: { select: { campaign: { select: { account: { select: { metaId: true } } } } } } } });
    return ad?.adSet.campaign.account.metaId ?? null;
  }
  const row =
    objectType === "adset"
      ? (await db.adSet.findUnique({ where: { metaId }, select: { campaign: { select: { account: { select: { metaId: true } } } } } }))?.campaign
      : objectType === "campaign"
        ? await db.campaign.findUnique({ where: { metaId }, select: { account: { select: { metaId: true } } } })
        : null;
  return row?.account?.metaId ?? null;
}

/** Propose, simulate and route a change. Returns the stored change set (executed already when the level allows it). */
export async function propose(p: Proposal, actor: Actor) {
  await refuseForeignMoney(p.accountMetaId, p.items, p.sourceRef);
  const { ctx, level, history } = await simulationContext(p);
  const sim = simulate(p.items, ctx);
  const created = await db.changeSet.create({
    data: {
      state: "draft",
      source: p.source,
      sourceRef: p.sourceRef ?? null,
      reasonCode: p.reasonCode,
      sentence: p.sentence,
      accountMetaId: p.accountMetaId ?? null,
      kind: p.kind,
      spendDeltaDaily: spendDeltaDaily(p.items),
      writeMode: p.forceDryRun ? "dry_run" : writeMode(),
      items: { create: p.items.map((i, seq) => ({ seq, op: i.op, objectType: i.objectType, objectId: i.objectId, before: json(i.before), after: json(i.after), idempotencyKey: `${i.objectId}:${i.op}:${randomUUID()}` })) },
    },
  });
  await audit(actor, "change.propose", { type: "changeset", id: created.id }, { after: { kind: p.kind, items: p.items } });
  await move(created.id, "draft", "simulated", { simulation: json(sim) });

  // loop guard: the new direction on top of the last 48 h
  const now = new Date();
  for (const i of p.items) {
    // a name is no direction of spend: it never counts as a flip, on either side
    if (i.op === "rename") continue;
    const past = history.filter((h) => h.objectId === i.objectId && h.op !== "rename").map((h) => ({ at: h.changeSet.executedAt ?? h.createdAt, direction: directionOf(h.op as ChangeItemDraft["op"], (h.before as { dailyBudget?: number }).dailyBudget, (h.after as { dailyBudget?: number }).dailyBudget) }));
    if (flipFlopped([...past, { at: now, direction: directionOf(i.op, i.before.dailyBudget, i.after.dailyBudget) }], now)) {
      await db.freeze.create({ data: { scope: i.objectType, targetId: i.objectId, kind: "all", reason: "انعكس القرار مرتين خلال 48 ساعة — بانتظار مراجعة المالك" } });
      return move(created.id, "simulated", "pending_approval", { error: "loop_guard" });
    }
  }

  // a person asked for a safety stop (kill switch, «اوقف», a pause by hand): it goes through at once — BEFORE the account's level is looked at.
  // A level-0 account (restricted, a payment problem, an expired token) must still be stoppable: a stop only ever lowers spend.
  if ((p.source === "user" || p.source === "kill_switch" || p.source === "telegram") && SAFETY.has(p.kind)) {
    await move(created.id, "simulated", "approved", { approvedBy: actor.id ?? p.source, approvedAt: new Date() });
    return execute(created.id, actor);
  }
  // step 12 · «مين بينفّذ»: the table's answer for the level, then the owner's own choice for this kind on top of it (a choice never reaches past level 0, never past the locked rows)
  const { mode, widened } = resolveMode(p.kind, level, isEditable(p.kind) ? (await loadChoices())[p.kind] : undefined, p.items.length);
  // a person's «رجّع» is a request, not a suggestion: on a restricted account too it waits where it can be approved (or refused)
  if (mode === "suggest" && !isRollback(p.sourceRef)) return db.changeSet.findUniqueOrThrow({ where: { id: created.id } });
  // an agent only ever suggests: its changes wait for a person, whatever the level or the choice (spec 11.1); what the owner's «لحاله» lifted runs only from a rule or a job of the site
  if (mode === "auto" && sim.ok && !p.forceApproval && mayRunByItself(p.source, widened)) {
    await move(created.id, "simulated", "approved", { approvedBy: widened ? CHOICE_OWN_STAMP : `level-${level}`, approvedAt: new Date() });
    return execute(created.id, actor);
  }
  // anything that spends waits for approve()
  return move(created.id, "simulated", "pending_approval");
}

/** The trial of a stored change, run again on today's numbers; the stored simulation is replaced by it. */
async function resimulate(cs: { id: string; source: string; sourceRef: string | null; reasonCode: string; sentence: string; kind: string; accountMetaId: string | null; items: { seq: number; op: string; objectType: string; objectId: string; before: unknown; after: unknown }[] }) {
  const items: ChangeItemDraft[] = [...cs.items].sort((a, b) => a.seq - b.seq).map((i) => ({ op: i.op as ChangeItemDraft["op"], objectType: i.objectType as ChangeItemDraft["objectType"], objectId: i.objectId, before: i.before as ChangeItemDraft["before"], after: i.after as ChangeItemDraft["after"] }));
  const { ctx } = await simulationContext({ source: cs.source as Proposal["source"], sourceRef: cs.sourceRef ?? undefined, reasonCode: cs.reasonCode, sentence: cs.sentence, kind: cs.kind as ActionKind, accountMetaId: cs.accountMetaId, items }, cs.id);
  const sim = simulate(items, ctx);
  await db.changeSet.updateMany({ where: { id: cs.id }, data: { simulation: json(sim) } });
  return sim;
}

/** Approve on the site. Telegram never reaches here (spec 3.13). */
export async function approve(id: string, caller: Caller) {
  const cs = await db.changeSet.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const ownerOnly = isOwnerOnly(cs);
  if (!can(caller.role, ownerOnly ? "owner_only" : "ads.approve_within_cap")) throw new HttpError(403, ownerOnly ? "هالقرار بدو المالك" : "دورك ما بيسمح بالموافقة");
  // a proposal stored before the account's currency was checked is checked here
  await refuseForeignMoney(cs.accountMetaId, (cs.items ?? []).map((i) => ({ op: i.op as ChangeItemDraft["op"], objectType: i.objectType as ChangeItemDraft["objectType"], objectId: i.objectId, before: i.before as ChangeItemDraft["before"], after: i.after as ChangeItemDraft["after"] })), cs.sourceRef);
  // the trial is read again NOW — what it said when the change was proposed may not be true any more (budgets moved, other raises came in)
  const fresh = await resimulate(cs);
  if (!fresh.ok && !ownerOnly && Number(cs.spendDeltaDaily) > 0) throw new HttpError(409, `التجربة ما نجحت هلق (سقف أو تعلّم أو تعارض): ${fresh.checks.filter((c) => !c.ok).map((c) => c.note).join(" · ")}`);
  await move(id, cs.state as ChangeState, "approved", { approvedBy: caller.id, approvedAt: new Date() });
  await audit({ type: "user", id: caller.id }, "change.approve", { type: "changeset", id });
  return execute(id, { type: "user", id: caller.id });
}

export async function reject(id: string, caller: Caller) {
  const cs = await db.changeSet.findUniqueOrThrow({ where: { id } });
  if (!can(caller.role, "ads.propose")) throw new HttpError(403, "دورك ما بيسمح");
  await move(id, cs.state as ChangeState, "rejected");
  await audit({ type: "user", id: caller.id }, "change.reject", { type: "changeset", id });
  return db.changeSet.findUniqueOrThrow({ where: { id } });
}

/** Campaigns Meta says are running that the site's copy does not list (live only; a failed read is never a reason not to stop what we know). */
async function liveOnly(scope: string, known: Set<string>): Promise<{ metaId: string; status: string; dailyBudget: null; account: { metaId: string } }[]> {
  const client = await metaClientIfLive();
  if (!client) return [];
  try {
    const accounts = scope === "all" ? (await db.adAccount.findMany({ select: { metaId: true } })).map((a) => a.metaId) : [scope];
    const out: { metaId: string; status: string; dailyBudget: null; account: { metaId: string } }[] = [];
    for (const a of accounts) {
      for (const c of await readCampaigns(client, a)) {
        const status = String(c.effective_status);
        if (!/PAUSED|ARCHIVED|DELETED/.test(status) && !known.has(String(c.id))) out.push({ metaId: String(c.id), status, dailyBudget: null, account: { metaId: a } });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function metaClientIfLive() {
  if (writeMode() !== "live") return null;
  const token = await metaToken();
  return token ? new MetaClient({ token }) : null;
}

/** the page, the concept and the audience a (new) ad group name says — the site's copy follows a rename at once, not at the next sync */
function renamedParts(name: string): { audienceCode?: string; pageCode?: string; conceptId?: string } {
  const n = parseAdSetName(name);
  return n ? { audienceCode: n.audience, pageCode: n.pageCode, conceptId: n.conceptId } : {};
}

/** The site's copy of an object, brought to what a verified live write left on Meta (never for a trial). */
async function mirrorWrite(i: ChangeItemDraft): Promise<void> {
  if (i.op === "create" || i.op === "set_account_cap" || i.objectType === "rule" || i.objectType === "account" || i.objectType === "creative") return;
  const data = i.op === "rename" ? { name: i.after.name ?? "" } : i.op === "set_budget" ? { dailyBudget: i.after.dailyBudget } : { status: i.op === "pause" ? "PAUSED" : "ACTIVE" };
  if (i.objectType === "campaign") await db.campaign.updateMany({ where: { metaId: i.objectId }, data });
  else if (i.objectType === "adset") await db.adSet.updateMany({ where: { metaId: i.objectId }, data: { ...data, ...(i.op === "rename" ? renamedParts(i.after.name ?? "") : {}), ...(isSignificant(i) ? { lastSignificantEditAt: new Date() } : {}) } });
  else if (i.objectType === "ad" && i.op !== "set_budget") await db.ad.updateMany({ where: { metaId: i.objectId }, data });
}

// ── step 11: the permission of each ad account, per item ──

type ExecItem = { id: string; seq: number; op: string; objectType: string; objectId: string; before: unknown; after: unknown; apiResponse: unknown };
interface PermissionPlan {
  /** items that go to Meta */
  sendable: ExecItem[];
  /** items refused because their account is «قراءة» (or unknown and not a pure lowering) */
  skippedIds: string[];
  sentences: Map<string, string>;
  /** accounts of the sendable items whose first real change is still to run */
  firstAccounts: string[];
  accountOf: Map<string, string | null>;
}

/** The account of many objects in at most three reads (one per kind), by `type:id`. An object the site does not list is simply absent. */
async function accountsOfObjects(items: { objectType: string; objectId: string }[]): Promise<Map<string, string>> {
  const ids = (type: string) => [...new Set(items.filter((i) => i.objectType === type && !i.objectId.includes("{{ref:")).map((i) => i.objectId))];
  const out = new Map<string, string>();
  const [campaigns, adsets, ads] = await Promise.all([
    ids("campaign").length ? db.campaign.findMany({ where: { metaId: { in: ids("campaign") } }, select: { metaId: true, account: { select: { metaId: true } } } }) : [],
    ids("adset").length ? db.adSet.findMany({ where: { metaId: { in: ids("adset") } }, select: { metaId: true, campaign: { select: { account: { select: { metaId: true } } } } } }) : [],
    ids("ad").length ? db.ad.findMany({ where: { metaId: { in: ids("ad") } }, select: { metaId: true, adSet: { select: { campaign: { select: { account: { select: { metaId: true } } } } } } } }) : [],
  ]);
  for (const c of campaigns) if (c.account?.metaId) out.set(`campaign:${c.metaId}`, c.account.metaId);
  for (const x of adsets) if (x.campaign?.account?.metaId) out.set(`adset:${x.metaId}`, x.campaign.account.metaId);
  for (const a of ads) if (a.adSet?.campaign?.account?.metaId) out.set(`ad:${a.metaId}`, a.adSet.campaign.account.metaId);
  return out;
}

/**
 * The account an item belongs to: an account row is itself; a created object, a rule or a creative goes in the change's account; an ad/ad set/campaign by its parent in the site's copy, else by the account the item itself names
 * (a campaign found only on Meta). An existing object no source knows is UNKNOWN (null) — never assumed to be in the change's account: a «قراءة» account's campaign must not be judged by another account's permission.
 */
function accountOfItem(cs: { accountMetaId: string | null }, i: ExecItem, owners: Map<string, string>): string | null {
  if (i.objectType === "account") return i.objectId;
  if (i.op === "create" || i.objectType === "rule" || i.objectType === "creative") return cs.accountMetaId;
  // an object created earlier in the SAME change (`{{ref:x}}`, e.g. the «resume» items of a launch) is in the change's own account
  if (/^\{\{ref:[A-Za-z0-9_]+\}\}$/.test(i.objectId)) return cs.accountMetaId;
  return owners.get(`${i.objectType}:${i.objectId}`) ?? (i.after as { accountMetaId?: string } | null)?.accountMetaId ?? null;
}

async function permissionPlan(cs: { accountMetaId: string | null; items: ExecItem[] }): Promise<PermissionPlan> {
  const pending = [...cs.items].filter((i) => i.apiResponse === null).sort((a, b) => a.seq - b.seq);
  const owners = await accountsOfObjects(pending);
  const accountOf = new Map<string, string | null>();
  for (const i of pending) accountOf.set(i.id, accountOfItem(cs, i, owners));
  const states = await loadAccountStates([...accountOf.values()].filter((x): x is string => !!x));
  const sendable: ExecItem[] = [];
  const skippedIds: string[] = [];
  const sentences = new Map<string, string>();
  for (const i of pending) {
    const acct = accountOf.get(i.id) ?? null;
    const known = acct !== null && states.has(acct);
    const v = itemVerdict(asDraft(i), acct ? states.get(acct) : null, known);
    if (v.send) sendable.push(i);
    else {
      skippedIds.push(i.id);
      sentences.set(i.id, v.sentence);
    }
  }
  const firstAccounts = [...new Set(sendable.map((i) => accountOf.get(i.id)).filter((a): a is string => !!a && states.get(a)?.cleanAt === null))];
  return { sendable, skippedIds, sentences, firstAccounts, accountOf };
}

const asDraft = (i: ExecItem, objectId = i.objectId): ChangeItemDraft => ({ op: i.op as ChangeItemDraft["op"], objectType: i.objectType as ChangeItemDraft["objectType"], objectId, before: i.before as ChangeItemDraft["before"], after: i.after as ChangeItemDraft["after"] });

/** A refused item keeps its answer: nothing was sent, and why. «وقّف الكل» and the change page read it. */
async function markSkipped(items: { id: string }[], sentences: Map<string, string>): Promise<void> {
  const bySentence = new Map<string, string[]>();
  for (const i of items) {
    const error = sentences.get(i.id) ?? "ما انكتب شي";
    bySentence.set(error, [...(bySentence.get(error) ?? []), i.id]);
  }
  for (const [error, ids] of bySentence) await db.changeItem.updateMany({ where: { id: { in: ids } }, data: { apiResponse: json({ skipped: "permission", sent: false }), verifyResult: json({ verified: false, skipped: true, error }) } });
}

/**
 * The trial of the first real change on an account (step 11). The site records what each item WOULD send — it asks Meta nothing — and stores that beside the simulation BEFORE anything is sent.
 * It is never an approval. A trial that fails stops the change with a red alarm, EXCEPT a change that only lowers spend (decided from its items): that one is sent, and the alarm says so.
 */
async function firstDryRun(cs: { id: string; sentence: string; simulation: unknown; items: ExecItem[] }, plan: PermissionPlan, stop: (message: string) => void): Promise<boolean> {
  const first = new Set(plan.firstAccounts);
  const mine = plan.sendable.filter((i) => first.has(plan.accountOf.get(i.id) ?? ""));
  const ids: Record<string, string> = {};
  const rows: { objectId: string; op: string; ok: boolean; error?: string }[] = [];
  for (const i of mine) {
    const objectId = resolveRefs(i.objectId, ids);
    try {
      const draft = { ...asDraft(i, objectId), after: resolveRefs(i.after as ChangeItemDraft["after"], ids) };
      if (draft.op !== "create" && objectId.includes("{{ref:")) throw new Error(`ما انعرف رقم ${objectId} — العنصر اللي قبله ما انعمل`);
      const r = await applyItem(draft, "dry_run", null);
      if (r.createdId && draft.after.ref) ids[draft.after.ref] = r.createdId;
      rows.push({ objectId, op: i.op, ok: r.verified, ...(r.verified ? {} : { error: "التجربة ما طابقت" }) });
    } catch (e) {
      rows.push({ objectId, op: i.op, ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 200) });
    }
  }
  const clean = rows.every((r) => r.ok);
  // the whole change decides, not just the accounts on their first change: a pause beside a raise is not a lowering
  const spendOnlyDown = lowersSpendOnly(plan.sendable.map((i) => asDraft(i)));
  const prior = cs.simulation && typeof cs.simulation === "object" ? (cs.simulation as Record<string, unknown>) : {};
  // stored BEFORE any real send: if this write fails, nothing goes to Meta
  await db.changeSet.update({ where: { id: cs.id }, data: { simulation: json({ ...prior, firstDryRun: { at: new Date().toISOString(), note: FIRST_TRIAL_NOTE, clean, sentAnyway: !clean && spendOnlyDown, accounts: plan.firstAccounts, items: rows } }) } });
  if (clean) return true;
  const why = rows.find((r) => !r.ok)?.error ?? "التجربة فشلت";
  await db.alert.create({ data: { kind: "first_dry_run_failed", tone: "danger", text: spendOnlyDown ? `التجربة الأولى فشلت (${why}) بس التغيير بينزّل الصرف بس، فانبعت: ${cs.sentence}` : `التجربة الأولى فشلت — ما انبعت شي لميتا: ${cs.sentence} (${why})`, href: "/ads" } }).catch(() => undefined);
  if (!spendOnlyDown) stop(`التجربة الأولى على الحساب فشلت — ما انبعت شي لميتا: ${why}`);
  return false;
}

export async function execute(id: string, actor: Actor) {
  await move(id, "approved", "executing");
  const cs = await db.changeSet.findUniqueOrThrow({ where: { id }, include: { items: true } });
  // the owner's switch is read fresh from the database right before anything could be written (a flip back to «تجريبي» takes effect at once, in every process)
  const saved = await refreshWriteMode();
  const client = await metaClientIfLive();
  let allVerified = true;
  let mismatch = "";
  let stopped = "";
  let sentCount = 0;
  let firstClean = false;
  let statesAt = 0;
  let states = new Map<string, import("@/core/account-permission").AccountState>();
  // R-05: a stop or a cut keeps going when one item fails and answers per item; a launch (a chain of creates) still stops at the first problem
  const keepGoing = SAFETY.has(cs.kind as ActionKind);
  // a live write was asked for but is not allowed (no Meta key, or the owner has switched back to «تجريبي» since): the change FAILS with the sentence — it is not run as a quiet dry-run
  const gate = metaWriteGate(saved, !!(await metaToken()));
  // a launch creates objects in order: the ids Meta gives are kept by ref and filled into the items after them
  const ids: Record<string, string> = {};
  for (const item of cs.items) {
    const ref = (item.after as { ref?: string }).ref;
    if (item.op === "create" && ref && item.apiResponse !== null) ids[ref] = item.objectId;
  }
  const skipped = new Set<string>();
  const permits = new Map<string, string | null>();
  const needsFirst = new Set<string>();
  try {
    // a trial sends nothing, so a missing Meta key does not stop it
    if (gate.error && cs.writeMode === "live") throw new Error(gate.error);
    if (cs.writeMode === "live" && gate.mode !== "live") throw new Error("الكتابة الحقيقية على ميتا انقفلت (رجّعتها «تجريبي») — ما انكتب شي. افتحها من الربط ← ميتا وأعد الموافقة");
    // step 11: a real write needs the account's own permission too, checked here per item (never only on the screen), and the first real change on an account is tried first
    if (cs.writeMode === "live") {
      const plan = await permissionPlan(cs);
      for (const id of plan.skippedIds) skipped.add(id);
      for (const a of plan.firstAccounts) needsFirst.add(a);
      for (const [k, v] of plan.accountOf) permits.set(k, v);
      if (plan.skippedIds.length) await markSkipped(cs.items.filter((i) => plan.skippedIds.includes(i.id)), plan.sentences);
      if (plan.sendable.length === 0 && plan.skippedIds.length) throw new Error(`ما انكتب شي: ${skippedSentence(plan.skippedIds.length)}`);
      if (needsFirst.size) firstClean = await firstDryRun(cs, plan, (msg) => (stopped = msg));
      if (stopped) throw new Error(stopped);
    }
    for (const item of [...cs.items].sort((a, b) => a.seq - b.seq)) {
      if (item.apiResponse !== null || skipped.has(item.id)) continue; // already sent once: never twice; a «قراءة» account's item is never sent
      // a change that takes a while (a launch is a chain, a full stop is hundreds of pauses): the owner may have set the account back to «قراءة» since it started. Anything that is not a pure lowering looks again right
      // before it is sent; a lowering looks again at most every two seconds (one read for every account of the change)
      if (cs.writeMode === "live") {
        const lowering = lowersSpendOnly([asDraft(item)]);
        if (!lowering || Date.now() - statesAt > 2000) {
          states = await loadAccountStates([...new Set([...permits.values()].filter((x): x is string => !!x))]);
          statesAt = Date.now();
        }
        const acct = permits.get(item.id) ?? null;
        const again = acct ? states.get(acct) : undefined;
        const v = itemVerdict(asDraft(item), again, !!again);
        if (!v.send) {
          skipped.add(item.id);
          await markSkipped([item], new Map([[item.id, v.sentence]]));
          continue;
        }
      }
      const objectId = resolveRefs(item.objectId, ids);
      try {
        const draft: ChangeItemDraft = { op: item.op as ChangeItemDraft["op"], objectType: item.objectType as ChangeItemDraft["objectType"], objectId, before: item.before as ChangeItemDraft["before"], after: resolveRefs(item.after as ChangeItemDraft["after"], ids) };
        if (draft.op !== "create" && objectId.includes("{{ref:")) throw new Error(`ما انعرف رقم ${objectId} — العنصر اللي قبله ما انعمل`);
        const r = await applyItem(draft, cs.writeMode === "live" ? "live" : "dry_run", client);
        sentCount++;
        if (r.createdId && draft.after.ref) ids[draft.after.ref] = r.createdId;
        allVerified &&= r.verified;
        // what Meta just confirmed by reading it back is written into the site's copy at once: the next decision (and the cap) must not wait for the next sync
        if (r.verified && cs.writeMode === "live") await mirrorWrite(draft).catch(() => undefined);
        const why = r.verified ? null : (r.mismatches ?? []).map((m) => `${m.object}: ${m.sentence}`).join(" · ") || "القراءة بعد الكتابة ما طابقت";
        await db.changeItem.update({ where: { id: item.id }, data: { objectId: r.createdId ?? objectId, apiResponse: json(r.response), verifyResult: json({ verified: r.verified, readBack: r.readBack, mismatches: r.mismatches ?? [], ...(why ? { error: why.slice(0, 300) } : {}) }) } });
        if (!r.verified) {
          mismatch ||= why ?? "";
          // a created object that does not match its template: stop here — nothing after it is created or switched on
          if (!keepGoing) break;
        }
      } catch (e) {
        if (!keepGoing) throw e;
        // a stop or a cut goes on past a campaign that fails (deleted on Meta, a refused call): the others still get paused, and this one's answer is kept
        const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        allVerified = false;
        mismatch ||= error;
        await db.changeItem.update({ where: { id: item.id }, data: { verifyResult: json({ verified: false, error }) } });
      }
    }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await move(id, "executing", "failed", { error: error.slice(0, 1000) });
    await audit(actor, "change.failed", { type: "changeset", id }, { after: { error } });
    return db.changeSet.findUniqueOrThrow({ where: { id } });
  }
  // everything was refused on the way (an account turned «قراءة» while the change ran): nothing was written, and the change does not pretend it was
  if (cs.writeMode === "live" && skipped.size > 0 && sentCount === 0 && allVerified) {
    allVerified = false;
    mismatch = `ما انكتب شي: ${skippedSentence(skipped.size)}`;
  }
  // the first real change on an account went clean: its trial was clean (or this change only lowers spend), the change was sent and every item came back verified
  // …only when its trial came back clean (a lowering that was sent after a failed trial leaves the mark empty: the next change starts with a trial again)
  if (allVerified && firstClean && cs.writeMode === "live") for (const a of needsFirst) await claimCleanMark(a).catch(() => false);
  await move(id, "executing", allVerified ? "executed" : "failed", { executedAt: new Date(), verifiedAt: allVerified ? new Date() : null, error: allVerified ? null : `verify_mismatch: ${mismatch}`.slice(0, 1000) });
  await audit(actor, "change.execute", { type: "changeset", id }, { after: { writeMode: cs.writeMode, verified: allVerified, ...(skipped.size ? { skippedReadAccount: skipped.size } : {}) } });
  // the approved inverse of a rollback that raised spend: the original is rolled back once its inverse really ran
  if (allVerified && cs.sourceRef?.startsWith("rollback:")) await db.changeSet.updateMany({ where: { id: cs.sourceRef.slice("rollback:".length), state: "executed" }, data: { state: "rolled_back", rolledBackAt: new Date(), rolledBackBy: cs.approvedBy } });
  if (cs.kind === "test_campaign" && allVerified) {
    // the launch is on: its test starts counting days now
    const days = await db.experiment.findFirst({ where: { changeSetId: id }, select: { stopRules: true } });
    const maxDays = (days?.stopRules as { maxDays?: number } | null)?.maxDays ?? 7;
    await db.experiment.updateMany({ where: { changeSetId: id, status: "planned" }, data: { status: "running", campaignMetaId: ids.campaign ?? null, startedAt: new Date(), endsAt: new Date(Date.now() + maxDays * 86_400_000) } });
  }
  return db.changeSet.findUniqueOrThrow({ where: { id } });
}

const isRollback = (sourceRef: string | null | undefined) => !!sourceRef?.startsWith("rollback:");

/**
 * What switching an object on again brings back per day, from the site's copy, when the stored stop carried no figure (budgets on the ad
 * sets, a stop by hand or from Telegram). Dollar accounts only; an ad has no budget of its own. A part paused on its own stays paused.
 */
async function withBudgetBack(i: ChangeItemDraft): Promise<ChangeItemDraft> {
  if (i.op !== "resume" || i.after.dailyBudget) return i;
  let currency: string | null | undefined;
  let total = 0;
  if (i.objectType === "campaign") {
    const c = await db.campaign.findUnique({ where: { metaId: i.objectId }, select: { dailyBudget: true, account: { select: { currency: true } }, adsets: { select: { status: true, dailyBudget: true } } } });
    if (!c) return i;
    currency = c.account.currency;
    total = plannedDaily([{ status: "ACTIVE", dailyBudget: c.dailyBudget ? Number(c.dailyBudget) : null, adsets: c.adsets.map((x) => ({ status: x.status === "CAMPAIGN_PAUSED" ? "ACTIVE" : x.status, dailyBudget: x.dailyBudget ? Number(x.dailyBudget) : null })) }]);
  } else if (i.objectType === "adset") {
    const x = await db.adSet.findUnique({ where: { metaId: i.objectId }, select: { dailyBudget: true, campaign: { select: { account: { select: { currency: true } } } } } });
    if (!x) return i;
    currency = x.campaign.account.currency;
    total = x.dailyBudget ? Number(x.dailyBudget) : 0;
  }
  if (!total || (currency && currency !== BASE_CURRENCY)) return i;
  return { ...i, after: { ...i.after, dailyBudget: total } };
}

/** «رجّع»: a new change with the inverse items, executed for the person who asked; the original becomes rolled_back. */
export async function rollback(id: string, caller: Caller) {
  if (!can(caller.role, "ads.pause")) throw new HttpError(403, "دورك ما بيسمح بالرجوع");
  const cs = await db.changeSet.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (cs.state !== "executed") throw new HttpError(409, "بس التغيير المنفّذ بينرجع");
  // the same rule as approve(): what only the owner may decide, only the owner may undo (the account cap, a launch…)
  if (isOwnerOnly(cs) && !can(caller.role, "owner_only")) throw new HttpError(403, "هالقرار بدو المالك");
  const open = await db.changeSet.findFirst({ where: { sourceRef: `rollback:${id}`, state: { in: ["pending_approval", "approved", "executing"] } } });
  if (open) throw new HttpError(409, "في طلب رجوع لهالتغيير بانتظار الموافقة");
  // a launch is undone by pausing what it made (never deleting): the switches first, then the created objects
  const undone: ChangeItemDraft[] = [...cs.items].sort((a, b) => b.seq - a.seq).flatMap((i): ChangeItemDraft[] => {
    // an item that was never sent (its account is «قراءة») has nothing to undo
    if ((i.verifyResult as { skipped?: boolean } | null)?.skipped === true) return [];
    const before = i.before as ChangeItemDraft["before"];
    const after = i.after as ChangeItemDraft["after"];
    const objectType = i.objectType as ChangeItemDraft["objectType"];
    if (i.op === "create") return objectType === "creative" ? [] : [{ op: "pause", objectType, objectId: i.objectId, before: { status: "ACTIVE", dailyBudget: after.dailyBudget }, after: { status: "PAUSED" } }];
    // the account cap goes back to what it was (never with a second reset of what was spent)
    if (i.op === "set_account_cap") return [{ op: "set_account_cap", objectType, objectId: i.objectId, before: { spendCap: after.spendCap }, after: { spendCap: before.spendCap ?? 0, reset: false } }];
    // a rename goes back to the name it had (the item kept it in `before.name`)
    if (i.op === "rename") return before.name ? [{ op: "rename", objectType, objectId: i.objectId, before: { name: after.name }, after: { name: before.name } }] : [];
    return [{ op: i.op === "pause" ? "resume" : i.op === "resume" ? "pause" : "set_budget", objectType, objectId: i.objectId, before: after, after: before }];
  }).filter((x, n, all) => all.findIndex((y) => y.objectId === x.objectId) === n);
  const inverse = await Promise.all(undone.map(withBudgetBack));
  // an inverse that RAISES spend (un-pausing, restoring a bigger budget) is a new decision, not an undo: it goes through the caps and the learning guard and waits for approval like any other.
  // Switching anything on again raises spend whether or not a figure is known; only Meta's own protective rule is not spend
  if (spendDeltaDaily(inverse) > 0 || inverse.some((i) => i.op === "resume" && i.objectType !== "rule")) {
    const kind: ActionKind = inverse.every((i) => i.op === "resume") ? "resume" : "raise_step";
    const proposed = await propose({ source: "user", sourceRef: `rollback:${id}`, reasonCode: "S11", sentence: `رجوع عن: ${cs.sentence}`, kind, accountMetaId: cs.accountMetaId, items: inverse }, { type: "user", id: caller.id });
    await audit({ type: "user", id: caller.id }, "change.rollback", { type: "changeset", id }, { after: { proposed: proposed.id, state: proposed.state } });
    return proposed;
  }
  const back = await db.changeSet.create({
    data: {
      state: "approved",
      source: "user",
      sourceRef: caller.id,
      reasonCode: "S11",
      sentence: `رجوع عن: ${cs.sentence}`,
      accountMetaId: cs.accountMetaId,
      kind: cs.kind,
      spendDeltaDaily: spendDeltaDaily(inverse),
      writeMode: cs.writeMode === "dry_run" ? "dry_run" : writeMode(),
      approvedBy: caller.id,
      approvedAt: new Date(),
      items: { create: inverse.map((i, seq) => ({ seq, op: i.op, objectType: i.objectType, objectId: i.objectId, before: json(i.before), after: json(i.after), idempotencyKey: `${i.objectId}:${i.op}:${randomUUID()}` })) },
    },
  });
  const done = await execute(back.id, { type: "user", id: caller.id });
  const backItems = done.state === "executed" ? (await db.changeSet.findUniqueOrThrow({ where: { id: back.id }, include: { items: true } })).items : [];
  // part of the undo never went out (an account turned «قراءة» since): the original is not closed, and it says how many are left
  const notUndone = backItems.filter((i) => (i.verifyResult as { skipped?: boolean } | null)?.skipped === true).length;
  if (done.state === "executed" && notUndone > 0) await db.changeSet.update({ where: { id: back.id }, data: { error: skippedSentence(notUndone) } });
  if (done.state === "executed" && notUndone === 0) {
    await move(id, "executed", "rolled_back", { rolledBackAt: new Date(), rolledBackBy: caller.id });
    // undoing a launch ends its test: what was made is paused, nothing is judged on it any more
    if (cs.kind === "test_campaign") await db.experiment.updateMany({ where: { changeSetId: id, status: { in: ["planned", "running"] } }, data: { status: "stopped", verdict: "انوقف بـ «رجّع» — الحملة موقّفة" } });
  }
  await audit({ type: "user", id: caller.id }, "change.rollback", { type: "changeset", id }, { after: { by: back.id } });
  return done;
}

/**
 * The full stop (spec 10.3): every active campaign of one account, or of all, paused at once, logged.
 * It answers with what REALLY happened per campaign (R-04): the screen says one of four sentences from this, never a made-up «انوقف».
 */
export async function killSwitch(scope: string, caller: Caller): Promise<StopResult> {
  if (!can(caller.role, "ads.pause")) throw new HttpError(403, "دورك ما بيسمح بالإيقاف الكامل");
  const mirror = await db.campaign.findMany({ where: { status: { notIn: ["PAUSED", "ARCHIVED", "DELETED"] }, ...(scope === "all" ? {} : { account: { metaId: scope } }) }, include: { account: true } });
  // the stop must not trust the site's copy alone: live, it also asks Meta what is running
  const campaigns = [...mirror, ...(await liveOnly(scope, new Set(mirror.map((c) => c.metaId))))];
  if (!campaigns.length) {
    await db.killSwitchEvent.create({ data: { scope, byUser: caller.id, objects: 0 } });
    return stopResult({ objects: 0, changeSetId: null, csState: "none", writeMode: "dry_run", csError: null, items: [] });
  }
  const cs = await propose(
    {
      source: "kill_switch",
      sourceRef: caller.id,
      reasonCode: "S11",
      sentence: `إيقاف كامل (${scope === "all" ? "كل الحسابات" : scope}): ${campaigns.length} حملة.`,
      kind: "safety_pause",
      accountMetaId: scope === "all" ? null : scope,
      items: campaigns.map((c) => ({ op: "pause", objectType: "campaign", objectId: c.metaId, before: { status: c.status, dailyBudget: c.dailyBudget ? Number(c.dailyBudget) : undefined }, after: { status: "PAUSED", accountMetaId: c.account.metaId } })),
    },
    { type: "user", id: caller.id },
  );
  await db.killSwitchEvent.create({ data: { scope, byUser: caller.id, changeSetId: cs.id, objects: campaigns.length } });
  const full = await db.changeSet.findUniqueOrThrow({ where: { id: cs.id }, include: { items: true } });
  return stopResult({ objects: campaigns.length, changeSetId: cs.id, csState: full.state, writeMode: full.writeMode, csError: full.error, items: full.items });
}
