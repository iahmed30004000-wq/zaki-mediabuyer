/** The record of one bank video, read when the owner opens it (D353): its ads, their ad sets, the days Meta has numbers for them, and the changes made on them (stops, starts, budgets). Reads only. */
import { db } from "./db";
import { adCountry, adVideo } from "@/core/bank-table";
import { numberOf } from "@/core/bank-states";
import { STATUS_WORD, MAKER_AR, isMaker } from "@/core/bank-page";
import { isBankStatus } from "@/core/bank-flow";
import { historyOf, type HistoryChange, type HistoryEvent } from "@/core/bank-history";

const MAX_ADS = 400;
const SOURCES = ["user", "rule", "agent", "kill_switch", "telegram"] as const;

export async function loadVideoHistory(id: string): Promise<HistoryEvent[] | null> {
  const item = await db.videoBankItem.findUnique({ where: { id }, select: { productCode: true, videoNumber: true, country: true, createdAt: true, maker: true, flowStatus: true, flowStatusAt: true } });
  if (!item) return null;
  const n = numberOf(item.videoNumber);
  const verdict = isBankStatus(item.flowStatus) && item.flowStatusAt && item.flowStatus !== "new" ? { status: item.flowStatus, word: STATUS_WORD[item.flowStatus], at: item.flowStatusAt } : null;
  const base = { cameAt: item.createdAt, maker: isMaker(item.maker) ? MAKER_AR[item.maker] : null, verdict };
  if (n === null) return historyOf({ ...base, ads: [], changes: [] });
  const product = item.productCode.toUpperCase();
  const candidates = await db.ad.findMany({
    where: { name: { contains: `${product}_V`, mode: "insensitive" } },
    select: { metaId: true, name: true, status: true, startTime: true, createdAt: true, adSetId: true, adSet: { select: { metaId: true, name: true, campaign: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
    take: MAX_ADS,
  });
  const mine = candidates.filter((a) => {
    const v = adVideo(a.name);
    return v && v.product === product && v.number === n && (!item.country || adCountry(a.name, a.adSet.campaign.name) === item.country.toUpperCase());
  });
  if (mine.length === 0) return historyOf({ ...base, ads: [], changes: [] });
  const last = await db.insightDaily.groupBy({ by: ["objectId"], where: { level: "ad", objectId: { in: mine.map((a) => a.metaId) } }, _max: { date: true } });
  const lastOf = new Map(last.map((r) => [r.objectId, r._max.date]));
  const targets = new Map<string, string>();
  for (const a of mine) {
    targets.set(a.metaId, a.name);
    targets.set(a.adSet.metaId, a.adSet.name);
  }
  const items = await db.changeItem.findMany({
    // only what really happened: executed, and live (a dry-run or an approved-not-yet-sent change is not a stop)
    where: { objectId: { in: [...targets.keys()] }, changeSet: { state: "executed", writeMode: "live" } },
    select: { op: true, objectId: true, before: true, after: true, changeSet: { select: { sentence: true, source: true, sourceRef: true, executedAt: true, createdAt: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const people = await db.user.findMany({ where: { id: { in: [...new Set(items.filter((i) => i.changeSet.source === "user" && i.changeSet.sourceRef).map((i) => i.changeSet.sourceRef as string))] } }, select: { id: true, name: true } });
  const nameOf = new Map(people.map((u) => [u.id, u.name]));
  const changes: HistoryChange[] = items.reverse().flatMap((i) => {
    if (i.op !== "pause" && i.op !== "resume" && i.op !== "set_budget") return [];
    const num = (v: unknown) => (v && typeof v === "object" && typeof (v as { dailyBudget?: unknown }).dailyBudget === "number" ? (v as { dailyBudget: number }).dailyBudget : null);
    return [{ at: i.changeSet.executedAt ?? i.changeSet.createdAt, op: i.op, target: targets.get(i.objectId) ?? i.objectId, by: i.changeSet.source === "user" ? (nameOf.get(i.changeSet.sourceRef ?? "") ?? null) : i.changeSet.source === "rule" ? i.changeSet.sourceRef : null, why: i.changeSet.sentence, source: (SOURCES as readonly string[]).includes(i.changeSet.source) ? (i.changeSet.source as HistoryChange["source"]) : "other", before: num(i.before), after: num(i.after) }];
  });
  return historyOf({ ...base, ads: mine.map((a) => ({ adSetId: a.adSetId, adSetName: a.adSet.name, from: a.startTime ?? a.createdAt, lastDay: lastOf.get(a.metaId) ?? null, live: a.status === "ACTIVE" })), changes });
}
