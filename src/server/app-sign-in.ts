import crypto from "node:crypto";
import { db } from "./db";
import { APP_CLIENT_LABEL, APP_SIGN_IN_CODE_MS, VERIFIER_SHAPE, callbackUrl, type AppSignInAsk, type AppSignInClient } from "@/lib/app-sign-in";

/**
 * «ادخل من المتصفح» (D337): the site's half of the desktop program's sign-in (src/lib/app-sign-in.ts says the whole story).
 *
 *  - `approveAppSignIn` — a person who is signed in pressed «افتح البرنامج»: ONE code for the program's loopback address, stored as its hash only. A code is bound to the
 *    person's session version (`sessionVer`): the same rule as a cookie, so «طلّعني من كل الأجهزة» (the version moves) kills a code too.
 *  - `exchangeAppSignIn` — the program shows the code, the same address and the verifier whose SHA-256 is the challenge: the person it was minted for, or null.
 *    The row is burned by one conditional update BEFORE anything is compared, so a code can be tried once, whatever the answer.
 *  - `openAppDevice` — the program gets a line in «الأجهزة» (`AppDevice`); its cookie carries that id, so the person can end this one device alone.
 *
 * No cookie is made here: the route turns the person into a session (the same `startSession` as a password sign-in, with the device's id inside).
 */
const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const challengeOf = (verifier: string) => crypto.createHash("sha256").update(verifier).digest("base64url");
/** The most codes a person may have waiting at once (a stuck program asking again must not pile rows up). */
const MAX_WAITING = 5;
/** The most programs a person may have signed in at once: the oldest one is ended when a new one comes (a lost laptop must not stay forever behind new ones). */
export const MAX_DEVICES = 10;
const TOUCH_EVERY_MS = 3_600_000;

export async function approveAppSignIn(userId: string, sessionVer: number, ask: AppSignInAsk, now = new Date()): Promise<{ redirectTo: string }> {
  const code = crypto.randomBytes(32).toString("base64url");
  // spent and expired rows (a spent one expires five minutes after it was made) hold nothing usable: sweep them, and keep a person's waiting codes few
  await db.appSignInCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 3_600_000) } } });
  const waiting = await db.appSignInCode.findMany({ where: { userId, usedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, select: { id: true } });
  const surplus = waiting.slice(MAX_WAITING - 1).map((r) => r.id);
  if (surplus.length > 0) await db.appSignInCode.deleteMany({ where: { id: { in: surplus }, userId } });
  await db.appSignInCode.create({
    data: { codeHash: hash(code), userId, challenge: ask.challenge, redirectUri: ask.redirect, client: ask.client, sessionVer, expiresAt: new Date(now.getTime() + APP_SIGN_IN_CODE_MS) },
  });
  return { redirectTo: callbackUrl(ask.redirect, code, ask.state) };
}

export async function exchangeAppSignIn(input: { code: string; verifier: string; redirect: string }, now = new Date()): Promise<{ userId: string; sessionVer: number; client: AppSignInClient } | null> {
  if (!VERIFIER_SHAPE.test(input.verifier) || input.code.length < 20 || input.code.length > 100) return null;
  const row = await db.appSignInCode.findUnique({ where: { codeHash: hash(input.code) }, select: { id: true, userId: true, challenge: true, redirectUri: true, sessionVer: true, client: true } });
  if (!row) return null;
  // burn it first: one try per code
  const burned = await db.appSignInCode.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
  if (burned.count !== 1) return null;
  const a = Buffer.from(challengeOf(input.verifier));
  const b = Buffer.from(row.challenge);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (row.redirectUri !== input.redirect) return null;
  if (!(row.client in APP_CLIENT_LABEL)) return null;
  return { userId: row.userId, sessionVer: row.sessionVer, client: row.client as AppSignInClient };
}

/** A new line in «الأجهزة». Beyond MAX_DEVICES the oldest ones are ended (revoked, never deleted: the list says what happened). */
export async function openAppDevice(userId: string, client: AppSignInClient, now = new Date()): Promise<string> {
  const row = await db.appDevice.create({ data: { userId, client, label: APP_CLIENT_LABEL[client], createdAt: now, lastSeenAt: now }, select: { id: true } });
  const live = await db.appDevice.findMany({ where: { userId, revokedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true } });
  const over = live.slice(MAX_DEVICES).map((d) => d.id);
  if (over.length > 0) await db.appDevice.updateMany({ where: { id: { in: over }, userId, revokedAt: null }, data: { revokedAt: now } });
  return row.id;
}

/** Is this device's cookie still good? One read, only for a program's cookie; the «last seen» moves at most once an hour. A browser cookie never asks. */
export async function appDeviceAlive(deviceId: string, userId: string, now = new Date()): Promise<boolean> {
  const d = await db.appDevice.findUnique({ where: { id: deviceId }, select: { userId: true, revokedAt: true, lastSeenAt: true } });
  if (!d || d.userId !== userId || d.revokedAt) return false;
  // one conditional write, so the requests that arrive together when the hour turns make ONE write (the others find it already moved)
  if (now.getTime() - d.lastSeenAt.getTime() > TOUCH_EVERY_MS) await db.appDevice.updateMany({ where: { id: deviceId, lastSeenAt: { lt: new Date(now.getTime() - TOUCH_EVERY_MS) } }, data: { lastSeenAt: now } }).catch(() => undefined);
  return true;
}

/** The person's session version moved (signed out everywhere, or the owner changed who they are): every program of theirs is dead with it, so the list must say so (revoked, never deleted). */
export async function endAllAppDevices(userId: string, now = new Date()): Promise<void> {
  try {
    await db.appDevice.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
  } catch {
    /* the version already moved: the programs are dead either way; only the list's wording would lag */
  }
}

export interface AppDeviceRow {
  id: string;
  label: string;
  createdAt: Date;
  lastSeenAt: Date;
}

/** The person's own programs that are signed in (revoked ones are not shown: «سحب» is final). */
export async function listAppDevices(userId: string): Promise<AppDeviceRow[]> {
  const rows = await db.appDevice.findMany({ where: { userId, revokedAt: null }, orderBy: { lastSeenAt: "desc" }, select: { id: true, label: true, createdAt: true, lastSeenAt: true } });
  return rows;
}

/** «سحب»: ends ONE device of this person. Never another person's, never twice. True when a live line was ended. */
export async function revokeAppDevice(userId: string, deviceId: string, now = new Date()): Promise<boolean> {
  const r = await db.appDevice.updateMany({ where: { id: deviceId, userId, revokedAt: null }, data: { revokedAt: now } });
  return r.count === 1;
}

/** What the settings card draws: the minutes since each was last used and the days since it came in (counted here, on the server, from one clock). */
export async function appDeviceViews(userId: string, currentId: string | undefined, now = new Date()) {
  const rows = await listAppDevices(userId);
  return rows.map((d) => ({ id: d.id, label: d.label, idleMin: (now.getTime() - d.lastSeenAt.getTime()) / 60_000, sinceDays: Math.floor((now.getTime() - d.createdAt.getTime()) / 86_400_000), current: d.id === currentId }));
}
