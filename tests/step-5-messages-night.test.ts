/**
 * v7 · step 5 change 2 (D255) — the night line of the message campaigns: one line per message campaign (page · spend · orders · cost per order), «—» for what could not be read (never zero), the orders from the replies
 * system's own count (a door that does not exist yet: «—» and the run says so), nothing sent anywhere, once a night from 23:50 Amman. The old hour-by-hour guard is gone.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  campaigns: [] as Record<string, any>[],
  adSets: [] as Record<string, any>[],
  insights: [] as Record<string, any>[],
  pages: [] as Record<string, any>[],
  reports: new Map<string, Record<string, any>>(),
  noRate: new Set<string>(),
}));
vi.mock("@/server/db", () => ({
  db: {
    campaign: { findMany: async () => h.campaigns },
    adSet: { findMany: async (a: { where: { campaignId: { in: string[] } } }) => h.adSets.filter((s) => a.where.campaignId.in.includes(s.campaignId)) },
    insightDaily: { findMany: async (a: { where: { date: Date; objectId: { in: string[] } } }) => h.insights.filter((r) => r.date.getTime() === a.where.date.getTime() && a.where.objectId.in.includes(r.objectId)) },
    page: { findMany: async () => h.pages },
    report: {
      upsert: async (a: { where: { kind_forDate: { kind: string; forDate: Date } }; create: Record<string, any>; update: Record<string, any> }) => {
        const k = `${a.where.kind_forDate.kind}:${a.where.kind_forDate.forDate.toISOString().slice(0, 10)}`;
        h.reports.set(k, h.reports.has(k) ? { ...h.reports.get(k), ...a.update } : a.create);
        return h.reports.get(k);
      },
    },
  },
}));
vi.mock("@/server/money", () => ({
  spendConverter: async () => ({ usd: (r: { spend: number; currency: string | null }) => ({ usd: h.noRate.has(r.currency ?? "") ? null : { toNumber: () => Number(r.spend) } }) }),
}));

import { JOB_RETRIES } from "@/core/job-slot";
import { costPerOrder, nightLineText, nightReportText } from "@/core/messages-night";
import { messagesNight } from "@/jobs/messages-night";

// 21:30 UTC on the 21st is already 00:30 on the 22nd in Amman (UTC+3): only the Amman day finds the rows below
const NIGHT = new Date(Date.UTC(2026, 10, 21, 21, 30));
const DAY = new Date("2026-11-22T00:00:00Z");

describe("pure: the line", () => {
  it("cost per order needs both numbers and at least one order — never a division by zero, never a guess", () => {
    expect(costPerOrder(30, 6)).toBe(5);
    expect(costPerOrder(30, 0)).toBeNull();
    expect(costPerOrder(null, 6)).toBeNull();
    expect(costPerOrder(30, null)).toBeNull();
  });
  it("a line is page · spend · orders · cost, with «—» for what is unknown", () => {
    expect(nightLineText({ page: "صفحة أ", spendUsd: 30, orders: 6 })).toBe("صفحة أ · صرف 30.00$ · طلبات 6 · تكلفة الطلب 5.00$");
    expect(nightLineText({ page: "صفحة أ", spendUsd: 30, orders: null })).toBe("صفحة أ · صرف 30.00$ · طلبات — · تكلفة الطلب —");
    expect(nightLineText({ page: "صفحة أ", spendUsd: null, orders: 0 })).toContain("صرف — · طلبات 0 · تكلفة الطلب —");
  });
  it("the report says where the orders come from; with no message campaign it is empty", () => {
    const r = nightReportText([{ page: "أ", spendUsd: 1, orders: 1 }], "الأحد");
    expect(r.empty).toBe(false);
    expect(r.text).toContain("1) أ");
    expect(r.text).toContain("نظام الردود");
    expect(nightReportText([], "الأحد").empty).toBe(true);
  });
});

describe("the job", () => {
  beforeEach(() => {
    h.campaigns = [
      { id: "c1", metaId: "m1", name: "SY_MSG_a", parsedObjective: "MSG" },
      { id: "c2", metaId: "m2", name: "SY_SALES_b", parsedObjective: "SALES" },
      { id: "c3", metaId: "m3", name: "JO_MSG_c", parsedObjective: "MSG" },
    ];
    h.adSets = [
      { campaignId: "c1", pageCode: "PA" },
      { campaignId: "c1", pageCode: "PA" },
      { campaignId: "c3", pageCode: null },
    ];
    h.pages = [{ code: "PA", name: "صفحة أ" }];
    h.insights = [
      { objectId: "m1", date: DAY, spend: 42.5, currency: "USD", source: "api" },
      { objectId: "m3", date: DAY, spend: 10, currency: "XXX", source: "api" },
    ];
    h.reports.clear();
    h.noRate.clear();
  });
  it("with no door of the replies system the orders are «—» and the run says so; the spend and the page are there", async () => {
    const r = await messagesNight(NIGHT);
    expect(r).toEqual({ saved: true, campaigns: 2, ordersDoor: false, empty: false });
    const text = h.reports.get("messages_night:2026-11-22")!.text as string;
    expect(text).toContain("صفحة أ · صرف 42.50$ · طلبات — · تكلفة الطلب —");
    expect(text).toContain("الصفحة مش معروفة");
    expect(text).not.toContain("SALES");
  });
  it("the day is the Amman day, and a currency with no rate leaves the spend «—», never zero", async () => {
    h.noRate.add("XXX");
    await messagesNight(NIGHT);
    expect(h.reports.has("messages_night:2026-11-22")).toBe(true);
    expect(h.reports.get("messages_night:2026-11-22")!.text).toContain("الصفحة مش معروفة · صرف — ·");
  });
  it("orders from a door fill the line, once per campaign with the pages it runs on", async () => {
    const asked: [string[], string][] = [];
    const r = await messagesNight(NIGHT, async (pages, day) => (asked.push([[...pages], day]), 5));
    expect(r.ordersDoor).toBe(true);
    expect(asked).toEqual([[["PA"], "2026-11-22"]]);
    expect(h.reports.get("messages_night:2026-11-22")!.text).toContain("صفحة أ · صرف 42.50$ · طلبات 5 · تكلفة الطلب 8.50$");
  });
  it("a read that fails leaves that campaign's orders «—» and the report is still written", async () => {
    const r = await messagesNight(NIGHT, async () => { throw new Error("door down"); });
    expect(r).toMatchObject({ saved: true, ordersDoor: false });
    expect(h.reports.get("messages_night:2026-11-22")!.text).toContain("صفحة أ · صرف 42.50$ · طلبات — ·");
  });
  it("a campaign with no spend row has «—» for spend; running again the same night keeps one report", async () => {
    h.insights = [];
    await messagesNight(NIGHT);
    await messagesNight(NIGHT);
    expect(h.reports.size).toBe(1);
    expect(h.reports.get("messages_night:2026-11-22")!.text).toContain("صفحة أ · صرف — ·");
  });
  it("no message campaign: the report is kept empty (never listed)", async () => {
    h.campaigns = [];
    expect(await messagesNight(NIGHT)).toMatchObject({ campaigns: 0, empty: true });
    expect(h.reports.get("messages_night:2026-11-22")!.empty).toBe(true);
  });
});

describe("the worker slot and what was removed (source guards)", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  it("runs once a night from 23:50 with its retries, and nothing runs the old hourly guard", () => {
    const line = worker.split("\n").find((l) => l.includes('runOnce("messages.night"'))!;
    expect(line).toContain("t.hour === 23 && t.minute >= 50");
    expect(line).toContain('JOB_RETRIES["messages.night"]');
    expect(JOB_RETRIES["messages.night"]).toBeGreaterThan(0);
    expect(worker).not.toContain("guards.messages");
    expect(worker).not.toContain("guardMessages");
  });
});
