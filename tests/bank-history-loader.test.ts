/** D353 · the loader of a video's record: only what really happened (executed, live), the person's name, the newest 500 kept, a video with no number has only the day it came. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ asked: [] as unknown[], items: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: { findUnique: async () => ({ productCode: "AAA", videoNumber: "V10", country: "SY", createdAt: new Date("2026-12-01T10:00:00Z"), maker: "muse", flowStatus: "in_ad", flowStatusAt: new Date("2026-12-05T10:00:00Z") }) },
    ad: { findMany: async () => [{ metaId: "111111", name: "AAA_V10 SY", status: "PAUSED", startTime: new Date("2026-12-02T10:00:00Z"), createdAt: new Date("2026-12-02T10:00:00Z"), adSetId: "x1", adSet: { metaId: "222222", name: "مجموعة 1", campaign: { name: "c" } } }] },
    insightDaily: { groupBy: async () => [{ objectId: "111111", _max: { date: new Date("2026-12-08T00:00:00Z") } }] },
    changeItem: { findMany: async (a: unknown) => (s.asked.push(a), s.items) },
    user: { findMany: async () => [{ id: "u1", name: "أحمد" }] },
  },
}));

import { loadVideoHistory } from "@/server/bank-history";

describe("loadVideoHistory", () => {
  beforeEach(() => Object.assign(s, { asked: [], items: [{ op: "pause", objectId: "222222", before: {}, after: {}, changeSet: { sentence: "وقف يدوي", source: "user", sourceRef: "u1", executedAt: new Date("2026-12-08T09:00:00Z"), createdAt: new Date("2026-12-08T09:00:00Z") } }] }));
  it("asks only for executed, live changes, newest first with a cap, and names the person", async () => {
    const ev = (await loadVideoHistory("clx0123456789abcdef"))!;
    const q = s.asked[0] as { where: { changeSet: Record<string, unknown> }; orderBy: unknown; take: number };
    expect(q.where.changeSet).toEqual({ state: "executed", writeMode: "live" });
    expect(q.orderBy).toEqual({ createdAt: "desc" });
    expect(q.take).toBe(500);
    expect(ev.find((e) => e.kind === "stopped")!.text).toBe("وقف «مجموعة 1» — بإيد شخص (أحمد): وقف يدوي");
    expect(ev.map((e) => e.kind)).toContain("verdict");
  });
});
