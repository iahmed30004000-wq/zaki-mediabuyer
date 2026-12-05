/**
 * T11 · D183, PR 6: the MCP tools take an optional `country`. Additive: without it every tool answers as before (plus `country_unset`); with it only what is shown under that country comes back,
 * and what has no single country is listed apart, never dropped. A run is always recorded, and a rule of `all` is never taken off an agent's list.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleRpc } from "@/core/mcp-rpc";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async () => undefined }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {} }));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({}), dispatchNotification: async () => ({}) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test" }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async () => ({ mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { SERVER_INSTRUCTIONS, TOOLS, type McpCtx } from "@/server/mcp/tools";
import { askedCountry } from "@/server/mcp/country";
import { requestRun } from "@/server/handoffs";

const INFO = { name: "t", version: "1" };
const ctx: McpCtx = { tokenId: "t1", tokenName: "Claude", actor: { type: "agent", id: "mcp:Claude" }, actorKey: "claude" };
let n = 0;
const call = async (name: string, args: unknown) => {
  const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, TOOLS, ctx, INFO)).body as { result: { content: { text: string }[]; structuredContent?: any; isError?: boolean } };
  return { text: r.result.content[0]!.text, data: r.result.structuredContent, isError: !!r.result.isError };
};
const owner = { type: "user" as const, id: "u1" };
const keys = (rows: { key?: string; workflowKey?: string | null; job?: string | null }[]) => rows.map((r) => r.key ?? r.workflowKey ?? r.job).sort();

const JOBS: [string, string[]][] = [["j-sy", ["SY"]], ["j-jo", ["JO"]], ["j-all", ["all"]], ["j-none", []], ["j-two", ["SY", "all"]]];

describe("the MCP tools and the country", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    for (const [key, countries] of JOBS) await h.db.workflow.create({ data: jobRow(key, ["a"], { countries }) });
    for (const [key] of JOBS) await requestRun(key, owner);
    for (const [key] of JOBS) await h.db.approval.create({ data: { title: `طلب ${key}`, why: "x", workflowKey: key, status: "pending", urgency: "orange" } });
    await h.db.approval.create({ data: { title: "بلا مهمة", why: "x", workflowKey: null, status: "pending", urgency: "orange" } });
    for (const [scope, key] of [["all", "r-all"], ["country:SY", "r-sy"], ["country:JO", "r-jo"], ["j-jo", "r-task-jo"], ["j-none", "r-task-none"]] as const) {
      await h.db.sentenceRule.create({ data: { key, kind: "ban", segs: [], scope, enabled: true } });
    }
    for (const [title, countries] of [["t-sy", ["SY"]], ["t-all", ["all"]], ["t-none", []], ["t-two", ["SY", "all"]]] as const) await h.db.task.create({ data: { title, countries: [...countries] } });
  });

  it("get_jobs: without a country it is every job (plus where each is); with one, only that country's; the unplaced are listed apart", async () => {
    const all = await call("get_jobs", { all: true });
    expect(keys(all.data.jobs)).toEqual(["j-all", "j-jo", "j-none", "j-sy", "j-two"]);
    expect(all.data.jobs.find((j: any) => j.key === "j-sy").country).toBe("SY");
    expect(all.data.jobs.find((j: any) => j.key === "j-all").country).toBe("all");
    expect(all.data.jobs.find((j: any) => j.key === "j-none").country).toBeNull();
    expect(keys(all.data.country_unset)).toEqual(["j-none", "j-two"]);

    const sy = await call("get_jobs", { all: true, country: "sy" });
    expect(keys(sy.data.jobs)).toEqual(["j-sy"]);
    expect(sy.data.country_unset.map((u: any) => [u.key, u.why])).toEqual([["j-none", "empty"], ["j-two", "many"]]);
    expect((await call("get_jobs", { all: true, country: "all" })).data.jobs.map((j: any) => j.key)).toEqual(["j-all"]);
    expect(keys((await call("get_jobs", { all: true, country: "JO" })).data.jobs)).toEqual(["j-jo"]);
  });

  it("a country that is not a country is refused with a sentence, nothing is guessed", async () => {
    const r = await call("get_jobs", { all: true, country: "Syria" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("SY");
    expect(askedCountry("")).toEqual({ ok: true, choice: null });
    expect(askedCountry("jo")).toEqual({ ok: true, choice: "JO" });
    expect(askedCountry("ALL")).toEqual({ ok: true, choice: "all" });
  });

  it("get_handoffs and get_approvals take their country from their task; one with no task is never hidden", async () => {
    const hand = await call("get_handoffs", { country: "SY" });
    expect(keys(hand.data.handoffs)).toEqual(["j-sy"]);
    expect(keys(hand.data.country_unset)).toEqual(["j-none", "j-two"]);
    expect(keys((await call("get_handoffs", {})).data.handoffs)).toHaveLength(5);

    const ap = await call("get_approvals", { country: "SY" });
    expect(ap.data.approvals.map((a: any) => a.title).sort()).toEqual(["بلا مهمة", "طلب j-sy"]);
    expect(ap.data.country_unset.map((a: any) => a.job).sort()).toEqual(["j-none", "j-two"]);
    expect(ap.data.approvals.map((a: any) => a.title)).not.toContain("طلب j-jo");
    expect((await call("get_approvals", {})).data.approvals).toHaveLength(6);
    expect((await call("get_approvals", { country: "all" })).data.approvals.map((a: any) => a.title).sort()).toEqual(["بلا مهمة", "طلب j-all"]);
  });

  it("get_rules: every `all` rule always applies, a country adds its own and its tasks', a task with no country is listed apart", async () => {
    const none = await call("get_rules", {});
    expect(none.data.sentences).toHaveLength(5);
    const sy = await call("get_rules", { country: "SY" });
    expect(sy.data.sentences.map((r: any) => r.scope)).toEqual(["all", "country:SY"]);
    const jo = await call("get_rules", { country: "JO" });
    expect(jo.data.sentences.map((r: any) => r.scope)).toEqual(["all", "country:JO", "j-jo"]);
    expect((await call("get_rules", { country: "all" })).data.sentences.map((r: any) => r.scope)).toEqual(["all"]);
    for (const c of ["SY", "JO", "all", "LB"]) expect((await call("get_rules", { country: c })).data.sentences.map((r: any) => r.scope)).toContain("all");
    expect(sy.data.country_unset.map((r: any) => r.scope)).toEqual(["j-none"]);
  });

  it("list_tasks: one country, «عام», or all; old tasks with none or two are counted apart and untouched", async () => {
    const sy = await call("list_tasks", { country: "SY" });
    expect(sy.data.tasks.map((t: any) => t.title)).toEqual(["t-sy"]);
    expect(sy.data.country_unset.map((t: any) => [t.title, t.why]).sort()).toEqual([["t-none", "empty"], ["t-two", "many"]]);
    expect((await call("list_tasks", { country: "all" })).data.tasks.map((t: any) => t.title)).toEqual(["t-all"]);
    expect((await call("list_tasks", {})).data.tasks).toHaveLength(4);
    // the old tasks were not changed by looking
    const rows = (h.db.task as unknown as { rows: any[] }).rows;
    expect(rows.find((t) => t.title === "t-two").countries).toEqual(["SY", "all"]);
    expect(rows.find((t) => t.title === "t-none").countries).toEqual([]);
  });

  it("log_run: records the run whatever country is said, says where the task is, and warns on a mismatch or a task with no country", async () => {
    const ok = await call("log_run", { job: "j-sy", ref: "r1", status: "running", country: "SY" });
    expect(ok.isError).toBe(false);
    expect(ok.data.country).toEqual({ task: "SY", unset: false, asked: "SY" });
    const wrong = await call("log_run", { job: "j-sy", ref: "r2", status: "running", country: "JO" });
    expect(wrong.isError).toBe(false);
    expect(wrong.data.country).toMatchObject({ task: "SY", mismatch: true });
    expect(wrong.text).toContain("⚠️");
    const none = await call("log_run", { job: "j-none", ref: "r3", status: "running" });
    expect(none.data.country).toMatchObject({ task: null, unset: true });
    const silent = await call("log_run", { job: "j-all", ref: "r4", status: "running" });
    expect(silent.data.country).toEqual({ task: "all", unset: false });
    const garbage = await call("log_run", { job: "j-sy", ref: "r5", status: "running", country: "nowhere" });
    expect(garbage.isError).toBe(false);
    expect(garbage.data.country.mismatch).toBe(true);
    // every one of them was recorded
    expect((h.db.workflowRun as unknown as { rows: any[] }).rows.map((r) => r.ref).filter((r: string) => /^r\d$/.test(r)).sort()).toEqual(["r1", "r2", "r3", "r4", "r5"]);
  });

  it("the instructions tell the agent about `country` and `country_unset`", () => {
    expect(SERVER_INSTRUCTIONS).toContain("country_unset");
    expect(SERVER_INSTRUCTIONS).toContain("country");
  });
});
