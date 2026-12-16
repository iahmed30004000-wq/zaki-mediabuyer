/**
 * D341 · the decisions the rules wrote while a run was going (`RuleRun`, one read in a window), with the names of what they were about (three small reads by id). Read only.
 */
import { db } from "./db";
import { ruleDef } from "@/core/rule-mode";
import { decisionRows, windowOf, type DecisionRow, type Named } from "@/core/run-decisions";
import { adVideo } from "@/core/bank-table";
import { runTextFor } from "@/core/run-access";
import type { RoleKey } from "@/core/roles";

/** a technical bound: a bigger round says so instead of drawing half */
export const MAX_DECISIONS = 300;

export async function loadRunDecisions(startedAt: Date, finishedAt: Date | null, role: RoleKey | null): Promise<{ rows: DecisionRow[]; cut: boolean }> {
  const w = windowOf(startedAt, finishedAt);
  const runs = await db.ruleRun.findMany({ where: { createdAt: { gte: w.from, lte: w.to } }, orderBy: { createdAt: "desc" }, take: MAX_DECISIONS + 1 });
  const cut = runs.length > MAX_DECISIONS;
  const mine = runs.slice(0, MAX_DECISIONS);
  const idsOf = new Map(["campaign", "adset", "ad"].map((l) => [l, [...new Set(mine.filter((r) => r.level === l).map((r) => r.targetId))]]));
  const ids = (level: string) => idsOf.get(level) ?? [];
  const [camps, sets, ads] = await Promise.all([
    ids("campaign").length ? db.campaign.findMany({ where: { metaId: { in: ids("campaign") } }, select: { metaId: true, name: true, productCode: true } }) : [],
    ids("adset").length ? db.adSet.findMany({ where: { metaId: { in: ids("adset") } }, select: { metaId: true, name: true, campaign: { select: { productCode: true } } } }) : [],
    ids("ad").length ? db.ad.findMany({ where: { metaId: { in: ids("ad") } }, select: { metaId: true, name: true, adSet: { select: { campaign: { select: { productCode: true } } } } } }) : [],
  ]);
  const names = new Map<string, Named>();
  for (const c of camps) names.set(`campaign|${c.metaId}`, { name: c.name, product: c.productCode });
  for (const s of sets) names.set(`adset|${s.metaId}`, { name: s.name, product: s.campaign.productCode });
  for (const a of ads) names.set(`ad|${a.metaId}`, { name: a.name, product: a.adSet.campaign.productCode ?? adVideo(a.name)?.product ?? null });
  // the rules' sentences carry the spend and the cost behind a decision: a role with no money view reads them as every other text of a run is read (the figures blanked)
  const rows = decisionRows(mine, names, (rule) => ruleDef(rule)?.title ?? `قاعدة ${rule}`).map((r) => ({ ...r, why: runTextFor(role, r.why) ?? "—" }));
  return { rows, cut };
}
