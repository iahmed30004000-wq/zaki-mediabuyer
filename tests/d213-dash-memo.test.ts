import { describe, expect, it } from "vitest";
import { dashKey, dashMemo, dashWho } from "@/server/dash-memo";
import { memo } from "@/server/memo";

const owner = { id: "u1", role: "OWNER", demo: false } as never;

describe("D213 · the dashboard's first screen is kept 4 seconds", () => {
  it("the key changes with a write (epoch), the part, the person, his role and the country", () => {
    const k = dashKey("needs", owner, "SY:0", 5);
    expect(k).not.toBe(dashKey("needs", owner, "SY:0", 6));
    expect(k).not.toBe(dashKey("compare", owner, "SY:0", 5));
    expect(k).not.toBe(dashKey("needs", owner, "JO:0", 5));
    expect(k).not.toBe(dashKey("needs", { id: "u1", role: "VIEWER", demo: false } as never, "SY:0", 5));
    expect(dashWho(null)).toBe("none");
    expect(dashWho({ id: "u1", role: "OWNER", demo: true } as never)).toBe("demo:OWNER");
  });
  it("kept for 4 s while nothing is written, read again after a write or after the time", async () => {
    let reads = 0;
    let t = 0;
    const read = async () => ++reads;
    const at = (epoch: number) => memo(dashKey("needs", owner, "", epoch), 4_000, read, () => t, true);
    expect(await at(1)).toBe(1);
    t = 3_000;
    expect(await at(1)).toBe(1); // within 4 s, no write: kept
    expect(await at(2)).toBe(2); // a write: a new key, read again at once
    t = 8_000;
    expect(await at(2)).toBe(3); // 4 s passed
  });
  it("off in tests: every call reads", async () => {
    let n = 0;
    await dashMemo("x", owner, "", async () => ++n);
    await dashMemo("x", owner, "", async () => ++n);
    expect(n).toBe(2);
  });
});
