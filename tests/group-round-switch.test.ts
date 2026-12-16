/** B7e · the group rules inside the night round: only when the owner's switch is on, never failing the round. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ on: null as unknown, ran: 0, fail: false, video: null as unknown, stops: 0, stopFail: false, audits: [] as string[], alerts: [] as string[] }));
vi.mock("@/server/db", () => ({ db: { alert: { create: async ({ data }: { data: { kind: string } }) => void s.alerts.push(data.kind) } } }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void s.audits.push(action) }));
vi.mock("@/jobs/video-stops", () => ({
  stopsByMode: (doc: { rules: { enabled: boolean; stop: boolean; mode: string }[] }) => doc.rules.some((r) => r.enabled && r.stop && r.mode !== "show"),
  runVideoStops: async () => {
    s.stops++;
    if (s.stopFail) throw new Error("kaput");
    return { note: null, asked: 3, changes: 1, requests: 2, alarms: 0, skipped: 0, left: 0 };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "group.round" ? s.on : k === "video.verdict" ? s.video : null) }));
vi.mock("@/server/rules", () => ({ getRules: async () => ({ rules: {} }) }));
vi.mock("@/server/changes", () => ({ propose: async () => ({}) }));
vi.mock("@/agents/monitor", () => ({ explainSafety: async () => undefined }));
vi.mock("@/jobs/runner", () => ({ lastSuccess: async () => null }));
vi.mock("@/jobs/scale-run", () => ({ runScale: async () => ({}) }));
vi.mock("@/jobs/group-run", () => ({
  runGroups: async () => {
    s.ran++;
    if (s.fail) throw new Error("boom");
    return { gate: null, judged: 3, raised: 1 };
  },
}));
import { runGroupsInRound, runVideoStopsInRound } from "@/jobs/night-round";

beforeEach(() => Object.assign(s, { on: null, ran: 0, fail: false, video: null, stops: 0, stopFail: false, audits: [], alerts: [] }));
const NOW = new Date("2026-12-16T22:00:00Z");

describe("runGroupsInRound", () => {
  it("does nothing unless the switch is exactly true", async () => {
    for (const v of [null, false, 0, "yes", 1]) {
      s.on = v;
      expect(await runGroupsInRound(NOW)).toBeNull();
    }
    expect(s.ran).toBe(0);
  });
  it("runs the group rules when it is on and returns their answer", async () => {
    s.on = true;
    expect(await runGroupsInRound(NOW)).toMatchObject({ judged: 3, raised: 1 });
    expect(s.ran).toBe(1);
  });
  it("a failure is a word in the answer, never a throw", async () => {
    s.on = true;
    s.fail = true;
    expect(await runGroupsInRound(NOW)).toMatchObject({ failed: true, why: "boom" });
  });
});

describe("runVideoStopsInRound", () => {
  it("does nothing unless an enabled rule that stops an ad is in «تنفيذي بزر تأكيد» or «تنفيذي» (the default rules, all «عارض», never wake it)", async () => {
    for (const v of [null, {}, { rules: [], keepMin: 2 }, { rules: [{ id: "a", name: "a", enabled: true, when: [], result: "failed", stop: true, mode: "show" }], keepMin: 2 }, { rules: [{ id: "a", name: "a", enabled: false, when: [], result: "failed", stop: true, mode: "auto" }], keepMin: 2 }, { rules: [{ id: "a", name: "a", enabled: true, when: [], result: "failed", stop: false, mode: "auto" }], keepMin: 2 }]) {
      s.video = v;
      expect(await runVideoStopsInRound(NOW)).toBeNull();
    }
    expect(s.stops).toBe(0);
  });
  it("runs the stops when it is on, leaves an audit row and returns their answer", async () => {
    s.video = { rules: [{ id: "a", name: "a", enabled: true, when: [], result: "failed", stop: true, mode: "confirm" }], keepMin: 2 };
    expect(await runVideoStopsInRound(NOW)).toMatchObject({ asked: 3, requests: 2 });
    expect(s.stops).toBe(1);
    expect(s.audits).toContain("videos.stop");
  });
  it("a failure is a word in the answer and an alert, never a throw", async () => {
    s.video = { rules: [{ id: "a", name: "a", enabled: true, when: [], result: "failed", stop: true, mode: "confirm" }], keepMin: 2 };
    s.stopFail = true;
    expect(await runVideoStopsInRound(NOW)).toMatchObject({ failed: true, why: "kaput" });
    expect(s.alerts).toContain("videos.round_failed");
  });
});
