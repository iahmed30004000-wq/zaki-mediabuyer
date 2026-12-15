/**
 * THE WRITE PERMISSION OF EACH AD ACCOUNT, server side (step 11). Nothing here calls Meta.
 *
 * `loadAccountStates` is what `execute()` reads right before it sends: per account, «قراءة» or «قراءة وكتابة» and whether its first real change already went clean.
 * `setAccountPermission` is the only writer: owner only (the route checks), one confirmation, logged with before → after, undone by setting it back.
 */
import { isUnprotected, parsePermission, PERMISSION_AR, UNPROTECTED_WARNING, unprotectedSentence, type AccountPermission, type AccountState } from "@/core/account-permission";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";

/** The permission and the first-change mark of these accounts (by Meta id). An account the site does not list is simply absent from the map — its caller decides what that means. */
export async function loadAccountStates(metaIds: readonly string[]): Promise<Map<string, AccountState>> {
  const out = new Map<string, AccountState>();
  const ids = [...new Set(metaIds)];
  if (!ids.length) return out;
  const rows = await db.adAccount.findMany({ where: { metaId: { in: ids } }, select: { metaId: true, writePermission: true, realWriteCleanAt: true } });
  for (const r of rows) out.set(r.metaId, { permission: parsePermission(r.writePermission), cleanAt: r.realWriteCleanAt });
  return out;
}

/**
 * The first real change on this account went clean (a trial came back clean AND the change was sent and verified): the mark is set in ONE atomic update, only if it is still empty.
 * Two changes running at once may both run their own trial first — that is the safe direction — and the mark is still set once.
 */
export async function claimCleanMark(metaId: string, now: Date = new Date()): Promise<boolean> {
  const r = await db.adAccount.updateMany({ where: { metaId, realWriteCleanAt: null, writePermission: "write" }, data: { realWriteCleanAt: now } });
  return r.count > 0;
}

/** Real writing went from trial to live: every account starts again with a trial of its own. */
export async function clearCleanMarks(): Promise<void> {
  await db.adAccount.updateMany({ where: { realWriteCleanAt: { not: null } }, data: { realWriteCleanAt: null } });
}

export interface AccountPermissionView {
  metaId: string;
  name: string;
  permission: AccountPermission;
  /** the first real change on it went clean */
  firstDone: boolean;
  changedAt: string | null;
  changedBy: string | null;
  /** ads running on it (only counted for a «قراءة» account — a writable one is covered, so 0) */
  liveAds: number;
}

/** Ads running (`ACTIVE`) per account id, for the accounts asked about: one count each (a handful of accounts), never a read of every ad. */
async function liveAdCounts(accounts: readonly { id: string }[]): Promise<Map<string, number>> {
  const counts = await Promise.all(accounts.map((a) => db.ad.count({ where: { status: "ACTIVE", adSet: { campaign: { accountId: a.id } } } })));
  return new Map(accounts.map((a, i) => [a.id, counts[i]!]));
}

/** The «قراءة» accounts that have ads running: the safety does not cover them. */
export async function unprotectedAccounts(): Promise<{ metaId: string; name: string; liveAds: number }[]> {
  const read = await db.adAccount.findMany({ where: { writePermission: { not: "write" } }, select: { id: true, metaId: true, name: true } });
  const live = await liveAdCounts(read);
  return read.map((a) => ({ metaId: a.metaId, name: a.name ?? a.metaId, liveAds: live.get(a.id) ?? 0 })).filter((a) => isUnprotected("read", a.liveAds));
}

/**
 * The hourly safety run says it: ONE alert per such account per day (the hourly run lists them all every time in its own stats, the alert is not repeated 24 times). `since` is the start of the Amman day.
 * Returns the names of the unprotected accounts. It reads and writes alerts only: nothing reaches Meta.
 */
export async function raiseUnprotectedAlerts(since: Date): Promise<string[]> {
  const list = await unprotectedAccounts();
  for (const a of list) {
    const lead = `${UNPROTECTED_WARNING}: «${a.name}»`;
    const seen = await db.alert.findFirst({ where: { kind: "safety.read_account", text: { startsWith: lead }, createdAt: { gte: since } }, select: { id: true } });
    if (!seen) await db.alert.create({ data: { kind: "safety.read_account", tone: "warn", text: unprotectedSentence(a.name, a.liveAds), href: "/settings/connections#account-permissions" } });
  }
  return list.map((a) => a.name);
}

/** The ad accounts as chips of the ads manager (any viewer of the ads: the name and the permission only, nothing about who changed it). */
export async function accountChoices(): Promise<{ metaId: string; name: string; permission: AccountPermission }[]> {
  const rows = await db.adAccount.findMany({ select: { metaId: true, name: true, writePermission: true }, orderBy: { name: "asc" } });
  return rows.map((r) => ({ metaId: r.metaId, name: r.name ?? r.metaId, permission: parsePermission(r.writePermission) }));
}

export async function accountPermissionViews(): Promise<AccountPermissionView[]> {
  const rows = await db.adAccount.findMany({ select: { id: true, metaId: true, name: true, writePermission: true, realWriteCleanAt: true, permissionChangedAt: true, permissionChangedBy: true }, orderBy: { name: "asc" } });
  const live = await liveAdCounts(rows.filter((r) => parsePermission(r.writePermission) !== "write"));
  const ids = [...new Set(rows.map((r) => r.permissionChangedBy).filter((x): x is string => !!x))];
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({ metaId: r.metaId, name: r.name ?? r.metaId, permission: parsePermission(r.writePermission), firstDone: r.realWriteCleanAt !== null, changedAt: r.permissionChangedAt?.toISOString() ?? null, changedBy: r.permissionChangedBy ? (names.get(r.permissionChangedBy) ?? null) : null, liveAds: live.get(r.id) ?? 0 }));
}

/**
 * The owner sets an account's permission. Changing it clears the account's first-change mark (the next real change on it starts with a trial). Making an account writable while real writing is
 * still on trial needs `openRealWriting: true` in the same confirmation: the site switch is opened by its own route's logic (saved with who and when), here only through `openSwitch`.
 */
export async function setAccountPermission(
  p: { metaId: string; permission: AccountPermission; userId: string; confirmed: boolean; openRealWriting?: boolean },
  deps: { siteIsLive: () => Promise<boolean>; openSwitch: (userId: string) => Promise<unknown> },
): Promise<AccountPermissionView> {
  if (!p.confirmed) throw new HttpError(400, "لازم تأكّد تغيير إذن الحساب");
  const account = await db.adAccount.findUnique({ where: { metaId: p.metaId }, select: { metaId: true, name: true, writePermission: true } });
  if (!account) throw new HttpError(404, "هاد الحساب مش موجود");
  const before = parsePermission(account.writePermission);
  if (before !== p.permission) {
    if (p.permission === "write" && !(await deps.siteIsLive())) {
      if (p.openRealWriting !== true) throw new HttpError(409, "الكتابة الحقيقية على الموقع لسا «تجريبي» — أكّد فتحها بنفس التأكيد");
      await deps.openSwitch(p.userId);
    }
    await db.adAccount.update({ where: { metaId: p.metaId }, data: { writePermission: p.permission, realWriteCleanAt: null, permissionChangedAt: new Date(), permissionChangedBy: p.userId } });
    await audit({ type: "user", id: p.userId }, "account.permission", { type: "ad_account", id: p.metaId }, { before: { permission: before }, after: { permission: p.permission } });
  }
  return (await accountPermissionViews()).find((v) => v.metaId === p.metaId) ?? { metaId: p.metaId, name: account.name ?? p.metaId, permission: p.permission, firstDone: false, changedAt: null, changedBy: null, liveAds: 0 };
}

export const permissionWords = (p: AccountPermission): string => PERMISSION_AR[p];
