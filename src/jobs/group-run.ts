/**
 * B7c · THE GROUP RULES' PROPOSALS: what `planGroups` says about each live ad group becomes a change set through the change service, the way the night round and the scale ladder do it. On the owner's press («اقترح التغييرات»), or in the night round when the owner has switched `group.round` on (off by default; B7e):
 *   - raise  → a `raise_step` change (the budget up by the owner's percent). It goes by the owner's autonomy level for raises: a suggestion or an approval at the lower levels, never past his cap and guards.
 *   - revert → the budget back to what it was before the raise, as a safety cut (`group_revert`; the night round's `adset_revert` rule in everything else).
 *   - stop   → a request to the owner (or an alarm on a manual account) through the pause gate, exactly like a whole ad group stopped at night: the site never stops a whole ad group by itself. «And a new group in its place» is said in the sentence:
 *              the new group is NOT created here (Meta's copy endpoint has to be checked against the version's documentation first: CLAUDE.md «ولا تخمين»).
 * One proposal per ad group per day. A group the plan could not judge (wait · hold · held) gets nothing.
 */
import { db } from "@/server/db";
import { propose } from "@/server/changes";
import { actOnDecisions } from "./night-round";
import { planGroups, type GroupRow } from "@/server/group-plan";
import { adSetScope } from "@/core/pause-gate";
import type { NightDecision } from "@/core/rulebook";
import { refuseIfPrivate } from "@/core/refuse-private";
import { buildReplacement, copyGap, copyOf } from "@/core/group-replace";
import { getSetting } from "@/server/settings";
import { effectiveOfKey, ruleDef } from "@/core/rule-mode";
import { loadRuleModes, logShown, tellShown } from "@/server/rule-modes";

/** An ad group's name is free text from Meta: a name that carries a phone, an e-mail or a key is never written into a sentence — its id stands in. */
const nameOf = (r: GroupRow): string => (refuseIfPrivate(r.name) ? r.adSetId : r.name);

const HOUR = 3_600_000;
/** What one press may carry: the change service does many reads and writes per proposal (and Meta writes when a level allows them), so a press that would not finish inside the route's minute stops starting new ones and says how many are left. */
const MAX_PER_PRESS = 40;
/** the cuts and the stops write to Meta one by one (and the first ones ask the model to explain): fewer of them per press */
const MAX_ACT = 15;
/** replacement groups per press */
const MAX_REPLACE = 10;
/** a replacement is asked once per group for this long (two weeks): the stop that goes with it can wait for the owner, and a pile of copies of one group helps nobody */
const REPLACE_WINDOW_H = 14 * 24, TRIAL_WINDOW_H = 48;
const DEADLINE_MS = 45_000;

export interface GroupRunResult {
  gate: string | null;
  judged: number;
  raised: number;
  waiting: number;
  reverted: number;
  stopRequests: number;
  skipped: number;
  /** decisions the press did not reach (press again) */
  left: number;
  /** replacement groups proposed (every one is created PAUSED; a trial one never reaches Meta) and how many of them are trials */
  replaced: number;
  replacedTrial: number;
  /** why no replacement was planned (the template is not ready), null when it was or none was needed */
  replaceNote: string | null;
  /** cases a rule in «عارض» saw and did nothing about */
  shown: number;
}

const decisionOf = (r: GroupRow): NightDecision | null => {
  const d = r.decision;
  if (d.action === "revert") {
    return { rule: "group_revert", level: "adset", targetId: r.adSetId, accountMetaId: r.accountMetaId, action: "reduce", newBudget: d.to, reasonCode: "S02", name: nameOf(r), sentence: `اقتراح ترجيع ميزانية المجموعة ${nameOf(r)} من ${d.from} لـ${d.to}: ${d.why}.` };
  }
  if (d.action === "stop_replace") {
    return {
      rule: "group_stop",
      level: "adset",
      targetId: r.adSetId,
      accountMetaId: r.accountMetaId,
      action: "pause",
      reasonCode: "S02",
      scope: adSetScope(r.liveSetsInCampaign),
      name: nameOf(r),
      sentence: `اقتراح توقيف المجموعة ${nameOf(r)}: ${d.why}. المجموعة الجديدة (نفس المنتج والصفحة وميزانية ${d.replacement.budget}، موقوفة): من اقتراح «مجموعة بديلة» لما ينفعّل قالب النسخ، وإلا بتنعمل يدوي.`,
    };
  }
  return null;
};

export async function runGroups(now = new Date(), clock: () => number = Date.now): Promise<GroupRunResult> {
  const started = clock();
  const plan = await planGroups(now);
  const out: GroupRunResult = { gate: plan.gate, judged: plan.rows.length, raised: 0, waiting: 0, reverted: 0, stopRequests: 0, skipped: 0, left: 0, replaced: 0, replacedTrial: 0, replaceNote: null, shown: 0 };
  if (plan.gate) return out;
  // the owner's mode for each rule (src/core/rule-mode.ts): عارض tells and does nothing · بزر تأكيد waits for his press · تنفيذي = as before; spending and creating never run by themselves
  const modes = await loadRuleModes();
  const raiseMode = effectiveOfKey("group_raise", modes);
  const replaceMode = effectiveOfKey("group_replace", modes);
  // a group whose stop is only SHOWN was never stopped: no replacement is planned for it
  const stopOnlyShown = effectiveOfKey("group_stop", modes).mode === "show";
  let shownRaise = 0;
  let shownReplace = 0;
  // the day's mark of a raise lasts as long as the change service's own cooldown on it (48 hours), so a raise left unanswered is not asked again to fail its check
  const since = new Date(now.getTime() - 48 * HOUR);

  // the cuts and the stops go the night round's way (the pause gate, the cooldown, the run log)
  const all = plan.rows.map(decisionOf).filter((d): d is NightDecision => d !== null);
  // a stop the night round already asked about (or the group rules asked about) in the last day is not asked again under another name
  const stopRules = ["adset_above_breakeven", "adset_revert_pause", "group_stop"];
  const asked = new Set((await db.ruleRun.findMany({ where: { rule: { in: stopRules }, action: { not: "shown" }, targetId: { in: all.filter((d) => d.action === "pause").map((d) => d.targetId) }, createdAt: { gte: since } }, select: { targetId: true } })).map((x) => x.targetId));
  // the same for a budget put back: the night round's `adset_revert` and the group rules' `group_revert` are one question about one group (a change that is still pending or only a trial leaves no executed revert for the plan to see)
  const revertRules = ["adset_revert", "group_revert"];
  const reverted = new Set((await db.ruleRun.findMany({ where: { rule: { in: revertRules }, action: { not: "shown" }, targetId: { in: all.filter((d) => d.action === "reduce").map((d) => d.targetId) }, createdAt: { gte: since } }, select: { targetId: true } })).map((x) => x.targetId));
  const fresh = all.filter((d) => !(d.action === "pause" && asked.has(d.targetId)) && !(d.action === "reduce" && reverted.has(d.targetId)));
  out.skipped += all.length - fresh.length;
  const decisions = fresh.slice(0, MAX_ACT);
  out.left += fresh.length - decisions.length;
  if (decisions.length) {
    const acted = await actOnDecisions(decisions, now);
    out.reverted += acted.changes;
    out.stopRequests += acted.requests + acted.alarms;
    out.skipped += acted.skipped;
    out.shown += acted.shown;
  }

  // the replacement of a stopped group: a PAUSED copy, planned only when the owner has typed and switched on the template; a template he has not verified is a trial (never sent)
  const stops = stopOnlyShown ? [] : plan.rows.filter((r) => r.decision.action === "stop_replace");
  if (stops.length) {
    const tpl = copyOf(await getSetting("group.copy"));
    const gap = copyGap(tpl);
    if (gap) out.replaceNote = gap;
    else {
      // a real replacement blocks for 14 days; a trial blocks only another trial (48 h), so verifying the template later is never held back by a trial
      const ago = (h: number) => new Date(now.getTime() - h * HOUR);
      const windows = [{ action: "replace", createdAt: { gte: ago(REPLACE_WINDOW_H) } }, ...(tpl.verified ? [] : [{ action: "replace_trial", createdAt: { gte: ago(TRIAL_WINDOW_H) } }])];
      const doneCopy = new Set((await db.ruleRun.findMany({ where: { rule: "group_replace", action: { not: "shown" }, OR: windows, targetId: { in: stops.map((r) => r.adSetId) } }, select: { targetId: true } })).map((x) => x.targetId));
      let made = 0;
      // a freeze on creating (the owner's) holds the replacement like any other creation
      const accounts = [...new Set(stops.map((r) => r.accountMetaId))];
      const frozenAccounts = new Set((await Promise.all(accounts.map(async (a) => ((await db.freeze.findFirst({ where: { targetId: a, kind: { in: ["create", "all"] }, liftedAt: null, OR: [{ until: null }, { until: { gt: now } }] }, select: { id: true } })) ? a : null)))).filter((x): x is string => !!x));
      if (frozenAccounts.size) out.replaceNote = "الإنشاء مجمّد على حساب: ما بنقترح بديلة إلو";
      for (const r of stops) {
        if (frozenAccounts.has(r.accountMetaId)) {
          out.skipped++;
          continue;
        }
        if (doneCopy.has(r.adSetId)) {
          out.skipped++;
          continue;
        }
        if (made >= MAX_REPLACE || clock() - started > DEADLINE_MS) {
          out.left++;
          continue;
        }
        if (replaceMode.mode === "show") {
          out.shown++;
          shownReplace++;
          await logShown({ rule: "group_replace", level: "adset", targetId: r.adSetId, sentence: r.decision.why }, now).catch(() => undefined);
          continue;
        }
        const rep = buildReplacement({ sourceId: r.adSetId, sourceName: nameOf(r) }, tpl);
        if (!rep.ok) {
          out.replaceNote = rep.why;
          continue;
        }
        try {
          const cs = await propose(
            {
              source: "rule",
              sourceRef: "group_replace",
              reasonCode: "S12",
              sentence: `اقتراح مجموعة بديلة للمجموعة ${nameOf(r)}: نسخة موقوفة بنفس المنتج والصفحة والميزانية${rep.trial ? " (تجربة بلا إرسال لميتا: نقطة النسخ لسا ما انتأكدت)" : ""}.`,
              kind: "new_ad",
              accountMetaId: r.accountMetaId,
              items: [rep.item],
              cooldownHours: 48,
              forceDryRun: rep.trial,
              ...(replaceMode.mode === "confirm" ? { forceApproval: true } : {}),
            },
            { type: "rule", id: "group_replace" },
          );
          await db.ruleRun.create({ data: { rule: "group_replace", level: "adset", targetId: r.adSetId, action: rep.trial ? "replace_trial" : "replace", alertOnly: false, sentence: r.decision.why, changeSetId: cs.id } }).catch((e) => console.error("run log failed:", e instanceof Error ? e.message : e));
          made++;
          out.replaced++;
          if (rep.trial) out.replacedTrial++;
        } catch (e) {
          console.error("group replace failed:", r.adSetId, e instanceof Error ? e.message : e);
          out.skipped++;
        }
      }
    }
  }

  // a raise: one proposal per ad group per day (a raise waiting for the owner is not proposed again inside the cooldown)
  const raises = plan.rows.filter((r) => r.decision.action === "raise");
  const done = new Set((await db.ruleRun.findMany({ where: { rule: "group_raise", action: { not: "shown" }, targetId: { in: raises.map((r) => r.adSetId) }, createdAt: { gte: since } }, select: { targetId: true } })).map((x) => x.targetId));
  let proposed = 0;
  for (const r of raises) {
    if (r.decision.action !== "raise") continue;
    if (done.has(r.adSetId)) {
      out.skipped++;
      continue;
    }
    if (proposed >= MAX_PER_PRESS || clock() - started > DEADLINE_MS) {
      out.left++;
      continue;
    }
    if (raiseMode.mode === "show") {
      out.shown++;
      shownRaise++;
      await logShown({ rule: "group_raise", level: "adset", targetId: r.adSetId, sentence: r.decision.why }, now).catch(() => undefined);
      continue;
    }
    proposed++;
    try {
      const cs = await propose(
        {
          source: "rule",
          sourceRef: "group_raise",
          reasonCode: "S12",
          sentence: `اقتراح زيادة ميزانية المجموعة ${nameOf(r)} من ${r.decision.from} لـ${r.decision.to}: ${r.decision.why}.`,
          kind: "raise_step",
          accountMetaId: r.accountMetaId,
          items: [{ op: "set_budget", objectType: "adset", objectId: r.adSetId, before: { dailyBudget: r.decision.from }, after: { dailyBudget: r.decision.to } }],
          cooldownHours: 48,
          ...(raiseMode.mode === "confirm" ? { forceApproval: true } : {}),
        },
        { type: "rule", id: "group_raise" },
      );
      // the day's mark is its own write: if it fails the proposal still counts (it exists), and the change service's cooldown keeps it from being proposed twice
      await db.ruleRun.create({ data: { rule: "group_raise", level: "adset", targetId: r.adSetId, action: "raise", alertOnly: false, sentence: r.decision.why, changeSetId: cs.id } }).catch((e) => console.error("run log failed:", e instanceof Error ? e.message : e));
      if (cs.state === "executed") out.raised++;
      else out.waiting++;
    } catch (e) {
      // one proposal that cannot be made (a refused text, a failed write) never stops the others
      console.error("group raise failed:", r.adSetId, e instanceof Error ? e.message : e);
      out.skipped++;
    }
  }
  // «عارض»: one notice per rule for the run (never one per group)
  if (shownRaise) await tellShown("group_raise", ruleDef("group_raise")!.title, shownRaise, now).catch(() => undefined);
  if (shownReplace) await tellShown("group_replace", ruleDef("group_replace")!.title, shownReplace, now).catch(() => undefined);
  return out;
}
