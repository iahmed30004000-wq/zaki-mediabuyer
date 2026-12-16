/** «ادخل من المتصفح» (D337): the three doors RUN (not read): approve, exchange and renew, against an in-memory database. */
import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  const s = { codes: [] as Row[], devices: [] as Row[], users: [] as Row[], caller: null as Row | null, started: [] as Row[], n: 0, audits: [] as string[] };
  const match = (r: Row, w: Row): boolean =>
    Object.entries(w).every(([k, v]) => {
      if (k === "OR") return (v as Row[]).some((x) => match(r, x));
      if (v && typeof v === "object" && !(v instanceof Date)) {
        const o = v as Row;
        if ("in" in o) return (o.in as unknown[]).includes(r[k]);
        if ("not" in o) return r[k] !== o.not;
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
      rows().splice(0, rows().length, ...keep);
      return { count: 0 };
    },
  });
  return { s, table };
});
vi.mock("@/server/db", () => ({ db: { appSignInCode: h.table(() => h.s.codes), appDevice: h.table(() => h.s.devices), user: h.table(() => h.s.users) } }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void h.s.audits.push(action) }));
vi.mock("@/server/auth", () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    errorResponse: (e: unknown) => (e instanceof HttpError ? Response.json({ error: e.message }, { status: e.status }) : Response.json({ error: "x" }, { status: 500 })),
    requireSignedIn: async () => {
      if (!h.s.caller) throw new HttpError(401, "لازم تسجّل دخول");
      return h.s.caller;
    },
    currentCaller: async () => h.s.caller,
    startSession: async (user: Record<string, unknown>, opts: Record<string, unknown>) => void h.s.started.push({ user, opts }),
  };
});

import { POST as approve } from "@/app/api/auth/app-sign-in/approve/route";
import { POST as exchange } from "@/app/api/auth/app-sign-in/exchange/route";
import { POST as renew } from "@/app/api/auth/app-sign-in/renew/route";

const s = h.s;
const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const redirect = "http://127.0.0.1:53211/callback";
const state = "abcdefghijklmnop1234";
const ask = { challenge, redirect, state, client: "windows" };
const post = (body: unknown, ip = "9.9.9.9") => new Request("http://x.test/api", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });
let ip = 0;
const nextIp = () => `10.0.${Math.floor(++ip / 200)}.${ip % 200}`;
beforeEach(() => {
  Object.assign(s, { codes: [], devices: [], users: [{ id: "u1", role: "OWNER", sessionVer: 4, active: true }], caller: { id: "u1", role: "OWNER", demo: false }, started: [], n: 0, audits: [] });
});
const mint = async () => new URL(((await (await approve(post(ask))).json()) as { redirectTo: string }).redirectTo).searchParams.get("code")!;

describe("approve", () => {
  it("needs a signed-in person, and a program's own cookie may not open a door for another program", async () => {
    s.caller = null;
    expect((await approve(post(ask))).status).toBe(401);
    s.caller = { id: "u1", role: "OWNER", demo: false, deviceId: "d1" };
    expect((await approve(post(ask))).status).toBe(403);
    expect(s.codes).toHaveLength(0);
  });
  it("«no» sends the browser back with access_denied and mints nothing; an incomplete ask is refused", async () => {
    const r = await approve(post({ ...ask, allow: false }));
    expect(((await r.json()) as { redirectTo: string }).redirectTo).toBe(`${redirect}?error=access_denied&state=${state}`);
    expect(s.codes).toHaveLength(0);
    expect((await approve(post({ ...ask, redirect: "https://evil.test/" }))).status).toBe(400);
  });
  it("«yes» answers the loopback address with a code, binds it to the person's session version, audits without the code", async () => {
    const code = await mint();
    expect(s.codes[0]!.sessionVer).toBe(4);
    expect(s.audits).toContain("auth.app_sign_in_approved");
    expect(JSON.stringify(s.audits)).not.toContain(code);
  });
});

describe("exchange", () => {
  it("a good code gives a device line and a cookie that carries it", async () => {
    const code = await mint();
    const r = await exchange(post({ code, verifier, redirect }, nextIp()));
    expect(r.status).toBe(200);
    expect(s.devices).toHaveLength(1);
    expect(s.started[0]!.opts).toEqual({ device: s.devices[0]!.id });
  });
  it("a wrong verifier, a used code, a moved session version and a suspended person all get the SAME 401 body and no cookie", async () => {
    const bodies: string[] = [];
    const run = async (body: Record<string, unknown>) => {
      const r = await exchange(post(body, nextIp()));
      expect(r.status).toBe(401);
      bodies.push(await r.text());
    };
    await run({ code: await mint(), verifier: crypto.randomBytes(32).toString("base64url"), redirect });
    const used = await mint();
    await exchange(post({ code: used, verifier, redirect }, nextIp()));
    s.started.length = 0;
    s.devices.length = 0;
    await run({ code: used, verifier, redirect });
    const moved = await mint();
    s.users[0]!.sessionVer = 5;
    await run({ code: moved, verifier, redirect });
    s.users[0]!.sessionVer = 4;
    const gone = await mint();
    s.users[0]!.active = false;
    await run({ code: gone, verifier, redirect });
    await run({ code: "x".repeat(43), verifier, redirect: "http://evil.test/callback" });
    expect(new Set(bodies).size).toBe(1);
    expect(s.started).toHaveLength(0);
    expect(s.devices).toHaveLength(0);
  });
  it("a guesser from one address is stopped after twenty tries", async () => {
    const same = "7.7.7.7";
    let last = 0;
    for (let i = 0; i < 22; i++) last = (await exchange(post({ code: "x".repeat(43), verifier, redirect }, same))).status;
    expect(last).toBe(429);
  });
});

describe("renew", () => {
  it("a program's cookie is pushed forward on the SAME device; a browser's is not renewed; nobody signed in gets 401", async () => {
    s.caller = { id: "u1", role: "OWNER", demo: false, deviceId: "d1" };
    expect(((await (await renew()).json()) as { renewed: boolean }).renewed).toBe(true);
    expect(s.started[0]!.opts).toEqual({ device: "d1" });
    s.caller = { id: "u1", role: "OWNER", demo: false };
    expect(((await (await renew()).json()) as { renewed: boolean }).renewed).toBe(false);
    s.caller = null;
    expect((await renew()).status).toBe(401);
  });
});
