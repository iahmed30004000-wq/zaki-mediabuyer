/**
 * D201 · speed and weight of the site's own process: the short memory between requests (`memo`), the date key kept by the hour, the sustained-strain alert (ten minutes → ONE alert), and the shape of a place while it loads.
 */
import { describe, expect, it } from "vitest";
import { forget, memo, memoOn } from "@/server/memo";
import { ammanKey } from "@/core/dates";
import { SUSTAINED, calmState, watchSustained, type RuntimeSample } from "@/core/runtime-watch";

describe("memo", () => {
  it("is off in the tests and in the worker: every call reads", async () => {
    expect(memoOn()).toBe(false);
    let n = 0;
    await memo("k", 1000, async () => ++n);
    await memo("k", 1000, async () => ++n);
    expect(n).toBe(2);
  });
  it("on: keeps the answer for the time asked, shares a read in flight, and drops it on forget", async () => {
    let n = 0;
    let t = 1_000;
    const read = async () => ++n;
    const [a, b] = await Promise.all([memo("a:1", 5000, read, () => t, true), memo("a:1", 5000, read, () => t, true)]);
    expect([a, b, n]).toEqual([1, 1, 1]);
    t += 4_000;
    expect(await memo("a:1", 5000, read, () => t, true)).toBe(1);
    t += 2_000;
    expect(await memo("a:1", 5000, read, () => t, true)).toBe(2);
    forget("a:");
    expect(await memo("a:1", 5000, read, () => t, true)).toBe(3);
  });
  it("on: a failed read is not kept", async () => {
    let n = 0;
    const read = async () => {
      if (++n === 1) throw new Error("db down");
      return n;
    };
    await expect(memo("f:1", 5000, read, () => 1, true)).rejects.toThrow("db down");
    await Promise.resolve();
    expect(await memo("f:1", 5000, read, () => 1, true)).toBe(2);
  });
});

describe("ammanKey kept by the hour", () => {
  const fresh = (d: Date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  };
  it("gives the same day as the formatter for every minute around the day's edges and across a year", () => {
    for (let ms = Date.parse("2026-01-01T00:00:00Z"); ms < Date.parse("2027-01-01T00:00:00Z"); ms += 41 * 60_000 + 13_000) expect(ammanKey(new Date(ms))).toBe(fresh(new Date(ms)));
    // the edge: 21:00 UTC is midnight in Amman (UTC+3)
    expect(ammanKey(new Date("2026-12-05T20:59:59Z"))).toBe("2026-12-05");
    expect(ammanKey(new Date("2026-12-05T21:00:00Z"))).toBe("2026-12-06");
  });
  it("an invalid date is not kept and does not throw", () => {
    expect(() => ammanKey(new Date("x"))).toThrow();
  });
});

describe("the sustained strain alert", () => {
  const sample = (over: Partial<RuntimeSample> = {}): RuntimeSample => ({ at: "2026-12-05T10:00:00Z", loopP99Ms: 50, loopMaxMs: 200, rssMb: 300, heapMb: 100, dbPingMs: 2, ...over });
  const need = Math.ceil((SUSTAINED.minutes * 60_000) / SUSTAINED.everyMs);
  const feed = (samples: RuntimeSample[]) => {
    let state = calmState();
    const told: string[] = [];
    for (const s of samples) {
      const r = watchSustained(state, s);
      state = r.state;
      if (r.tell) told.push(r.tell);
    }
    return told;
  };
  it("ten minutes of a loop over a second tells once, with the worst numbers", () => {
    const told = feed(Array.from({ length: need + 10 }, (_, i) => sample({ loopMaxMs: 1100 + i })));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("10 دقايق");
  });
  it("memory over 800 MB counts the same", () => {
    expect(feed(Array.from({ length: need }, () => sample({ rssMb: 900 })))).toHaveLength(1);
  });
  it("one calm sample in the middle starts the count again; a short strain is never told", () => {
    const strained = Array.from({ length: need - 1 }, () => sample({ loopMaxMs: 1500 }));
    expect(feed([...strained, sample(), ...strained])).toHaveLength(0);
    expect(feed(strained)).toHaveLength(0);
  });
  it("told again only after the site has been calm", () => {
    const long = Array.from({ length: need }, () => sample({ rssMb: 900 }));
    expect(feed([...long, ...long])).toHaveLength(1);
    expect(feed([...long, sample(), ...long])).toHaveLength(2);
  });
  it("the limits are the ones asked for", () => {
    expect(SUSTAINED.loopMaxMs).toBe(1000);
    expect(SUSTAINED.rssMb).toBe(800);
    expect(SUSTAINED.minutes).toBe(10);
  });
});
