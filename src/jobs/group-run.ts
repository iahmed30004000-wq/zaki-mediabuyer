/**
 * B7c · THE GROUP RULES' PROPOSALS: what `planGroups` says about each live ad group becomes a change set through the change service, the way the night round and the scale ladder do it. On the owner's press only (a button, never by the clock):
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

const HOUR = 3_600_000;

export interface GroupRunResult {
  gate: string | null;
  judged: number;
  raised: number;
  waiting: number;
  reverted: number;
  stopRequests: number;
  skipped: number;
}

const decisionOf = (r: GroupRow): NightDecision | null => {
  const d = r.decision;
  if (d.action === "revert") {
    return { rule: "group_revert", level: "adset", targetId: r.adSetId, accountMetaId: r.accountMetaId, action: "reduce", newBudget: d.to, reasonCode: "S02", name: r.name, sentence: `اقتراح ترجيع ميزانية المجموعة ${r.name} من ${d.from} لـ${d.to}: ${d.why}.` };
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
      name: r.name,
      sentence: `اقتراح توقيف المجموعة ${r.name}: ${d.why}. المجموعة الجديدة (نفس المنتج والصفحة وميزانية ${d.replacement.budget}، موقوفة) بتنعمل يدوي لحد ما يتأكد نقطة النسخ على ميتا.`,
    };
  }
  return null;
};

export async function runGroups(now = new Date()): Promise<GroupRunResult> {
  const plan = await planGroups(now);
  const out: GroupRunResult = { gate: plan.gate, judged: plan.rows.length, raised: 0, waiting: 0, reverted: 0, stopRequests: 0, skipped: 0 };
  if (plan.gate) return out;
  const since = new Date(now.getTime() - 24 * HOUR);

  // the cuts and the stops go the night round's way (the pause gate, the cooldown, the run log)
  const decisions = plan.rows.map(decisionOf).filter((d): d is NightDecision => d !== null);
  if (decisions.length) {
    const acted = await actOnDecisions(decisions, now);
    out.reverted += acted.changes;
    out.stopRequests += acted.requests + acted.alarms;
    out.skipped += acted.skipped;
  }

  // a raise: one proposal per ad group per day (a raise waiting for the owner is not proposed again)
  for (const r of plan.rows) {
    if (r.decision.action !== "raise") continue;
    const recent = await db.ruleRun.findFirst({ where: { rule: "group_raise", targetId: r.adSetId, createdAt: { gte: since } } });
    if (recent) {
      out.skipped++;
      continue;
    }
    try {
      const cs = await propose(
        {
          source: "rule",
          sourceRef: "group_raise",
          reasonCode: "S12",
          sentence: `اقتراح زيادة ميزانية المجموعة ${r.name} من ${r.decision.from} لـ${r.decision.to}: ${r.decision.why}.`,
          kind: "raise_step",
          accountMetaId: r.accountMetaId,
          items: [{ op: "set_budget", objectType: "adset", objectId: r.adSetId, before: { dailyBudget: r.decision.from }, after: { dailyBudget: r.decision.to } }],
          cooldownHours: 48,
        },
        { type: "rule", id: "group_raise" },
      );
      await db.ruleRun.create({ data: { rule: "group_raise", level: "adset", targetId: r.adSetId, action: "raise", alertOnly: false, sentence: r.decision.why, changeSetId: cs.id } });
      if (cs.state === "executed") out.raised++;
      else out.waiting++;
    } catch (e) {
      // one proposal that cannot be made (a refused text, a failed write) never stops the others
      console.error("group raise failed:", r.adSetId, e instanceof Error ? e.message : e);
      out.skipped++;
    }
  }
  return out;
}
