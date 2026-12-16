/** D353 · the record of a bank video: when it came, when it went up to Meta, the ad sets it ran in, every stop/start/budget with the time, who and why — in order, nothing invented. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { historyOf } from "@/core/bank-history";

const d = (s: string) => new Date(`${s}T10:00:00Z`);

describe("the record", () => {
  it("lists them in time order with who and why", () => {
    const ev = historyOf({
      cameAt: d("2026-12-01"), maker: "ميوز", verdict: { status: "wronged", word: "مظلوم", at: d("2026-12-12") },
      ads: [
        { adSetId: "s1", adSetName: "مجموعة 1", from: d("2026-12-03"), lastDay: d("2026-12-09"), live: false },
        { adSetId: "s1", adSetName: "مجموعة 1", from: d("2026-12-04"), lastDay: d("2026-12-10"), live: false },
        { adSetId: "s2", adSetName: "مجموعة 2", from: d("2026-12-11"), lastDay: null, live: true },
      ],
      changes: [
        { at: d("2026-12-10"), op: "pause", target: "مجموعة 1", why: "وقف يدوي: مجموعة 1", source: "user" },
        { at: d("2026-12-08"), op: "set_budget", target: "مجموعة 1", why: "تكبير", source: "rule", before: 20, after: 25 },
      ],
    });
    expect(ev.map((e) => e.kind)).toEqual(["came", "uploaded", "ran", "budget", "stopped", "ran", "verdict"]);
    expect(ev[0]!.text).toContain("عمله ميوز");
    expect(ev[1]!.text).toContain("«مجموعة 1»");
    // two ads of one ad set make ONE line, from the first day to the last day it had numbers
    expect(ev[2]!.text).toBe("اشتغل بمجموعة «مجموعة 1» من 2026-12-03 لحد 2026-12-10");
    expect(ev[3]!.text).toBe("ميزانية «مجموعة 1»: 20$ ← 25$ — قاعدة بالموقع");
    expect(ev[4]!.text).toBe("وقف «مجموعة 1» — بإيد شخص: وقف يدوي: مجموعة 1");
    expect(ev[5]!.text).toContain("ولسا شغّال");
    expect(ev[6]!.text).toContain("مظلوم");
  });
  it("a video no ad was made for has only the day it came; an ad with no numbers says so", () => {
    expect(historyOf({ cameAt: d("2026-12-01"), maker: null, ads: [], changes: [], verdict: null }).map((e) => e.kind)).toEqual(["came"]);
    const ran = historyOf({ cameAt: d("2026-12-01"), maker: null, ads: [{ adSetId: "s", adSetName: "م", from: d("2026-12-02"), lastDay: null, live: false }], changes: [], verdict: null });
    expect(ran.find((e) => e.kind === "ran")!.text).toContain("بلا أرقام صرف");
  });
});

const s = vi.hoisted(() => ({ ok: true, events: [] as unknown[] | null }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.ok) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "u" };
  },
}));
vi.mock("@/server/bank-history", () => ({ loadVideoHistory: async () => s.events }));

describe("GET /api/bank/video-history", () => {
  beforeEach(() => Object.assign(s, { ok: true, events: [{ at: d("2026-12-01"), kind: "came", text: "نزل بالبنك" }] }));
  it("answers the record; 400 for a bad id; 404 for an unknown video; nothing for a stranger", async () => {
    const { GET } = await import("@/app/api/bank/video-history/route");
    const get = (id: string) => GET(new Request(`http://x/api/bank/video-history?id=${encodeURIComponent(id)}`));
    const r = await get("clx0123456789abcdef");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, events: [{ kind: "came", at: "2026-12-01T10:00:00.000Z" }] });
    expect((await get("x")).status).toBe(400);
    s.events = null;
    expect((await get("clx0123456789abcdef")).status).toBe(404);
    s.ok = false;
    expect((await get("clx0123456789abcdef")).status).toBeGreaterThanOrEqual(400);
  });
});
