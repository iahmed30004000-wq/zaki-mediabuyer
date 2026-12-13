/**
 * D268 · «الإنجاز» for a role without `money.view`: the day's lines carry no profit or spend metric, no daily change in spend of a decision, no amount of an approval, and no money sentence of a run, a decision or a handoff note.
 * The owner and a job (role null) read the real lines.
 */
import { describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-11-22T10:00:00.000Z");
vi.mock("@/server/db", () => {
  const at = new Date("2026-11-22T08:00:00.000Z");
  const table = (rows: unknown[]) => ({ findMany: async () => rows });
  return {
    db: {
      workflowRun: table([{ id: "r1", workflow: { name: "فحص" }, status: "ok", source: "mcp", startedAt: at, finishedAt: at, summary: "خلص الفحص. الصرف 120 دولار.", metrics: { orders: 4, spend: 120, net_profit: 40 } }]),
      changeSet: table([{ source: "agent", sentence: "رفع الصرف اليومي 20 دولار", executedAt: at, spendDeltaDaily: 20, approvedBy: "owner", writeMode: "dry-run" }]),
      approval: { findMany: async (a: { where: { status: { in: string[] } } }) => (a.where.status.in.includes("pending") ? [] : [{ status: "approved", title: "زيادة صرف 50 دولار", decidedAt: at, amount: 50 }]) },
      task: table([]),
      videoBankItem: table([]),
      handoff: table([{ title: "تقرير", assignee: "claude", doneAt: at, resultNote: "الربح 30 دولار. وخلّصنا." }]),
      workflow: table([]),
    },
  };
});
vi.mock("@/server/env", () => ({ writeMode: () => "dry-run" }));

import { loadDay } from "@/lib/day-view";

const flat = async (role: Parameters<typeof loadDay>[2] extends infer O ? (O extends { role?: infer R } ? R : never) : never) => {
  const d = await loadDay("2026-11-22", NOW, { role });
  return d.done.flatMap((g) => g.items);
};

describe("loadDay by role", () => {
  it("a viewer reads the day without the money: profit, the change in spend, the approval amount and the money sentences", async () => {
    const items = await flat("VIEWER");
    expect(items.length).toBeGreaterThanOrEqual(4);
    const text = JSON.stringify(items);
    // the spend number of a run stays (it is a number the role reads everywhere); profit, the change in spend, an amount and every money sentence go
    expect(text).not.toMatch(/net_profit|\+20|50\$|30 دولار|50 دولار|20 دولار|دولار/);
    expect(items.find((i) => i.kind === "run")?.text).toContain("خلص الفحص");
    expect(items.find((i) => i.kind === "handoff")?.text).toContain("وخلّصنا");
    for (const i of items.filter((x) => x.kind === "decision" || x.kind === "approval")) expect(i.numbers ?? []).toEqual([]);
  });
  it("the owner and a job read the real lines", async () => {
    for (const role of ["OWNER", null] as const) {
      const text = JSON.stringify(await flat(role));
      expect(text).toContain("40");
      expect(text).toContain("30 دولار");
    }
  });
});
