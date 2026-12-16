/** The log of a campaign, an ad set or a video (D356): the changes that really happened on it and on what is under it. Reads only; executed and live changes only (a trial or an unsent approval is not an event). */
import { db } from "./db";
import { logOf, type LogChange, type LogEvent, type LogSource } from "@/core/ads-history";

export type LogLevel = "campaign" | "adset" | "ad";
const SOURCES: readonly string[] = ["user", "rule", "agent", "kill_switch", "telegram"];
const MAX_OBJECTS = 600;

/** the ids (Meta) and names of the object and of everything under it */
async function objectsOf(level: LogLevel, id: string): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  if (level === "ad") {
    const a = await db.ad.findUnique({ where: { metaId: id }, select: { metaId: true, name: true } });
    if (!a) return null;
    out.set(a.metaId, a.name);
  } else if (level === "adset") {
    const s = await db.adSet.findUnique({ where: { metaId: id }, select: { metaId: true, name: true, ads: { select: { metaId: true, name: true }, take: MAX_OBJECTS } } });
    if (!s) return null;
    out.set(s.metaId, s.name);
    for (const a of s.ads) out.set(a.metaId, a.name);
  } else {
    const c = await db.campaign.findUnique({ where: { metaId: id }, select: { metaId: true, name: true, adsets: { select: { metaId: true, name: true, ads: { select: { metaId: true, name: true }, take: 50 } }, take: 100 } } });
    if (!c) return null;
    out.set(c.metaId, c.name);
    for (const s of c.adsets) {
      out.set(s.metaId, s.name);
      for (const a of s.ads) out.set(a.metaId, a.name);
    }
  }
  return out;
}

export async function loadAdsHistory(level: LogLevel, id: string): Promise<LogEvent[] | null> {
  const targets = await objectsOf(level, id);
  if (!targets) return null;
  const items = await db.changeItem.findMany({
    where: { objectId: { in: [...targets.keys()] }, op: { in: ["pause", "resume", "set_budget"] }, changeSet: { state: "executed", writeMode: "live" } },
    select: { op: true, objectId: true, before: true, after: true, changeSet: { select: { sentence: true, source: true, sourceRef: true, executedAt: true, createdAt: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const people = await db.user.findMany({ where: { id: { in: [...new Set(items.filter((i) => i.changeSet.source === "user" && i.changeSet.sourceRef).map((i) => i.changeSet.sourceRef as string))] } }, select: { id: true, name: true } });
  const nameOf = new Map(people.map((u) => [u.id, u.name]));
  const budget = (v: unknown) => (v && typeof v === "object" && typeof (v as { dailyBudget?: unknown }).dailyBudget === "number" ? (v as { dailyBudget: number }).dailyBudget : null);
  const changes: LogChange[] = items.reverse().map((i) => ({
    at: i.changeSet.executedAt ?? i.changeSet.createdAt,
    op: i.op as LogChange["op"],
    target: targets.get(i.objectId) ?? i.objectId,
    why: i.changeSet.sentence,
    source: (SOURCES.includes(i.changeSet.source) ? i.changeSet.source : "other") as LogSource,
    by: i.changeSet.source === "user" ? (nameOf.get(i.changeSet.sourceRef ?? "") ?? null) : i.changeSet.source === "rule" ? i.changeSet.sourceRef : null,
    before: budget(i.before),
    after: budget(i.after),
  }));
  return logOf(changes);
}

/** for each ad set: the budget it had before its last executed RAISE (so «رجّع للميزانية قبل آخر تكبير» says the number it would go back to); only ad sets with such a raise are in the map */
export async function lastRaiseBefore(adSetIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (adSetIds.length === 0) return out;
  const items = await db.changeItem.findMany({
    where: { objectId: { in: adSetIds.slice(0, 1500) }, op: "set_budget", changeSet: { state: "executed", writeMode: "live" } },
    select: { objectId: true, before: true, after: true },
    orderBy: { createdAt: "desc" },
    take: 3000,
  });
  const num = (v: unknown) => (v && typeof v === "object" && typeof (v as { dailyBudget?: unknown }).dailyBudget === "number" ? (v as { dailyBudget: number }).dailyBudget : null);
  for (const i of items) {
    if (out.has(i.objectId)) continue;
    const b = num(i.before);
    const a = num(i.after);
    if (b !== null && a !== null && a > b) out.set(i.objectId, b);
  }
  return out;
}
