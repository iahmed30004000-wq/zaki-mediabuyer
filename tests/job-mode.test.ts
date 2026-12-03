/**
 * T4 · D145 — «عارض / منفّذ», and «جرّب»: the try-run does the REAL READS, shows every write as «هاد اللي كان رح ينعمل» without doing it, is not a run (no run row, no counter, no notice, nothing queued, nothing sent),
 * and is the only thing that opens the door to «منفّذ» — for these very steps.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEEDS_TRY, TRY_FAILED, TRY_OLD, canSwitchTo, effectiveWake, modeOf, normalizeReport, tryPassed, trySummary, type TryStep } from "@/core/job-mode";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));

import { tryJob, TRY_READ } from "@/server/try-run";
import { ModeRefused, setJobMode } from "@/server/job-mode";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;

describe("the rules (pure)", () => {
  it("every job is a viewer until it is told otherwise; an executor job is woken by the site", () => {
    expect(modeOf(undefined)).toBe("viewer");
    expect(modeOf("executor")).toBe("executor");
    expect(modeOf("garbage")).toBe("viewer");
    expect(effectiveWake("self", "executor")).toBe("site");
    expect(effectiveWake("self", "viewer")).toBe("self");
    expect(effectiveWake("site_run", "executor")).toBe("site_run");
    expect(effectiveWake("site", "viewer")).toBe("site");
  });
  it("«منفّذ» needs a passed try of the SAME version; «عارض» is always allowed", () => {
    expect(canSwitchTo("viewer", { tryOk: null, tryVersion: null, version: 3 })).toEqual({ ok: true });
    expect(canSwitchTo("executor", { tryOk: null, tryVersion: null, version: 3 })).toEqual({ ok: false, why: NEEDS_TRY });
    expect(NEEDS_TRY).toBe("جرّبها مرة بنجاح قبل");
    expect(canSwitchTo("executor", { tryOk: true, tryVersion: 2, version: 3 })).toEqual({ ok: false, why: TRY_OLD });
    expect(canSwitchTo("executor", { tryOk: false, tryVersion: 3, version: 3 })).toEqual({ ok: false, why: TRY_FAILED });
    expect(canSwitchTo("executor", { tryOk: true, tryVersion: 3, version: 3 })).toEqual({ ok: true });
  });
  it("a try passes when nothing failed or lacks a key, and something was tried", () => {
    const st = (kind: TryStep["kind"]): TryStep => ({ id: kind, label: kind, kind, note: "x", doer: "الموقع" });
    expect(tryPassed([])).toBe(false);
    expect(tryPassed([st("read"), st("would"), st("queue"), st("approval"), st("after")])).toBe(true);
    expect(tryPassed([st("read"), st("failed")])).toBe(false);
    expect(tryPassed([st("missing")])).toBe(false);
    expect(trySummary([st("read"), st("would")])).toBe("نجحت التجربة: 1 قراءة نجحت · 1 كتابة ما انعملت");
    expect(normalizeReport([{ id: "a", label: "x", kind: "nope", note: "n" }])[0]!.kind).toBe("after");
    expect(normalizeReport("no")).toEqual([]);
  });
  it("only the reading adapters can ever be called by a try-run", () => {
    for (const writer of ["notify", "rows", "save", "post", "msg", "act"]) expect(TRY_READ.has(writer)).toBe(false);
    for (const reader of ["calc", "compare", "read", "watch", "filter", "count"]) expect(TRY_READ.has(reader)).toBe(true);
  });
});

const node = (id: string, label: string, extra: Record<string, unknown> = {}) => ({ id, type: "step", label, permission: "green", executor: "system", assignee: "site", ...extra });
function graphOf(nodes: Record<string, unknown>[]) {
  const all = [{ id: "start", type: "trigger", label: "بداية" }, ...nodes];
  return { nodes: all, edges: all.slice(1).map((n, i) => ({ from: all[i]!.id, to: (n as { id: string }).id })) };
}
const user = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-02T10:00:00Z");

let calls: string[];
let fetches: { url: string; method: string }[];
const deps = () => ({
  exec: {
    cfg: { allow: [], n8nSecret: null, n8nBase: null } as never,
    now: () => NOW,
    resolve: async () => ["93.184.216.34"],
    fetch: (async (url: unknown, init?: RequestInit) => {
      fetches.push({ url: String(url), method: init?.method ?? "GET" });
      throw new Error("a try-run must not reach the network in this test");
    }) as unknown as typeof fetch,
  },
  adapters: {
    calc: { run: async () => (calls.push("calc"), { ok: true as const, note: "الصرف اليوم: 12.5" }) },
    compare: { run: async () => (calls.push("compare"), { ok: true as const, note: "أعلى من مبارح" }) },
    // every writer is a trap: calling any of them fails the test
    notify: { run: async () => (calls.push("notify"), { ok: true as const, note: "انبعت" }) },
    post: { run: async () => (calls.push("post"), { ok: true as const, note: "اننشر" }) },
  },
});

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  calls = [];
  fetches = [];
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  delete process.env.OMS_BASE_URL;
  delete process.env.OMS_TOKEN;
});

async function addJob(key: string, nodes: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  return h.db.workflow.create({ data: { key, name: `مهمة ${key}`, graph: graphOf(nodes), assigneeKey: "claude", ...extra } });
}

describe("«جرّب»: real reads, writes shown, nothing outbound", () => {
  it("reads really run; a notice is only shown; a step for Claude is only listed — and nothing at all is written outside the job's own report", async () => {
    await addJob("j1", [
      node("a", "احسب الصرف", { piece: "calc", slots: { metric: "spend" } }),
      node("b", "قارن مع مبارح", { piece: "compare", slots: { with: "مبارح" } }),
      node("c", "نبّهني برنّة", { piece: "notify", slots: { how: "برنّة" } }),
      node("d", "اكتب تقرير قصير", { piece: "write", slots: { kind: "تقرير قصير" }, executor: "agent", assignee: "claude" }),
      node("e", "بعد ما يرجع Claude: احسب", { piece: "calc", slots: { metric: "spend" } }),
    ]);
    const r = await tryJob("j1", user, deps() as never);
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["a", "read"], ["b", "read"], ["c", "would"], ["d", "queue"], ["e", "after"]]);
    expect(r.steps[2]!.note).toContain("هاد اللي كان رح ينعمل");
    expect(r.steps[3]!.note).toContain("كان رح يروح لـ");
    expect(r.ok).toBe(true);
    // zero outbound: only the two readers were called, no writer, no network
    expect(calls).toEqual(["calc", "compare"]);
    expect(fetches).toEqual([]);
    // not a run: no run row, no notice, no request in the queue, no approval
    expect(rows("workflowRun")).toHaveLength(0);
    expect(rows("notification")).toHaveLength(0);
    expect(rows("handoff")).toHaveLength(0);
    expect(rows("approval")).toHaveLength(0);
    // what is kept is on the job
    const wf = rows("workflow")[0]!;
    expect(wf).toMatchObject({ tryOk: true, tryVersion: 1, mode: "viewer" });
    expect(wf.tryAt).toEqual(NOW);
    expect(wf.tryReport).toHaveLength(5);
  });

  it("a key that is not saved is «ناقص مفتاح …», and the try does not pass", async () => {
    await addJob("j2", [node("a", "اقرا طلبات اليوم", { piece: "read", slots: { sys: "orders", what: "طلبات اليوم" } })]);
    const r = await tryJob("j2", user, deps() as never);
    expect(r.steps[0]).toMatchObject({ kind: "missing" });
    expect(r.steps[0]!.note).toContain("ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS");
    expect(r.ok).toBe(false);
    expect(rows("workflow")[0]).toMatchObject({ tryOk: false });
  });

  it("a read that fails is «فشلت» with its reason; an approval step says where it stops", async () => {
    await addJob("j3", [node("a", "احسب", { piece: "calc", slots: { metric: "spend" } }), node("b", "موافقتك", { piece: "approve", type: "approval", slots: { text: "التكبير" }, executor: "person", assignee: "owner" })]);
    const d = deps();
    d.adapters.calc = { run: async () => ({ ok: false as never, error: "ما في أرقام" }) as never };
    const r = await tryJob("j3", user, d as never);
    expect(r.steps.map((s) => s.kind)).toEqual(["failed", "approval"]);
    expect(r.ok).toBe(false);
  });

  it("a job with no steps does not pass (there is nothing to have tried)", async () => {
    await addJob("empty", []);
    expect((await tryJob("empty", user, deps() as never)).ok).toBe(false);
  });
});

describe("the door to «منفّذ»", () => {
  it("is shut until a try passed; opens after; shuts again when the steps change; back to «عارض» is always open", async () => {
    await addJob("j4", [node("a", "احسب", { piece: "calc", slots: { metric: "spend" } })]);
    await expect(setJobMode("j4", "executor", user)).rejects.toThrow(NEEDS_TRY);
    await tryJob("j4", user, deps() as never);
    expect(await setJobMode("j4", "executor", user)).toEqual({ key: "j4", mode: "executor" });
    expect(rows("workflow")[0]!.mode).toBe("executor");
    // the steps changed: a new try is needed to go to executor again
    await setJobMode("j4", "viewer", user);
    rows("workflow")[0]!.version = 2;
    await expect(setJobMode("j4", "executor", user)).rejects.toThrow(TRY_OLD);
    await expect(setJobMode("j4", "executor", user)).rejects.toBeInstanceOf(ModeRefused);
    await tryJob("j4", user, deps() as never);
    expect((await setJobMode("j4", "executor", user)).mode).toBe("executor");
  });
  it("a failed try does not open it", async () => {
    await addJob("j5", [node("a", "اقرا", { piece: "read", slots: { sys: "orders", what: "طلبات اليوم" } })]);
    await tryJob("j5", user, deps() as never);
    await expect(setJobMode("j5", "executor", user)).rejects.toThrow(TRY_FAILED);
  });
});

describe("the bar at the top of the job's screen", () => {
  it("shows the two modes, «جرّب», «شغّل هلق», the reason when blocked and the last try with its steps marked «تجربة»", async () => {
    vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
    vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { JobModeBar } = await import("@/components/tasks/job-mode-bar");
    const none = renderToStaticMarkup(createElement(JobModeBar, { jobKey: "j", mode: "viewer", enabled: true, version: 1, tryAt: null, tryOk: null, tryVersion: null, tryReport: null, canControl: true }));
    for (const w of ["عارض", "منفّذ", "جرّب", "شغّل هلق", NEEDS_TRY, "لسا ما جرّبتها"]) expect(none).toContain(w);
    const report = [{ id: "a", label: "احسب الصرف", kind: "read", note: "الصرف اليوم: 12", doer: "الموقع" }, { id: "c", label: "نبّهني", kind: "would", note: "هاد اللي كان رح ينعمل: نبّهني", doer: "الموقع" }];
    const done = renderToStaticMarkup(createElement(JobModeBar, { jobKey: "j", mode: "viewer", enabled: true, version: 2, tryAt: NOW.toISOString(), tryOk: true, tryVersion: 1, tryReport: report, canControl: true }));
    expect(done).toContain("تجربة");
    expect(done).toContain("نجحت");
    expect(done).toContain("هاد اللي كان رح ينعمل");
    expect(done).toContain(TRY_OLD);
    expect(done).toContain("ما بتكتب ولا بتبعت");
    const viewOnly = renderToStaticMarkup(createElement(JobModeBar, { jobKey: "j", mode: "executor", enabled: true, version: 1, tryAt: null, tryOk: null, tryVersion: null, tryReport: null, canControl: false }));
    expect(viewOnly).not.toContain("شغّل هلق");
  });
});
