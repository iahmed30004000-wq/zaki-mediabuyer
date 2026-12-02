/** T4 · D141 — the OMS pull's heartbeat: last pull, next pull, and the reason when it has stopped. */
import { describe, expect, it } from "vitest";
import { nextSlot, omsHeartbeat } from "@/core/oms-heartbeat";
import type { RunRow } from "@/jobs/oms-health";

const Z = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 2, h, m)); // 02/12/2026 (Amman = UTC+2 in winter)
const real = (h: number, m = 5): RunRow => ({ status: "ok", startedAt: Z(h, m), finishedAt: Z(h, m + 1), stats: { orders: 40 } });
const failed = (h: number, m = 5): RunRow => ({ status: "failed", startedAt: Z(h, m), finishedAt: Z(h, m + 1), error: "OMS answered 401" });
const skipped = (h: number, m = 5): RunRow => ({ status: "ok", startedAt: Z(h, m), finishedAt: Z(h, m), stats: { skipped: "backoff" } });
const input = (over: Partial<Parameters<typeof omsHeartbeat>[0]> = {}) => ({ linked: true, runs: [] as RunRow[], linkedAt: null, workerTick: Z(10, 29), now: Z(10, 30), ...over });

describe("the next slot is the next :05", () => {
  it("before :05 it is this hour's, after it the next hour's", () => {
    expect(nextSlot(Z(10, 2)).toISOString()).toBe(Z(10, 5).toISOString());
    expect(nextSlot(Z(10, 5)).toISOString()).toBe(Z(10, 5).toISOString());
    expect(nextSlot(Z(10, 6)).toISOString()).toBe(Z(11, 5).toISOString());
  });
});

describe("the heartbeat", () => {
  it("healthy: last pull and the next one", () => {
    const b = omsHeartbeat(input({ runs: [real(10), real(9)] }));
    expect(b).toMatchObject({ state: "ok", failures: 0, canPull: true });
    expect(b.say).toContain("من 24 دقيقة");
    expect(b.next?.toISOString()).toBe(Z(11, 5).toISOString());
  });
  it("not linked: says so and offers no pull", () => {
    expect(omsHeartbeat(input({ linked: false }))).toMatchObject({ state: "not_linked", next: null, canPull: false });
  });
  it("never pulled: waits for the first slot; but with the worker silent it is «stalled»", () => {
    expect(omsHeartbeat(input()).state).toBe("never");
    const dead = omsHeartbeat(input({ workerTick: null }));
    expect(dead).toMatchObject({ state: "stalled", next: null });
    expect(dead.say).toContain("الشغّال بالموقع واقف");
  });
  it("after a failure it WAITS by the owner's rule (1 h, 2 h…), and says when it comes back", () => {
    const b = omsHeartbeat(input({ runs: [failed(10), real(9)], now: Z(10, 30) }));
    expect(b.state).toBe("waiting");
    expect(b.say).toContain("فشل");
    expect(b.next?.toISOString()).toBe(Z(11, 5).toISOString());
    const two = omsHeartbeat(input({ runs: [skipped(11), failed(10), failed(9), real(8)], now: Z(11, 30) }));
    expect(two).toMatchObject({ state: "waiting", failures: 2 });
    expect(two.next?.toISOString()).toBe(Z(12, 5).toISOString());
    expect(two.why).toContain("قاعدتك");
  });
  it("a failure that is past its wait is «failing», and says what the last good pull was", () => {
    const b = omsHeartbeat(input({ runs: [failed(10), real(9)], now: Z(11, 30), workerTick: Z(11, 29) }));
    expect(b.state).toBe("failing");
    expect(b.say).toContain("آخر سحب ناجح");
  });
  it("no row for hours while the worker ticks: «stalled» with the other reason; with a dead worker the worker is named", () => {
    const old = [real(5), skipped(6)];
    const a = omsHeartbeat(input({ runs: old, now: Z(10, 30) }));
    expect(a).toMatchObject({ state: "stalled", canPull: true });
    expect(a.why).toContain("اسحب هلق");
    const b = omsHeartbeat(input({ runs: old, now: Z(10, 30), workerTick: Z(9, 0) }));
    expect(b.state).toBe("stalled");
    expect(b.why).toContain("ما بيعطي خبر");
    expect(b.next).toBeNull();
  });
  it("success older than 3 h with attempts still coming says the numbers are estimates", () => {
    const b = omsHeartbeat(input({ runs: [skipped(10), real(5)], now: Z(10, 30) }));
    expect(b.state).toBe("failing");
    expect(b.why).toContain("تقدير");
  });
  it("is plain words", () => {
    const all = [omsHeartbeat(input({ runs: [real(10)] })), omsHeartbeat(input({ linked: false })), omsHeartbeat(input({ runs: [failed(10)] })), omsHeartbeat(input({ runs: [real(5)], workerTick: null }))];
    for (const b of all) expect(`${b.say} ${b.why}`).not.toMatch(/\bcron\b|\bworker\b|webhook|\bAPI\b|\btoken\b|Coolify/i);
  });
});

describe("what the worker says when a round threw", () => {
  it("is kept short and masked, and is added to the reason of a stopped pull", async () => {
    const { workerErrorSay } = await import("@/core/health");
    expect(workerErrorSay(new Error("connect ECONNREFUSED 10.0.0.5:5432 password=hunter2"))).toBe("Error: connect ECONNREFUSED 10.0.0.5:5432 password=[hidden]");
    expect(workerErrorSay(new Error("postgres://user:pass@host/db failed"))).toBe("Error: [address] failed");
    expect(workerErrorSay(new Error("order 12345678901 refused\nsecond line"))).toBe("Error: order [number] refused");
    const b = omsHeartbeat(input({ runs: [real(5)], now: Z(10, 30), workerError: { at: Z(10, 20), say: "Error: db down" } }));
    expect(b.state).toBe("stalled");
    expect(b.why).toContain("آخر خطأ بالشغّال");
    expect(b.why).toContain("Error: db down");
  });
});
