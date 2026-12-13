/**
 * THE NIGHT LINE OF THE MESSAGE CAMPAIGNS (v7 · step 5 change 2, D255) — one run a night at 23:50 Amman. For every message campaign: the day's spend and its page from the ads manager (the rows the site already keeps),
 * the day's orders from the replies system's own analytics for that page, and one line — page · spend · orders · cost per order. It is saved as a report and sent nowhere. No hourly check, no limit, no model call, nothing
 * written to Meta. The replies system's per-page orders door does not exist yet (an order for that system, `docs/design/site-v7-other-systems.md`): until it does the orders are «—» and the run says so.
 */
import { ammanKey } from "@/core/dates";
import { nightReportText, type NightLine } from "@/core/messages-night";
import { isMessageCampaign } from "@/core/today";
import { db } from "@/server/db";
import { spendConverter } from "@/server/money";

/** The replies system's count of the day's orders for the pages of one campaign; null = it could not say. Until its door exists this is always null — the job does not read around it (S4). */
export type OrdersReader = (pageCodes: readonly string[], day: string) => Promise<number | null>;
export const readOrdersForPages: OrdersReader = async () => null;

export type NightResult = { saved: true; campaigns: number; ordersDoor: boolean; empty: boolean };

export async function messagesNight(now = new Date(), read: OrdersReader = readOrdersForPages): Promise<NightResult> {
  const day = ammanKey(now);
  const date = new Date(`${day}T00:00:00Z`);
  const campaigns = (await db.campaign.findMany({ select: { id: true, metaId: true, name: true, parsedObjective: true } })).filter((c) => isMessageCampaign(c));
  const ids = campaigns.map((c) => c.id);
  const [sets, rows, pages] = await Promise.all([
    ids.length ? db.adSet.findMany({ where: { campaignId: { in: ids } }, select: { campaignId: true, pageCode: true } }) : [],
    campaigns.length ? db.insightDaily.findMany({ where: { level: "campaign", date, objectId: { in: campaigns.map((c) => c.metaId) } }, select: { objectId: true, spend: true, currency: true, source: true } }) : [],
    db.page.findMany({ select: { code: true, name: true } }),
  ]);
  const money = await spendConverter();
  const pageName = new Map(pages.filter((p) => p.code).map((p) => [p.code as string, p.name]));
  const spendOf = new Map(rows.map((r) => [r.objectId, money.usd(r).usd?.toNumber() ?? null]));
  let answered = false;
  const lines: NightLine[] = [];
  for (const c of campaigns) {
    const codes = [...new Set(sets.filter((s) => s.campaignId === c.id && s.pageCode).map((s) => s.pageCode as string))].sort();
    let orders: number | null = null;
    // one failed read leaves this campaign's orders «—»; it never drops the other lines
    if (codes.length) orders = await read(codes, day).catch(() => null);
    if (orders !== null) answered = true;
    const spend = spendOf.get(c.metaId);
    lines.push({ page: codes.length ? codes.map((k) => pageName.get(k) ?? k).join(" + ") : "الصفحة مش معروفة", spendUsd: spend == null ? null : Math.round(spend * 100) / 100, orders });
  }
  const dateAr = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "long", day: "numeric", month: "long" }).format(now);
  const { text, empty } = nightReportText(lines, dateAr);
  await db.report.upsert({ where: { kind_forDate: { kind: "messages_night", forDate: date } }, create: { kind: "messages_night", forDate: date, text, empty }, update: { text, empty } });
  return { saved: true, campaigns: campaigns.length, ordersDoor: answered, empty };
}
