/** «ادخل من المتصفح» (D337): the shapes, the one-time code, the device line, and the cookie that carries it. Same way as Zaki Team's program (PKCE + loopback). */
import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const s = { codes: [] as Record<string, any>[], devices: [] as Record<string, any>[], n: 0 };
  type Row = Record<string, any>;
const match = (r: Row, w: Row): boolean =>
  Object.entries(w).every(([k, v]) => {
    if (k === "OR") return (v as Row[]).some((x) => match(r, x));
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const o = v as Row;
      if ("in" in o) return (o.in as unknown[]).includes(r[k]);
      if ("not" in o) return r[k] !== o.not && !(o.not === null && r[k] === null);
      if ("gt" in o) return r[k] > o.gt;
      if ("lt" in o) return r[k] < o.lt;
    }
    return r[k] === v;
  });
const table = (rows: () => Row[]) => ({
  create: async ({ data }: { data: Row }) => {
    const row = { id: `r${++s.n}`, usedAt: null, revokedAt: null, createdAt: new Date(), lastSeenAt: new Date(), ...data };
    rows().push(row);
    return row;
  },
  findUnique: async ({ where }: { where: Row }) => rows().find((r) => match(r, where)) ?? null,
  findMany: async ({ where }: { where: Row }) => rows().filter((r) => match(r, where)).sort((a, b) => b.createdAt - a.createdAt),
  updateMany: async ({ where, data }: { where: Row; data: Row }) => {
    const hit = rows().filter((r) => match(r, where));
    hit.forEach((r) => Object.assign(r, data));
    return { count: hit.length };
  },
  update: async ({ where, data }: { where: Row; data: Row }) => Object.assign(rows().find((r) => match(r, where))!, data),
  deleteMany: async ({ where }: { where: Row }) => {
    const keep = rows().filter((r) => !match(r, where));
    const n = rows().length - keep.length;
    rows().splice(0, rows().length, ...keep);
    return { count: n };
  },
});
  return { s, table };
});
const s = h.s;
const table = h.table;
vi.mock("@/server/db", () => ({ db: { appSignInCode: h.table(() => h.s.codes), appDevice: h.table(() => h.s.devices) } }));
process.env.AUTH_SECRET = "x".repeat(40);

import { APP_CLIENT_LABEL, callbackUrl, deniedUrl, isLoopbackRedirect, readAppSignInAsk } from "@/lib/app-sign-in";
import { MAX_DEVICES, appDeviceAlive, endAllAppDevices, approveAppSignIn, exchangeAppSignIn, openAppDevice } from "@/server/app-sign-in";
import { APP_SESSION_DAYS, SESSION_DAYS, readSession, signSession } from "@/lib/session-token";
import { readFileSync } from "node:fs";

const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const redirect = "http://127.0.0.1:53211/callback";
const state = "abcdefghijklmnop1234";
const ask = { challenge, redirect, state, client: "windows" as const };
const codeOf = (url: string) => new URL(url).searchParams.get("code")!;
beforeEach(() => Object.assign(s, { codes: [], devices: [], n: 0 }));

describe("the shapes", () => {
  it("only the program's own loopback address, one path, a real port", () => {
    expect(isLoopbackRedirect(redirect)).toBe(true);
    for (const bad of ["http://127.0.0.1:80/callback", "http://127.0.0.1:53211/other", "http://localhost:53211/callback", "https://127.0.0.1:53211/callback", "http://127.0.0.1:53211/callback?x=1", "http://evil.test/callback", "http://127.0.0.1:53211@evil.test/callback", 5, null]) expect(isLoopbackRedirect(bad)).toBe(false);
  });
  it("an ask is the whole ask or nothing", () => {
    expect(readAppSignInAsk(ask)).toEqual(ask);
    expect(readAppSignInAsk({ ...ask, client: "linux" })).toBeNull();
    expect(readAppSignInAsk({ ...ask, state: "short" })).toBeNull();
    expect(readAppSignInAsk({ ...ask, challenge: "nope" })).toBeNull();
    expect(readAppSignInAsk({ ...ask, redirect: "https://evil.test/" })).toBeNull();
  });
  it("the address the browser is sent to carries the state untouched, and a «no» carries access_denied", () => {
    expect(callbackUrl(redirect, "c0de", state)).toBe(`${redirect}?code=c0de&state=${state}`);
    expect(deniedUrl(redirect, state)).toBe(`${redirect}?error=access_denied&state=${state}`);
  });
});

describe("the one-time code", () => {
  it("round trip: approve → exchange gives the person, once; only the hash is stored", async () => {
    const { redirectTo } = await approveAppSignIn("u1", 3, ask);
    const code = codeOf(redirectTo);
    expect(new URL(redirectTo).origin).toBe("http://127.0.0.1:53211");
    expect(JSON.stringify(s.codes)).not.toContain(code);
    expect(await exchangeAppSignIn({ code, verifier, redirect })).toEqual({ userId: "u1", sessionVer: 3, client: "windows" });
    expect(await exchangeAppSignIn({ code, verifier, redirect })).toBeNull();
  });
  it("a wrong verifier burns the code; another address, an expired or a made-up code are refused", async () => {
    const code = codeOf((await approveAppSignIn("u1", 1, ask)).redirectTo);
    expect(await exchangeAppSignIn({ code, verifier: crypto.randomBytes(32).toString("base64url"), redirect })).toBeNull();
    expect(await exchangeAppSignIn({ code, verifier, redirect })).toBeNull();
    const c2 = codeOf((await approveAppSignIn("u1", 1, ask)).redirectTo);
    expect(await exchangeAppSignIn({ code: c2, verifier, redirect: "http://127.0.0.1:53999/callback" })).toBeNull();
    const c3 = codeOf((await approveAppSignIn("u1", 1, ask, new Date(Date.now() - 6 * 60_000))).redirectTo);
    expect(await exchangeAppSignIn({ code: c3, verifier, redirect })).toBeNull();
    expect(await exchangeAppSignIn({ code: "x".repeat(43), verifier, redirect })).toBeNull();
  });
  it("a person keeps at most five codes waiting", async () => {
    for (let i = 0; i < 9; i++) await approveAppSignIn("u1", 1, ask);
    expect(s.codes.filter((c) => c.userId === "u1" && !c.usedAt)).toHaveLength(5);
  });
});

describe("the device line and the cookie", () => {
  it("opens a line named for the program, and the person's own «سحب» ends only that one", async () => {
    const a = await openAppDevice("u1", "windows");
    const b = await openAppDevice("u1", "windows");
    expect(s.devices[0]!.label).toBe(APP_CLIENT_LABEL.windows);
    expect(await appDeviceAlive(a, "u1")).toBe(true);
    s.devices.find((d) => d.id === a)!.revokedAt = new Date();
    expect(await appDeviceAlive(a, "u1")).toBe(false);
    expect(await appDeviceAlive(b, "u1")).toBe(true);
    expect(await appDeviceAlive(b, "someone-else")).toBe(false);
    expect(await appDeviceAlive("nope", "u1")).toBe(false);
  });
  it(`never more than ${MAX_DEVICES} live: the oldest is ended`, async () => {
    for (let i = 0; i < MAX_DEVICES + 3; i++) await openAppDevice("u1", "windows", new Date(Date.now() + i * 1000));
    expect(s.devices.filter((d) => !d.revokedAt)).toHaveLength(MAX_DEVICES);
  });
  it("the cookie carries the device id and lives longer; a browser cookie has none", async () => {
    const app = await readSession(await signSession({ sub: "u1", role: "OWNER", ver: 2, dev: "d1" }));
    expect(app).toEqual({ sub: "u1", role: "OWNER", ver: 2, dev: "d1" });
    const browser = await readSession(await signSession({ sub: "u1", role: "OWNER", ver: 2 }));
    expect(browser?.dev).toBeUndefined();
    // a browser's cookie is still 14 days; a program's is 90
    const life = async (dev?: string) => {
      const tok = await signSession({ sub: "u1", role: "OWNER", ver: 2, ...(dev ? { dev } : {}) });
      const p = JSON.parse(Buffer.from(tok.split(".")[1]!, "base64url").toString()) as { exp: number; iat: number };
      return p.exp - p.iat;
    };
    expect(await life()).toBe(SESSION_DAYS * 86400);
    expect(await life("d1")).toBe(APP_SESSION_DAYS * 86400);
    expect(SESSION_DAYS).toBe(14);
  });
});

describe("how the site uses it", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  it("every request with a program's cookie asks its device line (a revoked one is refused); the session version still rules", () => {
    const a = src("src/server/auth.ts");
    expect(a).toContain("appDeviceAlive(s.dev, user.id)");
    expect(a.indexOf("user.sessionVer !== s.ver")).toBeLessThan(a.indexOf("appDeviceAlive("));
  });
  it("the exchange checks the session version and the account before it makes the device, and every refusal is the same 401", () => {
    const r = src("src/app/api/auth/app-sign-in/exchange/route.ts");
    expect(r).toContain("user.sessionVer !== got.sessionVer");
    expect(r.indexOf("user.sessionVer !== got.sessionVer")).toBeLessThan(r.indexOf("openAppDevice("));
    expect(r).not.toMatch(/error: .*(verifier|challenge|redirect)/);
  });
  it("the approval route needs a signed-in person, is rate limited and never logs the code", () => {
    const r = src("src/app/api/auth/app-sign-in/approve/route.ts");
    expect(r).toContain("requireSignedIn()");
    expect(r).toContain("makeLimiter(");
    expect(r).not.toMatch(/audit\([^)]*redirectTo/);
  });
  it("a program's logout ends its own device only; a browser's moves the session version as before", () => {
    const r = src("src/app/api/auth/logout/route.ts");
    expect(r).toContain("me.deviceId");
    expect(r).toContain("sessionVer: { increment: 1 }");
  });
  it("a program's own cookie cannot approve a new program; a browser's sign-out and the owner's change of a person end their programs in the list too", () => {
    expect(src("src/app/api/auth/app-sign-in/approve/route.ts")).toMatch(/if \(me\.deviceId\) throw new HttpError\(403/);
    expect(src("src/app/api/auth/logout/route.ts")).toContain("endAllAppDevices(me.id)");
    expect(src("src/app/api/team/[id]/route.ts")).toContain("endAllAppDevices(user.id)");
  });
  it("«end all» marks every live line revoked and leaves other people's alone", async () => {
    await openAppDevice("u1", "windows");
    await openAppDevice("u1", "windows");
    await openAppDevice("u2", "windows");
    await endAllAppDevices("u1");
    expect(s.devices.filter((d) => d.userId === "u1").every((d) => d.revokedAt)).toBe(true);
    expect(s.devices.find((d) => d.userId === "u2")!.revokedAt).toBeNull();
  });
  it("the page is not open: the door sends a signed-out person to the sign-in and brings them back", () => {
    const mw = src("src/middleware.ts");
    expect(mw).not.toContain("app-sign-in");
    expect(mw).toContain("encodeURIComponent(path + req.nextUrl.search)");
  });
});
