// react-query switches its timers off when there is no `window` (server): the polling rule is a browser one, so the test gives it one
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfficeView } from "@/core/office";
import { OFFICE_KEY, OFFICE_POLL_MS, OFFICE_STALE_MS, officeRefetchInterval } from "@/core/office-poll";
import { WORLD_POLL_MS, type WorldAnswer } from "@/core/world";

vi.hoisted(() => {
  (globalThis as { window?: unknown }).window = globalThis;
});

// what the site answers: the test changes it like a run starting
const state: { office: OfficeView; offices: number; worlds: number } = { office: mk(0), offices: 0, worlds: 0 };
function mk(working: number): OfficeView {
  return { counters: { working, waiting: 0, cut: 0 }, rooms: [], total: 1, big: false, at: "2026-11-30T10:00:00.000Z" } as unknown as OfficeView;
}
vi.mock("@/lib/call", () => ({
  callJson: async (url: string) => {
    if (url === "/api/office") {
      state.offices++;
      return { ok: true, data: state.office };
    }
    state.worlds++;
    const data: WorldAnswer = { ok: true, world: { at: "x", systems: [], desks: [], events: { outages: [], fixes: [], packets: [] } }, office: state.office };
    return { ok: true, data };
  },
}));

import { fetchWorld } from "@/components/ui/world/use-world";
import { officeQueryOptions } from "@/lib/office-query";

beforeEach(() => {
  vi.useFakeTimers();
  state.office = mk(0);
  state.offices = 0;
  state.worlds = 0;
  focusManager.setFocused(true);
});
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe("the office refresh rule", () => {
  it("is as fast as the world, whoever is working", () => {
    expect(OFFICE_POLL_MS).toBe(WORLD_POLL_MS);
    expect(OFFICE_POLL_MS).toBeLessThanOrEqual(5000);
    expect(officeRefetchInterval(false)).toBe(5000);
    // the world feeds it: it never asks by itself
    expect(officeRefetchInterval(true)).toBe(false);
    expect(OFFICE_STALE_MS).toBeLessThan(OFFICE_POLL_MS);
  });

  it("shows a run that starts from calm within 5 s (it used to take up to 20 s)", async () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, officeQueryOptions({ initial: mk(0) }));
    const seen: number[] = [];
    const t0 = Date.now();
    let at: number | null = null;
    const un = o.subscribe((r) => {
      seen.push(r.data?.counters.working ?? 0);
      if ((r.data?.counters.working ?? 0) > 0 && at === null) at = Date.now() - t0;
    });
    await vi.advanceTimersByTimeAsync(7_000); // calm for a while: nobody works
    state.office = mk(1); // a run starts now
    const started = Date.now() - t0;
    await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS + 100);
    un();
    expect(at).not.toBeNull();
    expect(at! - started).toBeLessThanOrEqual(5_000);
  });

  it("asks nothing while the tab is hidden, and again when it is seen", async () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, officeQueryOptions({ initial: mk(0) }));
    const un = o.subscribe(() => undefined);
    focusManager.setFocused(false);
    const before = state.offices;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.offices).toBe(before);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS + 100);
    expect(state.offices).toBeGreaterThan(before);
    un();
  });

  it("no request storm: about one request per 5 s (12 in a minute)", async () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, officeQueryOptions({ initial: mk(0) }));
    const un = o.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(60_000);
    un();
    expect(state.offices).toBeLessThanOrEqual(13);
    expect(state.offices).toBeGreaterThanOrEqual(11);
  });

  it("with the world on the page the office never asks: the world's answer feeds it (one request for both)", async () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, officeQueryOptions({ initial: mk(0), followWorld: true }));
    const seen: number[] = [];
    const un = o.subscribe((r) => seen.push(r.data?.counters.working ?? 0));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.offices).toBe(0);
    state.office = mk(2);
    await fetchWorld(qc); // the world's poll tick
    await vi.advanceTimersByTimeAsync(10);
    expect(state.worlds).toBe(1);
    expect(state.offices).toBe(0);
    expect(qc.getQueryData<OfficeView>(OFFICE_KEY)?.counters.working).toBe(2);
    expect(seen.at(-1)).toBe(2);
    un();
  });
});
