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

export type NightResult = { saved: true; campaigns: number; ordersDoor: boolean; empty: boolean; readFailed: number; cut: number };

/** The most lines one night report carries; the rest is counted in a last line, never dropped silently. */
export const MAX_NIGHT_CAMPAIGNS = 40;
/** A read of the replies system that takes longer than this counts as «could not say» (a hung door must never hold the worker's tick). */
export const READ_TIMEOUT_MS = 10_000;

async function readOnce(read: OrdersReader, codes: readonly string[], day: string): Promise<number | null | "failed"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(codes, day), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("timeout")), READ_TIMEOUT_MS); })]);
  } catch {
    return "failed";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** `dayKey` is for the catch-up after midnight: the report of the Amman day that just ended. */
export async function messagesNight(now = new Date(), read: OrdersReader = readOrdersForPages, dayKey?: string): Promise<NightResult> {
  const day = dayKey ?? ammanKey(now);
  const date = new Date(`${day}T00:00:00Z`);
  const all = (await db.campaign.findMany({ select: { id: true, metaId: true, name: true, parsedObjective: true, status: true } })).filter((c) => isMessageCampaign(c));
  // only the campaigns that spent that day or are running now — an old paused one gets no line
  const spentRows = all.length ? await db.insightDaily.findMany({ where: { level: "campaign", date, objectId: { in: all.map((c) => c.metaId) } }, select: { objectId: true, spend: true, currency: true, source: true } }) : [];
  const spentIds = new Set(spentRows.map((r) => r.objectId));
  const live = all.filter((c) => spentIds.has(c.metaId) || String(c.status).toUpperCase() === "ACTIVE").sort((a, b) => a.id.localeCompare(b.id));
  const campaigns = live.slice(0, MAX_NIGHT_CAMPAIGNS);
  const cut = live.length - campaigns.length;
  const rows = spentRows.filter((r) => campaigns.some((c) => c.metaId === r.objectId));
  const ids = campaigns.map((c) => c.id);
  const [sets, pages] = await Promise.all([
    ids.length ? db.adSet.findMany({ where: { campaignId: { in: ids } }, select: { campaignId: true, pageCode: true } }) : [],
    db.page.findMany({ select: { code: true, name: true } }),
  ]);
  const money = await spendConverter();
  const pageName = new Map(pages.filter((p) => p.code).map((p) => [p.code as string, p.name]));
  const spendOf = new Map(rows.map((r) => [r.objectId, money.usd(r).usd?.toNumber() ?? null]));
  const codesOf = (id: string) => [...new Set(sets.filter((s) => s.campaignId === id && s.pageCode).map((s) => s.pageCode as string))].sort();
  // one read per distinct page, one after the other; a failed or timed-out read leaves that page «—» and never drops the other lines
  let readFailed = 0;
  const ordersOfPage = new Map<string, number | null>();
  for (const code of [...new Set(campaigns.flatMap((c) => codesOf(c.id)))].sort()) {
    const v = await readOnce(read, [code], day);
    if (v === "failed") readFailed++;
    ordersOfPage.set(code, v === "failed" ? null : v); // null from the reader = «could not say» (no door yet): not a failure
  }
  let answered = false;
  const lines: NightLine[] = [];
  for (const c of campaigns) {
    const codes = codesOf(c.id);
    const per = codes.map((k) => ordersOfPage.get(k) ?? null);
    // a campaign's orders are the sum of its pages' — and «—» when any of them could not be read
    const orders = codes.length && per.every((v) => v !== null) ? per.reduce<number>((a, v) => a + (v as number), 0) : null;
    if (orders !== null) answered = true;
    const spend = spendOf.get(c.metaId);
    lines.push({ page: codes.length ? codes.map((k) => pageName.get(k) ?? k).join(" + ") : "الصفحة مش معروفة", spendUsd: spend == null ? null : Math.round(spend * 100) / 100, orders });
  }
  const dateAr = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "long", day: "numeric", month: "long" }).format(dayKey ? new Date(`${day}T12:00:00Z`) : now);
  const { text, empty } = nightReportText(lines, dateAr, cut);
  await db.report.upsert({ where: { kind_forDate: { kind: "messages_night", forDate: date } }, create: { kind: "messages_night", forDate: date, text, empty }, update: { text, empty } });
  return { saved: true, campaigns: campaigns.length, ordersDoor: answered, empty, readFailed, cut };
}
