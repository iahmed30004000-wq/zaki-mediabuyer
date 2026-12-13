/**
 * AUDIT A16 (D127): the site asks the Claude routine to run a task. One run is sent once (a second pass or a second press sends nothing), a task that is off is
 * never sent, only a 429 or a 5xx is tried again, a refusal breaks the run with its reason, an answer that never came is not retried, the token goes to one
 * address only, and the clock switch changes exactly the tasks it says.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ jobs: [] as Row[], handoffs: [] as Row[], fires: [] as Row[], logs: [] as Row[], settings: {} as Record<string, unknown>, events: [] as Row[], notices: [] as Row[] }));

vi.mock("@/server/db", () => {
  const match = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([k, v]) => {
      if (k === "OR") return (v as Row[]).some((w) => match(row, w));
      if (v && typeof v === "object" && !(v instanceof Date)) {
        if ("in" in v) return (v as { in: unknown[] }).in.includes(row[k]);
        if ("gte" in v) return !!row[k] && row[k] >= (v as { gte: Date }).gte;
        return true;
      }
      return row[k] === v;
    });
  return {
    db: {
      handoff: {
        findMany: async ({ where }: Row) => s.handoffs.filter((h) => match(h, where)),
        updateMany: async ({ where, data }: Row) => ({ count: s.handoffs.filter((h) => match(h, where)).map((h) => Object.assign(h, data)).length }),
      },
      workflow: {
        findUnique: async ({ where }: Row) => s.jobs.find((j) => j.key === where.key) ?? null,
        findMany: async ({ where }: Row = {}) => s.jobs.filter((j) => !where || match(j, where)),
        updateMany: async ({ where, data }: Row) => ({ count: s.jobs.filter((j) => match(j, where)).map((j) => Object.assign(j, data)).length }),
      },
      // a waiting run only takes a new line (never a status): kept in the same list the other writes are
      workflowRun: { findUnique: async () => ({ id: "run1", trigger: "schedule", scheduledFor: new Date("2026-11-30T12:00:00Z") }), updateMany: async ({ data }: Row) => (s.logs.push(data), { count: 1 }) },
      routineFire: {
        findUnique: async ({ where }: Row) => s.fires.find((f) => f.jobKey === where.jobKey_runRef.jobKey && f.runRef === where.jobKey_runRef.runRef) ?? null,
        findMany: async () => [...s.fires],
        count: async ({ where }: Row) => s.fires.filter((f) => match(f, where)).length,
        create: async ({ data }: Row) => {
          if (s.fires.some((f) => f.jobKey === data.jobKey && f.runRef === data.runRef)) throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" });
          const row = { id: `f${s.fires.length}`, updatedAt: new Date(NOW), createdAt: new Date(NOW), sentAt: null, nextTryAt: null, ...data };
          s.fires.push(row);
          return row;
        },
        upsert: async ({ where, create, update }: Row) => {
          const had = s.fires.find((f) => f.jobKey === where.jobKey_runRef.jobKey && f.runRef === where.jobKey_runRef.runRef);
          if (had) return Object.assign(had, update);
          s.fires.push({ id: `f${s.fires.length}`, updatedAt: new Date(NOW), sentAt: null, ...create });
        },
        update: async ({ where, data }: Row) => Object.assign(s.fires.find((f) => f.jobKey === where.jobKey_runRef.jobKey && f.runRef === where.jobKey_runRef.runRef)!, data),
        updateMany: async ({ where, data }: Row) => ({ count: s.fires.filter((f) => match(f, where)).map((f) => Object.assign(f, data)).length }),
      },
    },
  };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/notify", () => ({ createNotification: async (n: Row) => (s.notices.some((x) => x.key === n.key) ? { id: "n", created: false } : (s.notices.push(n), { id: "n", created: true })) }));
vi.mock("@/server/events", () => ({ emit: async (e: Row) => void s.events.push(e) }));
vi.mock("@/server/workflows", () => ({ logRun: async (c: Row) => (s.logs.push(c), { run: { id: "run1" } }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => s.settings[k] ?? { on: false, since: null, switched: [] }, setSetting: async (k: string, v: unknown) => void (s.settings[k] = v) }));

import { isFireUrl, readAnswer, readCap, underLimits } from "@/core/routine";
import { fireRoutine } from "@/adapters/routine";
import { dispatchRoutine, setClock } from "@/server/routine";

const NOW = "2026-11-30T12:00:30Z";
const now = new Date(NOW);
const URL_OK = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGH/fire";

interface Sent {
  url: string;
  headers: Headers;
  body: string;
  redirect: RequestRedirect | undefined;
}
function claude(answer: () => Response = () => new Response(JSON.stringify({ type: "routine_fire", claude_code_session_id: "s", claude_code_session_url: "https://claude.ai/code/session_1" }))) {
  const sent: Sent[] = [];
  const f = (async (url: string, init: RequestInit) => {
    sent.push({ url, headers: new Headers(init.headers), body: String(init.body), redirect: init.redirect });
    return answer();
  }) as unknown as typeof fetch;
  return { options: { url: URL_OK, token: "key-example", fetch: f }, sent };
}
const job = (key: string, over: Row = {}): Row => ({ key, name: key, enabled: true, archivedAt: null, permission: "green", notifyOn: [], assigneeKey: "claude", wake: "self", recipe: null, ...over });
const asked = (id: string, key: string, over: Row = {}): Row => ({ id, workflowKey: key, runRef: `slot-${id}`, status: "open", assignee: "claude", kind: "manual_run", createdBy: "system:watchdog", createdAt: new Date("2026-11-30T12:00:00Z"), expiresAt: new Date("2026-11-30T12:15:00Z"), scheduledFor: new Date("2026-11-30T12:00:00Z"), ...over });
const run = (c: ReturnType<typeof claude>, handoffId?: string) => dispatchRoutine(now, { options: c.options, ...(handoffId ? { handoffId } : {}) });

beforeEach(() => {
  Object.assign(s, { jobs: [job("a")], handoffs: [asked("h1", "a")], fires: [], logs: [], events: [], notices: [], settings: { "routine.claude": { on: true, since: "2026-11-30T11:00:00Z", switched: [] } } });
});

describe("v7 · 4-A: a task that needs the laptop's browser is never sent", () => {
  it("nothing is fired for it (the routine has no browser), the note says why, and a task that never said is sent as always", async () => {
    s.jobs = [job("a", { needs: "laptop_browser" }), job("b")];
    s.handoffs = [asked("h1", "a"), asked("h2", "b")];
    s.settings["agents.has"] = {};
    const c = claude();
    expect(await run(c, "h1")).toMatchObject({ sent: 0, note: expect.stringContaining("اللابتوب") });
    expect(c.sent).toHaveLength(0);
    expect(s.fires).toHaveLength(0);
    expect(await run(c, "h2")).toMatchObject({ sent: 1 });
    expect(c.sent).toHaveLength(1);
  });
  it("when the task's own doer is the one with the laptop's browser it is not held back by this rule", async () => {
    s.jobs = [job("a", { needs: "laptop_browser" })];
    s.settings["agents.has"] = { claude: ["laptop_browser"] };
    const c = claude();
    expect(await run(c)).toMatchObject({ sent: 1 });
  });
});

describe("one run, one fire", () => {
  it("sends the identifiers to the routine, with the documented headers, to that address only", async () => {
    const c = claude();
    expect(await run(c)).toMatchObject({ sent: 1 });
    expect(c.sent).toHaveLength(1);
    const x = c.sent[0]!;
    expect(x.url).toBe(URL_OK);
    expect(x.headers.get("authorization")).toBe("Bearer key-example");
    expect(x.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(x.headers.get("anthropic-beta")).toBe("experimental-cc-routine-2026-04-01");
    expect(x.redirect).toBe("error");
    expect(JSON.parse(x.body)).toEqual({ text: "task=a\nrun=slot-h1\nhandoff=h1\nscheduled_for=2026-11-30T12:00:00.000Z\ntrigger=schedule" });
    expect(s.fires[0]).toMatchObject({ status: "sent", sessionUrl: "https://claude.ai/code/session_1" });
    expect(JSON.stringify([s.fires, s.logs])).not.toContain("key-example");
  });

  it("NEGATIVE: the same slot twice — two passes, then a press — is ONE fire", async () => {
    const c = claude();
    await run(c);
    await run(c);
    const again = await run(c, "h1");
    expect(c.sent).toHaveLength(1);
    expect(again.note).toContain("من قبل");
    const both = claude();
    s.fires = [];
    await Promise.all([run(both), run(both)]);
    expect(both.sent).toHaveLength(1);
  });

  it("NEGATIVE: a task that is off, put away or black is never fired — not even by a press", async () => {
    for (const over of [{ enabled: false }, { archivedAt: now }, { permission: "black" }]) {
      s.jobs = [job("a", over)];
      s.fires = [];
      const c = claude();
      await run(c);
      await run(c, "h1");
      expect(c.sent, JSON.stringify(over)).toEqual([]);
    }
  });

  it("nothing fires for a request an agent made, one already taken or ran out, or another doer", async () => {
    for (const over of [{ createdBy: "agent:mcp:Claude" }, { status: "claimed" }, { expiresAt: new Date("2026-11-30T11:59:00Z") }, { assignee: "muse" }, { kind: "needs_input" }]) {
      s.handoffs = [asked("h1", "a", over)];
      const c = claude();
      await run(c);
      expect(c.sent, JSON.stringify(over)).toEqual([]);
    }
  });

  it("with the switch off the clock fires nothing, but a press still does; a request from before the switch is not fired", async () => {
    s.settings = {};
    const c = claude();
    await run(c);
    expect(c.sent).toEqual([]);
    await run(c, "h1");
    expect(c.sent).toHaveLength(1);
    s.fires = [];
    s.settings = { "routine.claude": { on: true, since: "2026-11-30T12:00:10Z", switched: [] } };
    const late = claude();
    await run(late);
    expect(late.sent).toEqual([]);
  });

  it("unlinked: nothing is read or sent", async () => {
    expect(await dispatchRoutine(now, { options: null })).toMatchObject({ linked: false, sent: 0 });
  });
});

describe("what comes back", () => {
  it("a 5xx is tried again later, not at once — and succeeds on the second try", async () => {
    let n = 0;
    const c = claude(() => (n++ === 0 ? new Response("{}", { status: 503 }) : new Response("{}")));
    await run(c);
    expect(s.fires[0]).toMatchObject({ status: "retry", attempts: 1 });
    await run(c);
    expect(c.sent).toHaveLength(1);
    await dispatchRoutine(new Date(now.getTime() + 90_000), { options: c.options });
    expect(c.sent).toHaveLength(2);
    expect(s.fires[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("a refusal (401) is a cut connection, not a broken run: ONE alarm, sending pauses, the request keeps its place (v7 · 3-A)", async () => {
    const c = claude(() => new Response("{}", { status: 401 }));
    await run(c);
    await run(c);
    // sent once, then paused: nothing is tried over and over
    expect(c.sent).toHaveLength(1);
    // the run is NOT failed and the request is NOT closed: both wait
    expect(s.logs.some((l) => l.status === "failed")).toBe(false);
    expect(s.handoffs[0]).toMatchObject({ status: "open" });
    expect(s.events).toHaveLength(0);
    expect(s.fires[0]).toMatchObject({ status: "retry", httpStatus: 401 });
    // ONE alarm, with the link to the fix
    expect(s.notices).toHaveLength(1);
    expect(s.notices[0]).toMatchObject({ kind: "routine.cut", href: "/settings/connections", audience: "owner" });
    expect(s.settings["routine.cut"]).toMatchObject({ status: 401 });
    expect(JSON.stringify([s.settings, s.notices, s.fires])).not.toContain("key-example");
  });

  it("a NEW key repairs it by itself: the paused request is sent, the alarm is not raised twice", async () => {
    await run(claude(() => new Response("{}", { status: 401 })));
    const other = claude();
    other.options.token = "other-key-example";
    expect(await run(other)).toMatchObject({ sent: 1 });
    expect(other.sent).toHaveLength(1);
    expect(s.settings["routine.cut"]).toBeNull();
    expect(s.fires[0]).toMatchObject({ status: "sent", attempts: 2 });
    expect(s.notices).toHaveLength(1);
  });

  it("the owner's «جرّبه مرة تانية» clears the cut for the same address and key", async () => {
    const bad = claude(() => new Response("{}", { status: 403 }));
    await run(bad);
    const { clearCut } = await import("@/server/routine");
    expect(await clearCut("owner1")).toBe(true);
    expect(await clearCut("owner1")).toBe(false);
    const good = claude();
    expect(await run(good)).toMatchObject({ sent: 1 });
  });

  it("a limit (429 past the tries) or a server trouble is NOT a cut connection: it still breaks the run with its reason", async () => {
    const c = claude(() => new Response("{}", { status: 500 }));
    s.fires = [{ id: "f0", target: "claude", jobKey: "a", runRef: "slot-h1", handoffId: "h1", status: "retry", attempts: 3, nextTryAt: null }];
    await run(c);
    expect(s.logs.at(-1)).toMatchObject({ status: "failed" });
    expect(s.handoffs[0]).toMatchObject({ status: "cancelled" });
    expect(s.settings["routine.cut"]).toBeUndefined();
    expect(s.notices).toHaveLength(0);
  });

  it("NEGATIVE: an answer that never came is not retried", async () => {
    const c = claude(() => {
      throw new Error("timeout");
    });
    await run(c);
    await dispatchRoutine(new Date(now.getTime() + 600_000 - 1), { options: c.options });
    expect(c.sent).toHaveLength(1);
    expect(s.fires[0]).toMatchObject({ status: "unknown" });
  });

  it("the hourly limit and the owner's daily cap hold the run and say why", async () => {
    s.fires = Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, target: "claude", jobKey: "z", runRef: `${i}`, status: "sent", sentAt: new Date(now.getTime() - 60_000) }));
    const c = claude();
    expect((await run(c)).note).toContain("حد الساعة");
    expect(c.sent).toEqual([]);
    expect(underLimits({ lastHour: 0, today: 40, dailyCap: 40 })).toMatchObject({ ok: false });
    expect(underLimits({ lastHour: 29, today: 500, dailyCap: null })).toEqual({ ok: true });
    expect([readCap("40"), readCap(""), readCap("0"), readCap("abc")]).toEqual([40, null, null, null]);
  });

  it("how each answer is read", () => {
    expect(readAnswer(429, null, "120", 1)).toMatchObject({ kind: "retry", afterS: 120 });
    expect(readAnswer(500, null, null, 3)).toMatchObject({ kind: "retry", afterS: 240 });
    expect(readAnswer(500, null, null, 4)).toMatchObject({ kind: "failed" });
    for (const st of [400, 401, 403, 404]) expect(readAnswer(st, null, null, 1).kind, String(st)).toBe("failed");
    expect(readAnswer(200, { claude_code_session_url: "https://evil.example/x" }, null, 1)).toEqual({ kind: "sent", sessionUrl: null });
  });

  it("NEGATIVE: the token is sent to Claude's fire address and nowhere else", async () => {
    for (const bad of ["https://evil.example/v1/claude_code/routines/trig_01ABCDEFGH/fire", "http://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGH/fire", "https://api.anthropic.com.evil.example/v1/claude_code/routines/trig_01ABCDEFGH/fire", "https://api.anthropic.com/v1/messages"]) {
      expect(isFireUrl(bad), bad).toBe(false);
      const c = claude();
      expect((await fireRoutine({ ...c.options, url: bad }, "x", 1)).kind).toBe("failed");
      expect(c.sent).toEqual([]);
    }
  });
});

describe("the clock switch", () => {
  it("takes over exactly the agent's self-woken tasks, and gives exactly those back", async () => {
    process.env.CLAUDE_ROUTINE_URL = URL_OK;
    process.env.CLAUDE_ROUTINE_TOKEN = "key-example";
    s.settings = {};
    s.jobs = [job("a"), job("mine-already", { wake: "site" }), job("m", { assigneeKey: "muse" }), job("r", { recipe: "x" })];
    expect(await setClock("claude", true, "u", now)).toEqual({ switched: 1 });
    expect(s.jobs.map((j) => j.wake)).toEqual(["site", "site", "self", "self"]);
    expect(await setClock("claude", false, "u", now)).toEqual({ switched: 1 });
    expect(s.jobs.map((j) => j.wake)).toEqual(["self", "site", "self", "self"]);
    delete process.env.CLAUDE_ROUTINE_URL;
    delete process.env.CLAUDE_ROUTINE_TOKEN;
  });

  it("NEGATIVE: Claude's switch does not turn on with nothing linked", async () => {
    s.settings = {};
    await expect(setClock("claude", true, "u", now)).rejects.toThrow("الصق");
    expect(s.jobs[0]!.wake).toBe("self");
  });
});
