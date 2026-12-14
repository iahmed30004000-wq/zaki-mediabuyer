/**
 * v7 · 9-C (D280): the business lines ON a task. The owner's form (the PATCH road) sets them against the lines that exist and the change is audited with the line before and after; a task with no line is still listed and still saves;
 * a push never makes, sets or clears a line (nothing in `push_jobs` names one yet). The page's label and gate (owner only, nothing when the read of the lines failed) are read in review, not rendered here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

const hh = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  hh.db = makeFakeDb();
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void hh.audits.push(a) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

import { normalizeName } from "@/core/result-types";
import { LinesPick } from "@/components/tasks/lines-pick";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { RunRefused, updateWorkflow } from "@/server/workflows";

const owner = { type: "user" as const, id: "u1" };
const agent = { type: "agent" as const, id: "mcp:Claude" };
const wf = (key: string): Record<string, any> => (hh.db.workflow as unknown as { rows: Record<string, any>[] }).rows.find((w) => w.key === key)!;
const line = (key: string, nameAr: string, extra: Record<string, unknown> = {}) => hh.db.businessLine.create({ data: { key, nameAr, nameNorm: normalizeName(nameAr), ...extra } });

beforeEach(async () => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  hh.audits.length = 0;
  await line("la", "خط أ");
  await line("lb", "خط ب");
  await line("lh", "خط مخفي", { hidden: true });
  await hh.db.workflow.create({ data: { key: "jb", name: "مهمة", domain: "ads", kind: "recurring" } });
});

describe("the owner's form", () => {
  it("a task with no line saves everything else and stays as it is (never given one)", async () => {
    expect(wf("jb").lines).toEqual([]);
    await updateWorkflow("jb", { countries: [] }, owner).catch(() => undefined);
    expect(wf("jb").lines).toEqual([]);
  });
  it("sets one line, several, or «عام», and takes them off with an empty list; the audit row carries the line before and after", async () => {
    await updateWorkflow("jb", { lines: ["la", "lb", "la"] }, owner);
    expect(wf("jb").lines).toEqual(["la", "lb"]);
    await updateWorkflow("jb", { lines: ["all"] }, owner);
    expect(wf("jb").lines).toEqual(["all"]);
    await updateWorkflow("jb", { lines: [] }, owner);
    expect(wf("jb").lines).toEqual([]);
    const updates = hh.audits.filter((a) => a[1] === "workflow.update");
    expect(updates).toHaveLength(3);
    expect(updates[0]![3]).toMatchObject({ before: { lines: [] }, after: { lines: ["la", "lb"] } });
  });
  it("refuses a line that does not exist or is hidden, «عام» mixed with a line, and too many, each with a sentence — nothing is saved", async () => {
    for (const bad of [["nope"], ["lh"], ["all", "la"], Array.from({ length: 9 }, (_, i) => `k${i}`)]) {
      await expect(updateWorkflow("jb", { lines: bad }, owner), JSON.stringify(bad)).rejects.toBeInstanceOf(Error);
    }
    await expect(updateWorkflow("jb", { lines: ["nope"] }, owner)).rejects.toBeInstanceOf(RunRefused);
    await expect(updateWorkflow("jb", { lines: Array.from({ length: 9 }, (_, i) => `k${i}`) }, owner)).rejects.toThrow("أكتر من 8 خطوط");
    expect(wf("jb").lines).toEqual([]);
  });
  it("an agent never sets a line, even through the shared function", async () => {
    await expect(updateWorkflow("jb", { lines: ["la"] }, agent)).rejects.toThrow("بيكتبو شخص مسجّل");
    expect(wf("jb").lines).toEqual([]);
  });
  it("a line the owner hid later stays on the task and can be kept in a save, never added", async () => {
    wf("jb").lines = ["lh"];
    await updateWorkflow("jb", { lines: ["lh", "la"] }, owner);
    expect(wf("jb").lines).toEqual(["lh", "la"]);
    await expect(updateWorkflow("jb", { lines: ["lh", "lh2"] }, owner)).rejects.toBeInstanceOf(RunRefused);
  });
});

describe("a push", () => {
  it("never makes, sets or clears a line: a task that has one keeps it, and the push has no field for one", async () => {
    wf("jb").lines = ["la"];
    expect(PushJobsInput.safeParse({ jobs: [{ key: "jb", name: "مهمة", domain: "ads", kind: "recurring", lines: ["lb"] }] }).success).toBe(false);
    await upsertJobs(PushJobsInput.parse({ jobs: [{ key: "jb", name: "مهمة جديدة", domain: "ads", kind: "recurring" }] }), agent, new Date("2026-12-03T10:00:00.000Z"));
    expect(wf("jb").lines).toEqual(["la"]);
    expect(hh.db.businessLine.rows).toHaveLength(3);
  });
});

describe("the picker", () => {
  const offered = [{ key: "la", nameAr: "خط أ" }, { key: "lb", nameAr: "خط ب" }];
  it("lists the lines on offer and «عام», and says where to add lines when there are none", () => {
    const html = render(h(LinesPick, { jobKey: "jb", lines: [], offered, kept: [] }));
    for (const w of ["الخط", "خط أ", "خط ب", "عام"]) expect(html).toContain(w);
    expect(render(h(LinesPick, { jobKey: "jb", lines: [], offered: [], kept: [] }))).toContain("خطوط العمل");
  });
  it("keeps a retired line the task carries visible, and «عام» disables the others", () => {
    const html = render(h(LinesPick, { jobKey: "jb", lines: ["lh"], offered, kept: [{ key: "lh", nameAr: "خط مخفي" }] }));
    expect(html).toContain("خط مخفي");
    const general = render(h(LinesPick, { jobKey: "jb", lines: ["all"], offered, kept: [] }));
    expect(general.match(/disabled=""/g)?.length).toBe(3);
  });
});
