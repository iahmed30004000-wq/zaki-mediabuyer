/** D353 · the worker job that fills the bank from the Drive folders by itself: nothing without a typed folder or Google, a whole walk keeps the per-product count, a cut walk keeps the last whole one, and the slot follows the owner's interval. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ cfg: null as unknown, drive: null as unknown, result: null as unknown, saved: [] as unknown[] }));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.cfg }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => s.drive }));
vi.mock("@/server/db", () => ({ db: { setting: { upsert: async (a: { update: { value: unknown } }) => void s.saved.push(a.update.value) } } }));
vi.mock("@/server/bank-finals", () => ({ finalsDrive: () => ({}), finalsStore: {}, runFinalsRead: async () => s.result }));

import { finalsSlot, syncBankFinals } from "@/jobs/bank-finals";
import { WORKER_JOB_KEYS } from "@/core/worker-jobs";

const NOW = new Date("2026-12-17T10:00:00Z");
beforeEach(() => Object.assign(s, { cfg: { finalsFolders: ["TESTFOLDER_aaaaaaaaaaaa"], finalsEveryMin: 10 }, drive: { account: {} }, result: { folders: 3, files: 20, added: 2, alreadyIn: 18, left: [], more: false, byProduct: { YUVA: 20 } }, saved: [] }));

describe("bank.finals", () => {
  it("does nothing without a typed folder or a linked Google", async () => {
    s.cfg = null;
    expect(await syncBankFinals(NOW)).toEqual({ skipped: "no folder typed" });
    s.cfg = { finalsFolders: ["TESTFOLDER_aaaaaaaaaaaa"] };
    s.drive = null;
    expect(await syncBankFinals(NOW)).toEqual({ skipped: "Google not linked" });
    expect(s.saved).toEqual([]);
  });
  it("a whole walk keeps the per-product count the Drive holds; a walk cut short keeps the last whole one", async () => {
    expect(await syncBankFinals(NOW)).toMatchObject({ added: 2, more: false });
    expect(s.saved[0]).toMatchObject({ byProduct: { YUVA: 20 }, files: 20 });
    s.result = { ...(s.result as object), more: true };
    await syncBankFinals(NOW);
    expect(s.saved).toHaveLength(1);
  });
  it("the slot follows the owner's interval (a changed number takes effect at once) and the owner can switch the job off", () => {
    expect(finalsSlot(NOW, 10)).not.toBe(finalsSlot(new Date(NOW.getTime() + 10 * 60_000), 10));
    expect(finalsSlot(NOW, 10)).toBe(finalsSlot(new Date(NOW.getTime() + 60_000), 10));
    expect(WORKER_JOB_KEYS).toContain("bank.finals");
  });
});
