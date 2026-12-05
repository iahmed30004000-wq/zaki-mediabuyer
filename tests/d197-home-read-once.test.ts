/**
 * D197 · the home reads the task rows ONCE per request, whatever the country filter: «بانتظارك» asked for the same rows twice (once for the country, once for the jobs with no country), and the
 * filtering is in memory. The `react` memo is stood in for by a real one (outside a request `cache` does not remember).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, memos: [] as Map<string, unknown>[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({}) }));
vi.mock("@/server/reports", () => ({ loadReports: async () => [] }));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <A extends unknown[], R>(f: (...a: A) => R) => {
    const memo = new Map<string, R>();
    h.memos.push(memo);
    return (...a: A): R => {
      const k = JSON.stringify(a);
      if (!memo.has(k)) memo.set(k, f(...a));
      return memo.get(k)!;
    };
  },
}));

import { loadHomeTasks } from "@/lib/tasks-view";

describe("loadHomeTasks", () => {
  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    for (const m of h.memos) m.clear();
  });

  it("three askers of one request (all, a country, the jobs with no country) read the runs once", async () => {
    await h.db.workflow.create({ data: jobRow("j1", ["a", "b"], { number: 1 }) });
    const spy = vi.spyOn(h.db.workflowRun, "findMany");
    const all = await loadHomeTasks(null);
    const sy = await loadHomeTasks(null, { country: "SY" });
    const none = await loadHomeTasks(null, { unplaced: true });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(all.demo).toBe(false);
    expect(sy.demo).toBe(false);
    expect(none.demo).toBe(false);
  });
});
