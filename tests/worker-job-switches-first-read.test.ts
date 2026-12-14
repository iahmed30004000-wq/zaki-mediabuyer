/**
 * D289 · the first round after a restart: if the owner's setting cannot be read, the jobs that have a switch wait (they are not burned and not run);
 * jobs with no switch are untouched; the first good read lets them go.
 */
import { describe, expect, it, vi } from "vitest";

const created: string[] = [];
vi.mock("@/server/db", () => ({
  db: {
    jobRun: {
      create: async ({ data }: { data: { job: string } }) => (created.push(data.job), { id: `r${created.length}` }),
      update: async () => ({}),
    },
  },
}));

import { refreshJobsOff, runOnce } from "@/jobs/runner";

describe("a read that fails before any read ever worked", () => {
  it("holds the switchable jobs, lets the others run, and runs everything after one good read", async () => {
    const sw = vi.fn(async () => ({}));
    const plain = vi.fn(async () => ({}));
    await refreshJobsOff(async () => {
      throw new Error("db down");
    });
    expect(await runOnce("cards.morning", "d1", sw)).toBeNull();
    await runOnce("meta.sync", "d1", plain);
    expect(sw).not.toHaveBeenCalled();
    expect(plain).toHaveBeenCalledTimes(1);
    expect(created).toEqual(["meta.sync"]);
    await refreshJobsOff(async () => []);
    await runOnce("cards.morning", "d1", sw);
    expect(sw).toHaveBeenCalledTimes(1);
  });
  it("a stored value that is not a list counts as unreadable, not as «nothing is off» (only before a first good read)", async () => {
    // module state already saw a good read above: a bad value now keeps the last answer
    const sw = vi.fn(async () => ({}));
    await refreshJobsOff(async () => "garbage");
    await runOnce("cards.evening", "d1", sw);
    expect(sw).toHaveBeenCalledTimes(1);
  });
});
