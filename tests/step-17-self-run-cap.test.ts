/** Step 17 (rest) · the owner's number for jobs that run by themselves: the pure part and its door. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATHS, SELF_RUN_CAP_MAX, SELF_RUN_CAP_MIN, SELF_RUN_TOKEN_CAP, asksFirst, buildCard, checkSelfRunCap, estimateDailyTokens, selfRunCapOf } from "@/core/job-card";

const h = vi.hoisted(() => ({ role: "OWNER" as string, demo: false, saved: [] as unknown[] }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async (cap: string) => {
      const { can } = await import("@/core/roles");
      if (!can(h.role as never, cap as never)) throw new actual.HttpError(403, "ممنوع");
      return { id: "u1", role: h.role, demo: h.demo };
    },
  };
});
vi.mock("@/server/self-run-cap", async () => {
  const actual = await vi.importActual<typeof import("@/server/self-run-cap")>("@/server/self-run-cap");
  return { ...actual, loadSelfRunCap: async () => 30_000, saveSelfRunCap: async (n: number) => (h.saved.push(n), n) };
});
import { GET, PUT } from "@/app/api/assistant/self-run-cap/route";

const put = (body: unknown) => PUT(new Request("http://x/api/assistant/self-run-cap", { method: "PUT", body: JSON.stringify(body) }));
beforeEach(() => {
  h.role = "OWNER";
  h.demo = false;
  h.saved = [];
});

describe("the cap on jobs that run by themselves", () => {
  it("reads only a whole number inside the walls; anything else is the safe start", () => {
    expect(selfRunCapOf(50_000)).toBe(50_000);
    for (const bad of [null, undefined, "50000", NaN, Infinity, 2.5, 0, -5, SELF_RUN_CAP_MIN - 1, SELF_RUN_CAP_MAX + 1, {}]) expect(selfRunCapOf(bad)).toBe(SELF_RUN_TOKEN_CAP);
    expect(checkSelfRunCap(SELF_RUN_CAP_MIN).ok).toBe(true);
    expect(checkSelfRunCap(SELF_RUN_CAP_MAX).ok).toBe(true);
    for (const bad of ["5000", NaN, 1.5, SELF_RUN_CAP_MAX + 1, SELF_RUN_CAP_MIN - 1]) expect(checkSelfRunCap(bad).ok).toBe(false);
  });
  it("a job asks first above the cap and not below it; with no number it is today's", () => {
    const daily = estimateDailyTokens("job_draft", "repeat");
    expect(asksFirst("job_draft", "repeat")).toBe(daily > SELF_RUN_TOKEN_CAP);
    // the highest number the owner can type still asks for the densest repeating job: no number switches the question off
    expect(daily).toBeGreaterThan(SELF_RUN_CAP_MAX);
    expect(asksFirst("job_draft", "repeat", SELF_RUN_CAP_MAX)).toBe(true);
    // a cap above the daily cost is honoured for a lighter path
    const light = estimateDailyTokens("show_numbers", "repeat");
    expect(asksFirst("show_numbers", "repeat", Math.max(SELF_RUN_CAP_MIN, light))).toBe(false);
    expect(asksFirst("job_draft", "none", SELF_RUN_CAP_MIN)).toBe(false);
    // a garbage cap never loosens: it is read as the safe start
    expect(asksFirst("job_draft", "repeat", NaN)).toBe(daily > SELF_RUN_TOKEN_CAP);
    expect(PATHS.job_draft.tokens).toBeGreaterThan(0);
  });
  it("the card carries the cap it was built with", () => {
    const plan = { asked: "كل ساعة", understood: "مهمة بتتكرر", effect: "changes" as const, options: [{ path: "job_draft" as const, why: "بتتكرر" }], chosen: "job_draft" as const, repeat: "repeat" as const };
    const daily = estimateDailyTokens("job_draft", "repeat");
    expect(buildCard(plan, SELF_RUN_CAP_MAX).asksFirst).toBe(true);
    expect(buildCard(plan, SELF_RUN_CAP_MIN).asksFirst).toBe(true);
  });
});

describe("its door", () => {
  it("only the owner reads and writes; a bad number is a 400; the demo writes nothing", async () => {
    expect(await (await GET()).json()).toEqual({ cap: 30_000 });
    expect((await put({ cap: 40_000 })).status).toBe(200);
    expect(h.saved).toEqual([40_000]);
    expect((await put({ cap: "x" })).status).toBe(400);
    expect((await put({ cap: 40_000, extra: 1 })).status).toBe(400);
    h.demo = true;
    expect((await put({ cap: 40_000 })).status).toBe(200);
    expect(h.saved).toEqual([40_000]);
    h.demo = false;
    h.role = "VIEWER";
    expect((await put({ cap: 40_000 })).status).toBe(403);
    expect((await GET()).status).toBe(403);
  });
});

describe("the server half reads safely and logs the save", () => {
  it("a stored garbage value is the safe start, a failed read is the strictest number, a save writes its audit row", async () => {
    vi.resetModules();
    const audit: unknown[] = [];
    let stored: unknown = "50000";
    let fail = false;
    vi.doMock("@/server/self-run-cap", async (orig) => orig());
    vi.doMock("@/server/settings", () => ({
      getSetting: async () => {
        if (fail) throw new Error("db down");
        return stored;
      },
      mutateSetting: async (_k: string, fn: (c: unknown, tx: unknown) => Promise<{ value: unknown; result: number }>) => {
        const r = await fn(stored, { auditLog: { create: async (a: unknown) => audit.push(a) } });
        stored = r.value;
        return { result: r.result };
      },
    }));
    const real = await vi.importActual<typeof import("@/server/self-run-cap")>("@/server/self-run-cap");
    expect(await real.loadSelfRunCap()).toBe(SELF_RUN_TOKEN_CAP);
    fail = true;
    expect(await real.loadSelfRunCap()).toBe(SELF_RUN_CAP_MIN);
    fail = false;
    expect(await real.saveSelfRunCap(40_000, "owner1")).toBe(40_000);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ data: { actorId: "owner1", action: "assistant.selfRunCap", before: SELF_RUN_TOKEN_CAP, after: 40_000 } });
    await expect(real.saveSelfRunCap(5, "owner1")).rejects.toThrow();
    expect(await real.loadSelfRunCap()).toBe(40_000);
  });
});

describe("the assistant's tool really reads the owner's number", () => {
  it("plan_job builds its card with the saved cap (a repeating job only; a one-off needs none)", () => {
    const src = readFileSync("src/server/assistant/tools.ts", "utf8");
    expect(src).toMatch(/buildCard\(plan, p\.repeat === "none" \? undefined : await loadSelfRunCap\(\)\)/);
  });
});
