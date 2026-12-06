/**
 * D226 · the red ring that does not let go: the notification stays and vibrates the owner's way; unopened, it rings again every X minutes up to Y times and stops when he opens it; X, Y, the tone and the
 * vibration are his setting (nothing fixed in the code); asleep stays as it was. Firebase is a pretend server; the database is the in-memory stand-in.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RING, normalizeRing, ringDue, ringFields } from "@/core/ring";
import { buildMessage } from "@/adapters/fcm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { exportPKCS8, generateKeyPair } from "jose";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { resetFcmTokenCache, type FcmConfig } from "@/adapters/fcm";
import { dispatchDue } from "@/jobs/notify-dispatch";
import { createNotification } from "@/server/notify";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const NOW = new Date("2026-11-22T10:00:00.000Z");
const min = (m: number) => new Date(NOW.getTime() + m * 60_000);

let privateKey = "";
beforeAll(async () => {
  privateKey = await exportPKCS8((await generateKeyPair("RS256", { extractable: true })).privateKey);
});
afterAll(() => resetFcmTokenCache());

/** A pretend Firebase: `answer(deviceToken)` decides each send; every send is recorded. */
function firebase(answer: (token: string) => { status: number; word?: string; text?: string } = () => ({ status: 200 })) {
  const sends: { token: string; message: Record<string, any> }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "ya29.test-access", expires_in: 3600 }), { status: 200 });
    const message = JSON.parse(String(init.body)).message as Record<string, any>;
    const token = message.fid ?? message.token;
    sends.push({ token, message });
    const a = answer(token);
    if (a.status === 200) return new Response(JSON.stringify({ name: "projects/p/messages/1" }), { status: 200 });
    return new Response(JSON.stringify({ error: { status: a.word ?? "UNAVAILABLE", message: a.text ?? "x" } }), { status: a.status });
  }) as unknown as typeof fetch;
  const cfg: FcmConfig = { projectId: "p", account: { client_email: "svc@p.iam.gserviceaccount.com", private_key: privateKey }, fetch: fetchImpl };
  return { sends, cfg };
}

function telegram() {
  const sent: string[] = [];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)).text);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return { sent, opts: { token: "tg-token-test", chatId: "owner-chat", fetch: fetchImpl } };
}

const ORIGIN = "https://mb.example.test";
const seed = () => {
  rows("user").push({ id: "u-owner", email: "o@x.test", role: "OWNER", active: true });
  rows("user").push({ id: "u-mgr", email: "m@x.test", role: "MANAGER", active: true });
  rows("user").push({ id: "u-member", email: "t@x.test", role: "MEMBER", active: true });
};
const device = (userId: string, token: string, over: Record<string, unknown> = {}) => rows("pushDevice").push({ id: `d-${token}`, userId, token, kind: "fcm_fid", revokedAt: null, ...over });
const notice = (over: Record<string, unknown> = {}) =>
  createNotification({ urgency: "orange", audience: "owner", kind: "run.stuck", title: "جولة الليل واقفة", body: "بانتظار حدا من 30 دقيقة. اضغط تشوف.", href: "/work/job/night", key: `k${Math.random()}`, ...over } as never);
const mode = (m: "awake" | "asleep") => rows("setting").push({ key: "owner.mode", value: { mode: m, since: null, schedule: { enabled: false, awake: "10:00", asleep: "02:00" } }, version: 1 });
const row = (id: string) => rows("notification").find((r) => r.id === id)!;
/** A notice with NO Telegram topic (T9 · D168: the morning report goes by its own road): the old owner-chat fallback still applies to it. A routed kind (a problem, a decision) goes to its topic and never to the owner's chat — see t9-topics-feed.test.ts. */
const PLAIN = { kind: "report.morning", title: "جولة الليل واقفة" };

beforeEach(() => {
  resetFcmTokenCache();
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  seed();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const setRing = (v: Record<string, unknown>) => rows("setting").push({ key: "notify.ring", value: v, version: 1 });
const RED = { urgency: "red" as const, kind: "backup.failed", title: "النسخة الاحتياطية ما اشتغلت", body: "شوفها." };
const run = async (fb: ReturnType<typeof firebase>, at: number) => dispatchDue(min(at), { fcm: fb.cfg, telegram: null, origin: ORIGIN });

describe("the pure part", () => {
  it("the setting is checked: a broken piece is the starting value of that piece, a number out of range comes into range", () => {
    expect(normalizeRing(null)).toEqual(DEFAULT_RING);
    expect(normalizeRing({ everyMin: 0, times: 999, tone: "siren", vibrate: "x" })).toEqual({ ...DEFAULT_RING, everyMin: 1, times: 30 });
    expect(normalizeRing({ everyMin: 7, times: 3, tone: "none", vibrate: [500, -4, 99999] })).toEqual({ everyMin: 7, times: 3, tone: "none", vibrate: [500, 0, 5000] });
  });
  it("due: only a red that rang, is not opened, has repeats left and waited its minutes", () => {
    const s = normalizeRing({ everyMin: 3, times: 2 });
    const base = { ring: true, urgency: "red", sentAt: NOW, readAt: null, createdAt: NOW, ringsSent: 0, lastRingAt: null };
    expect(ringDue(base, s, min(2), 86_400_000)).toBe(false);
    expect(ringDue(base, s, min(3), 86_400_000)).toBe(true);
    expect(ringDue({ ...base, readAt: NOW }, s, min(9), 86_400_000)).toBe(false);
    expect(ringDue({ ...base, ringsSent: 2 }, s, min(9), 86_400_000)).toBe(false);
    expect(ringDue({ ...base, urgency: "orange" }, s, min(9), 86_400_000)).toBe(false);
    expect(ringDue({ ...base, ring: false }, s, min(9), 86_400_000)).toBe(false);
    expect(ringDue({ ...base, ringsSent: 1, lastRingAt: min(3) }, s, min(5), 86_400_000)).toBe(false);
    expect(ringDue({ ...base, ringsSent: 1, lastRingAt: min(3) }, s, min(6), 86_400_000)).toBe(true);
  });
  it("the message of a ring carries the owner's vibration and tone and rings over itself; one that does not ring carries none", () => {
    const s = normalizeRing({ vibrate: [900, 200, 900], tone: "none" });
    const ring = buildMessage({ kind: "fcm_fid", token: "t" }, { title: "x", body: "y", href: "/", id: "n1", kind: "k", ring: true, origin: ORIGIN, ringing: ringFields(s), repeat: 2 }).message as any;
    expect(ring.webpush.notification).toMatchObject({ requireInteraction: true, silent: true, vibrate: [900, 200, 900], renotify: true, tag: "k:n1" });
    expect(ring.data).toMatchObject({ tone: "none", repeat: "2" });
    const loud = buildMessage({ kind: "fcm_fid", token: "t" }, { title: "x", body: "y", href: "/", id: "n1", kind: "k", ring: true, origin: ORIGIN, ringing: ringFields(normalizeRing({})) }).message as any;
    expect(loud.webpush.notification.silent).toBe(false);
    const quiet = buildMessage({ kind: "fcm_fid", token: "t" }, { title: "x", body: "y", href: "/", id: "n1", kind: "k", ring: false, origin: ORIGIN }).message as any;
    expect(quiet.webpush.notification.vibrate).toBeUndefined();
    expect(quiet.webpush.notification.requireInteraction).toBe(false);
  });
});

describe("a red notice rings again until it is opened", () => {
  it("rings once, then every X minutes, Y more times — X and Y are the owner's, and the vibration is the one he set", async () => {
    setRing({ everyMin: 5, times: 2, tone: "default", vibrate: [700, 100, 700] });
    device("u-owner", "phone-1");
    const fb = firebase();
    const n = await createNotification({ ...RED, audience: "owner", key: "k1" });
    await run(fb, 0);
    expect(fb.sends).toHaveLength(1);
    expect(fb.sends[0]!.message.webpush.notification).toMatchObject({ requireInteraction: true, vibrate: [700, 100, 700], renotify: true });
    await run(fb, 4);
    expect(fb.sends).toHaveLength(1);
    await run(fb, 5);
    expect(fb.sends).toHaveLength(2);
    expect(fb.sends[1]!.message.data.repeat).toBe("1");
    expect(row(n.id)).toMatchObject({ ringsSent: 1 });
    await run(fb, 9);
    expect(fb.sends).toHaveLength(2);
    await run(fb, 10);
    expect(fb.sends).toHaveLength(3);
    await run(fb, 40);
    expect(fb.sends).toHaveLength(3);
    expect(row(n.id)).toMatchObject({ ringsSent: 2 });
  });
  it("another X gives another rhythm (nothing is fixed in the code)", async () => {
    setRing({ everyMin: 2, times: 1 });
    device("u-owner", "phone-1");
    const fb = firebase();
    await createNotification({ ...RED, audience: "owner", key: "k1" });
    await run(fb, 0);
    await run(fb, 2);
    expect(fb.sends).toHaveLength(2);
  });
  it("opening it stops it", async () => {
    setRing({ everyMin: 2, times: 5 });
    device("u-owner", "phone-1");
    const fb = firebase();
    const n = await createNotification({ ...RED, audience: "owner", key: "k1" });
    await run(fb, 0);
    row(n.id).readAt = min(1);
    await run(fb, 2);
    await run(fb, 30);
    expect(fb.sends).toHaveLength(1);
  });
  it("times 0 means it never rings again", async () => {
    setRing({ everyMin: 1, times: 0 });
    device("u-owner", "phone-1");
    const fb = firebase();
    await createNotification({ ...RED, audience: "owner", key: "k1" });
    await run(fb, 0);
    await run(fb, 10);
    expect(fb.sends).toHaveLength(1);
  });
  it("only a red one: an orange that rings (his choice) does not repeat", async () => {
    setRing({ everyMin: 1, times: 5 });
    device("u-owner", "phone-1");
    const fb = firebase();
    await createNotification({ ...RED, urgency: "orange", audience: "owner", key: "k1" });
    await run(fb, 0);
    await run(fb, 10);
    expect(fb.sends).toHaveLength(1);
  });
  it("asleep stays as it was: once he is asleep it does not ring again", async () => {
    setRing({ everyMin: 2, times: 5 });
    device("u-owner", "phone-1");
    const fb = firebase();
    await createNotification({ ...RED, audience: "owner", key: "k1" });
    await run(fb, 0);
    mode("asleep");
    await run(fb, 2);
    await run(fb, 30);
    expect(fb.sends).toHaveLength(1);
  });
  it("a repeat never goes to Telegram", async () => {
    setRing({ everyMin: 1, times: 3 });
    device("u-owner", "phone-1");
    const fb = firebase();
    const tg = telegram();
    await createNotification({ ...RED, audience: "owner", key: "k1" });
    await dispatchDue(min(0), { fcm: fb.cfg, telegram: tg.opts, origin: ORIGIN });
    await dispatchDue(min(1), { fcm: fb.cfg, telegram: tg.opts, origin: ORIGIN });
    expect(fb.sends).toHaveLength(2);
    expect(tg.sent).toHaveLength(0);
  });
});

describe("the phone's side", () => {
  const sw = readFileSync(path.resolve(__dirname, "..", "public", "sw.js"), "utf8");
  it("the worker shows the vibration and the re-ring, and a tap marks the notice read (which stops the repeats)", () => {
    expect(sw).toContain("vibrate:");
    expect(sw).toContain("renotify:");
    expect(sw).toContain("/api/notifications/read");
  });
});
