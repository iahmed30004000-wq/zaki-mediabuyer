/**
 * WHICH AD ACCOUNTS SPENT (D196): the ids of the accounts with a spend above zero in the last 30 days, from the daily ad rows (an ad's row belongs to the account through its ad set and campaign).
 * Used by the safety job (a shut account that spent nothing is no alert) and by the connections page (it lists those accounts in a line).
 */
import { SPEND_LOOKBACK_DAYS } from "@/core/account-safety";
import { db } from "./db";

export async function accountsWithSpend(now = new Date()): Promise<Set<string>> {
  const since = new Date(now.getTime() - SPEND_LOOKBACK_DAYS * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const rows = await db.insightDaily.groupBy({ by: ["objectId"], where: { level: "ad", date: { gte: since }, spend: { gt: 0 } } });
  if (!rows.length) return new Set();
  const ads = await db.ad.findMany({ where: { metaId: { in: rows.map((r) => r.objectId) } }, select: { adSet: { select: { campaign: { select: { accountId: true } } } } } });
  return new Set(ads.map((a) => a.adSet.campaign.accountId));
}

export interface QuietAccount {
  name: string;
  /** Meta's own word for its state («معطّل» · «دفعة متأخرة» …) */
  word: string;
}

/** The accounts Meta holds shut that spent nothing in 30 days — the line on the connections page. */
export async function quietShutAccounts(now = new Date()): Promise<QuietAccount[]> {
  const { ACCOUNT_STATUS_AR, accountActive } = await import("@/core/account-safety");
  const [spent, accounts] = await Promise.all([accountsWithSpend(now), db.adAccount.findMany({ select: { id: true, name: true, status: true }, orderBy: { name: "asc" } })]);
  return accounts
    .filter((a) => !accountActive(Number(a.status)) && !spent.has(a.id))
    .map((a) => ({ name: a.name, word: ACCOUNT_STATUS_AR[Number(a.status)] ?? `رمز ${a.status}` }));
}
