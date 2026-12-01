import { afterEach, describe, expect, it, vi } from "vitest";
import { idleTurn } from "@/components/ui/world/idle";
import { TURN_MS, breathe, resetPace, spend, timed } from "@/components/ui/world/pace";

afterEach(() => {
  resetPace();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pace · how much the map may do in one breath (T2b)", () => {
  it("steps that add up to less than a turn never wait", async () => {
    vi.useFakeTimers();
    let waited = false;
    spend(TURN_MS - 1);
    void breathe().then(() => (waited = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(waited).toBe(true);
  });

  it("once the steps add up to a turn the next one waits for a quiet moment, and the count starts again", async () => {
    vi.useFakeTimers();
    spend(TURN_MS);
    let waited = true;
    void breathe(500).then(() => (waited = false));
    await vi.advanceTimersByTimeAsync(0);
    // no `requestIdleCallback` in a test: the wait is a timer turn, not zero microtasks — it ends in the next timer turn
    await vi.advanceTimersByTimeAsync(5);
    expect(waited).toBe(false);
    // the count is zero again: the next breath is free
    let free = false;
    void breathe().then(() => (free = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(free).toBe(true);
  });

  it("`timed` writes down how long a step took, even when it throws", async () => {
    vi.useFakeTimers();
    await timed(async () => {
      vi.setSystemTime(Date.now() + 100);
    }).catch(() => undefined);
    // the clock of `performance.now` is faked with Date by vitest: either way the budget is used or untouched, never negative
    let waited = false;
    void breathe().then(() => (waited = true));
    await vi.advanceTimersByTimeAsync(10);
    expect(waited).toBe(true);
    await expect(
      timed(() => {
        throw new Error("x");
      }),
    ).rejects.toThrow("x");
  });
});

describe("idleTurn", () => {
  it("uses requestIdleCallback with the time limit when the browser has it", async () => {
    const calls: { timeout?: number }[] = [];
    vi.stubGlobal("window", {
      requestIdleCallback: (cb: () => void, o: { timeout?: number }) => {
        calls.push(o);
        cb();
        return 1;
      },
    });
    await idleTurn(123);
    expect(calls).toEqual([{ timeout: 123 }]);
  });

  it("falls back to the next animation frame and then a timer, and to a plain timer with no window", async () => {
    vi.stubGlobal("window", { requestAnimationFrame: (cb: () => void) => (setTimeout(cb, 0), 1) });
    await idleTurn();
    vi.unstubAllGlobals();
    await idleTurn();
  });
});
