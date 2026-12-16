/** Item 14 (D271): the work log of each executor and the final videos going to the bank's two sheets. Invented ids, names and numbers. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK } from "@/core/bank-table";

const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  workflows: [] as Record<string, any>[],
  runs: [] as Record<string, any>[],
  jobRuns: new Map<string, Record<string, any>>(),
  sheets: {} as Record<string, { headers: string[]; rows: Record<string, string>[]; truncated?: boolean }>,
  appended: [] as { ref: string; rows: string[][] }[],
  drive: true,
}));
vi.mock("@/server/db", () => ({
  db: {
    workflow: { findMany: async () => h.workflows },
    workflowRun: {
      groupBy: async (a: { where: { workflowId: { in: string[] } } }) => {
        const m = new Map<string, number>();
        for (const r of h.runs.filter((x) => a.where.workflowId.in.includes(x.workflowId))) m.set(`${r.workflowId}|${r.status}`, (m.get(`${r.workflowId}|${r.status}`) ?? 0) + 1);
        return [...m].map(([k, n]) => ({ workflowId: k.split("|")[0], status: k.split("|")[1], _count: { _all: n } }));
      },
    },
    jobRun: { findUnique: async (a: { where: { job_slot: { job: string; slot: string } } }) => h.jobRuns.get(`${a.where.job_slot.job}|${a.where.job_slot.slot}`) ?? null },
    setting: { upsert: async (a: { update: { value: unknown } }) => void (h.settings["work.log"] = a.update.value) },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : k === "bank.table" ? DEFAULT_BANK : null) }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => (h.drive ? { account: {} } : null) }));
vi.mock("@/adapters/sheets", async () => {
  const real = await vi.importActual<typeof import("@/adapters/sheets")>("@/adapters/sheets");
  return {
    ...real,
    readRowsPaged: async (_o: unknown, ref: string) => ({ truncated: false, ...(h.sheets[ref] ?? { headers: [], rows: [] }) }),
    appendRows: async (_o: unknown, ref: string, rows: string[][]) => (h.appended.push({ ref, rows }), rows.length),
  };
});

import { entryText, executorMatches, rowsForSheet, tallyRuns, withEntry, workLogOf, WORK_LOG_KEEP, type WorkLogEntry } from "@/core/work-log";
import { planRegistration } from "@/core/video-pull";
import { appendFinalsToSheets, pullSettled, readWorkLog, writeWorkLog } from "@/server/work-log";

const cols = DEFAULT_BANK.columns;
const HEAD = [cols.number, "ملاحظة", cols.product, cols.status];
const typed = (over: Record<string, unknown> = {}) => ({ ...DEFAULT_BANK, sheets: { SY: "sy-sheet-id-xx!بنك الفيديوهات", JO: "jo-sheet-id-xx!بنك" }, words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"] }, ...over });
const entry = (over: Partial<WorkLogEntry> = {}): WorkLogEntry => ({ day: "2026-12-14", doer: "muse", at: "2026-12-14T15:00:00.000Z", runs: null, workflows: [], pieces: null, registered: null, appended: null, note: null, ...over });

describe("pure", () => {
  it("a run's status falls in one bucket; an unknown status is not counted", () => {
    expect(tallyRuns(["ok", "ok", "failed", "lost", "missed", "skipped", "running", "waiting", "queued", "weird"])).toEqual({ ok: 2, failed: 1, missed: 2, skipped: 1, open: 3 });
  });
  it("a doer's workflows are the ones whose executor is it (claude = any claude_*)", () => {
    expect(executorMatches("muse", "muse")).toBe(true);
    expect(executorMatches("muse", "hermes")).toBe(false);
    expect(executorMatches("claude", "claude_mcp")).toBe(true);
    expect(executorMatches("claude", "n8n")).toBe(false);
  });
  it("the list keeps one entry per doer per day (a re-run replaces it) and at most 90", () => {
    const a = withEntry([], entry());
    expect(withEntry(a, entry({ at: "2026-12-14T16:00:00.000Z", registered: 3 }))).toHaveLength(1);
    let l: WorkLogEntry[] = [];
    for (let i = 0; i < WORK_LOG_KEEP + 5; i++) l = withEntry(l, entry({ day: `2027-01-${String(1 + (i % 28)).padStart(2, "0")}`, doer: (["muse", "hermes", "claude"] as const)[i % 3], at: new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString() }));
    expect(l.length).toBeLessThanOrEqual(WORK_LOG_KEEP);
  });
  it("a stored list is cleaned: only the right shape, numbers never negative", () => {
    const l = workLogOf({ entries: [entry({ runs: { ok: 2, failed: -1, missed: 0, skipped: 0, open: 0 } }), { day: "x", doer: "muse", at: "z" }, null] });
    expect(l).toHaveLength(1);
    expect(l[0]!.runs!.failed).toBe(0);
    expect(workLogOf(null)).toEqual([]);
  });
  it("the sentence says «—» for what could not be read, never 0", () => {
    expect(entryText(entry(), "ميوز")).toContain("التشغيلات —");
    expect(entryText(entry(), "ميوز")).toContain("قطع —");
    expect(entryText(entry({ runs: { ok: 2, failed: 1, missed: 0, skipped: 0, open: 0 }, pieces: { clip: 4, hook: 2, voice: 1, scenario: 1, video: 3 }, appended: { SY: 3, JO: null } }), "ميوز")).toContain("2 تشغيلة خلصت · 1 فشلت");
    expect(entryText(entry({ appended: { SY: 3, JO: null } }), "ميوز")).toContain("سوريا 3 · الأردن —");
  });
  it("a row goes in the sheet's own columns with the owner's «new» word; a number the sheet has, or a repeat, is left out", () => {
    const rows = rowsForSheet(HEAD, cols, "جديد", [{ number: "AA_V012", productCode: "AA" }, { number: "AA_V013", productCode: "AA" }, { number: "AA_V013", productCode: "AA" }], new Set(["AA|12"]))!;
    expect(rows).toEqual([["AA_V013", "", "AA", "جديد"]]);
  });
  it("a sheet without one of the three columns, or no «new» word typed, is not written to", () => {
    expect(rowsForSheet(["x", cols.product], cols, "جديد", [{ number: "AA_V1", productCode: "AA" }], new Set())).toBeNull();
    expect(rowsForSheet(HEAD, cols, " ", [{ number: "AA_V1", productCode: "AA" }], new Set())).toBeNull();
  });
  it("a piece the bank table cannot read back is never written (it would be added again at every registration)", () => {
    const rows = rowsForSheet(HEAD, cols, "جديد", [{ number: "AA_V012", productCode: "AA_LONG-CODE_OVER_TWELVE" }, { number: "=AA_V013", productCode: "AA" }, { number: "AA_V014", productCode: "AA" }, { number: "nonumber", productCode: "AA" }], new Set())!;
    expect(rows).toEqual([["AA_V014", "", "AA", "جديد"]]);
  });
  it("the plan carries every valid final video (in the bank or not), capped", () => {
    const p = planRegistration([{ number: "AA_V1", kind: "video", productCode: "AA" }, { number: "AA_V2", kind: "video", productCode: "AA" }, { number: "AA_C1", kind: "clip", productCode: "AA" }], new Set(["AA_V1"]), 1);
    expect(p.finals.map((x) => x.number)).toEqual(["AA_V1"]);
    expect(p.register.map((x) => x.number)).toEqual(["AA_V2"]);
    expect(p.known).toBe(1);
  });
});

describe("the sheets part", () => {
  beforeEach(() => {
    h.settings = {};
    h.sheets = {};
    h.appended = [];
    h.drive = true;
  });
  const fin = [{ number: "AA_V012", productCode: "AA" }, { number: "AA_V013", productCode: "AA" }];
  it("nothing typed = nothing written, and it says why (no Google call needed)", async () => {
    expect((await appendFinalsToSheets(fin)).note).toMatch(/رابط شيت/);
    h.settings["bank.table"] = typed({ words: { fresh: [], running: [], done: [] } });
    expect((await appendFinalsToSheets(fin)).note).toMatch(/كلمة «جديد»/);
    h.settings["bank.table"] = typed();
    h.drive = false;
    expect((await appendFinalsToSheets(fin)).note).toMatch(/جوجل/);
    process.env.MOCK_MODE = "1";
    try {
      h.drive = true;
      expect((await appendFinalsToSheets(fin)).note).toMatch(/التجريبي/);
    } finally {
      delete process.env.MOCK_MODE;
    }
    expect(h.appended).toEqual([]);
    expect(await appendFinalsToSheets([])).toEqual({ appended: null, note: null });
  });
  it("B9: with the sheets switched off nothing is written and the sentence says so", async () => {
    h.settings["bank.table"] = typed();
    h.settings["sheets.off"] = true;
    expect((await appendFinalsToSheets(fin)).note).toMatch(/الشيتات مطفية/);
    expect(h.appended).toEqual([]);
    h.settings["sheets.off"] = false;
    expect((await appendFinalsToSheets(fin)).appended).not.toBeNull();
  });
  it("both countries' sheets get the numbers they lack, the tab quoted; the one a sheet has is not written twice", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!بنك الفيديوهات"] = { headers: HEAD, rows: [{ [cols.number]: "AA_V012", [cols.product]: "AA", [cols.status]: "تم" }] };
    h.sheets["jo-sheet-id-xx!بنك"] = { headers: HEAD, rows: [] };
    const r = await appendFinalsToSheets(fin);
    expect(r).toEqual({ appended: { SY: 1, JO: 2 }, note: null });
    expect(h.appended[0]).toEqual({ ref: "sy-sheet-id-xx!'بنك الفيديوهات'", rows: [["AA_V013", "", "AA", "جديد"]] });
    expect(h.appended[1]!.rows).toHaveLength(2);
  });
  it("a sheet with customer data, a truncated one, or one without the columns is not touched and the sentence says which", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!بنك الفيديوهات"] = { headers: HEAD, rows: [{ [cols.number]: "AA_V1", ملاحظة: "اتصل 0944123456" }] };
    h.sheets["jo-sheet-id-xx!بنك"] = { headers: ["a", "b"], rows: [] };
    const r = await appendFinalsToSheets(fin);
    expect(h.appended).toEqual([]);
    expect(r.appended).toEqual({ SY: null, JO: null }); // not touched = «—», never 0
    expect(r.note).toMatch(/بيانات زبون/);
    expect(r.note).toMatch(/أعمدة/);
  });
});

describe("the work log entry", () => {
  const now = new Date("2026-12-14T15:00:00Z"); // 18:00 Amman, the 14th
  beforeEach(() => {
    h.settings = {};
    h.jobRuns.clear();
    h.workflows = [
      { id: "w1", name: "إنتاج أ", executor: "muse" },
      { id: "w2", name: "إنتاج ب", executor: "hermes" },
    ];
    h.runs = [
      { workflowId: "w1", status: "ok" },
      { workflowId: "w1", status: "failed" },
      { workflowId: "w2", status: "ok" },
    ];
  });
  it("counts only that doer's runs and names the workflows", async () => {
    const r = await writeWorkLog("muse", now);
    expect(r).toEqual({ saved: true, day: "2026-12-14", runs: 2 });
    const e = (await readWorkLog())[0]!;
    expect(e).toMatchObject({ doer: "muse", workflows: ["إنتاج أ"], runs: { ok: 1, failed: 1 }, pieces: null, registered: null, appended: null });
  });
  it("takes the registration's own result when it ran, and a re-run of the same day replaces the entry", async () => {
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "ok", stats: { registered: 3, pieces: { clip: 4, hook: 2, voice: 1, scenario: 1, video: 3 }, sheets: { appended: { SY: 3, JO: 3 }, note: null } } });
    await writeWorkLog("muse", now);
    await writeWorkLog("muse", new Date(now.getTime() + 60_000));
    const list = await readWorkLog();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ registered: 3, pieces: { video: 3, clip: 4 }, appended: { SY: 3, JO: 3 } });
  });
  it("a registration that did not run (no door) leaves pieces and registered «—» (null), never zero", async () => {
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "failed", stats: null });
    await writeWorkLog("muse", now);
    expect((await readWorkLog())[0]).toMatchObject({ pieces: null, registered: null });
  });
  it("a piece count the run did not carry makes the whole set «—», never 0", async () => {
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "ok", stats: { registered: 1, pieces: { clip: 4, hook: 2 }, sheets: { appended: { SY: 1 }, note: null } } });
    await writeWorkLog("muse", now);
    expect((await readWorkLog())[0]).toMatchObject({ pieces: null, registered: 1, appended: { SY: 1, JO: null } });
  });
  it("the entry waits for the registration to settle (ok, or failed after its last try); door closed = settled", async () => {
    expect(await pullSettled("muse", "2026-12-14", false, 2)).toBe(true);
    expect(await pullSettled("muse", "2026-12-14", true, 2)).toBe(false); // not run yet
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "failed", attempt: 1, stats: null });
    expect(await pullSettled("muse", "2026-12-14", true, 2)).toBe(false); // it will be tried again
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "failed", attempt: 3, stats: null });
    expect(await pullSettled("muse", "2026-12-14", true, 2)).toBe(true);
    h.jobRuns.set("video.pull|2026-12-14:muse", { status: "ok", attempt: 1, stats: {} });
    expect(await pullSettled("muse", "2026-12-14", true, 2)).toBe(true);
  });
});
