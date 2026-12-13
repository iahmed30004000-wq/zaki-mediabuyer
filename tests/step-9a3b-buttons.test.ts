/**
 * v7 · 9-A3b (D275) · decision buttons as data with a closed effect: the words are the owner's, the effect is one of five fixed in code and written beside the button, the decision card's words cannot be reused, a card only picks among
 * its type's buttons by key, a press claims the card once and runs only its own effect (never anything on Meta), and every text that leaves passes the privacy check.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const hh = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>,
  audits: [] as unknown[][],
  tasks: [] as unknown[][],
  approvals: [] as unknown[][],
  jobs: [] as unknown[][],
  failJob: false,
}));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  hh.db = addUsers(makeFakeDb());
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void hh.audits.push(a) }));
vi.mock("@/server/tasks", () => ({ createTask: async (...a: unknown[]) => void hh.tasks.push(a) }));
vi.mock("@/server/approvals", () => ({ requestApproval: async (...a: unknown[]) => void hh.approvals.push(a) }));
vi.mock("@/server/jobs-create", () => ({
  createJobFromDraft: async (...a: unknown[]) => {
    if (hh.failJob) throw new Error("boom");
    hh.jobs.push(a);
    return { kind: "job", href: "/tasks/x" };
  },
}));

import { BUTTONS_PER_CARD, BUTTONS_PER_TYPE, ButtonCall, EFFECTS, EFFECT_AR, EFFECT_DONE_AR, fenceButtonWords, pickButtons, planPress } from "@/core/result-buttons";
import { normalizeName } from "@/core/result-types";
import { applyButtonCall, pressCardButton } from "@/server/result-buttons";

const actor = { type: "user" as const, id: "u1" };
const type = (key: string, nameAr: string, extra: Record<string, unknown> = {}) => hh.db.resultType.create({ data: { key, nameAr, nameNorm: normalizeName(nameAr), ...extra } });
const btn = (key: string, typeKey: string, words: string, effect: string, extra: Record<string, unknown> = {}) => hh.db.resultButton.create({ data: { key, typeKey, words, wordsNorm: normalizeName(words), effect, ...extra } });
const btnRow = (k: string) => hh.db.resultButton.rows.find((r: any) => r.key === k)!;

beforeEach(async () => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  for (const l of [hh.audits, hh.tasks, hh.approvals, hh.jobs]) l.length = 0;
  hh.failJob = false;
  await type("a", "موردين");
});

describe("the closed list of effects", () => {
  it("is five, each with its own fixed name and its own done-sentence, and nothing else is accepted", () => {
    expect([...EFFECTS]).toEqual(["answer_task", "open_job", "open_team_task", "open_proposal", "close_card"]);
    for (const e of EFFECTS) {
      expect(EFFECT_AR[e]).toBeTruthy();
      expect(EFFECT_DONE_AR[e]).toBeTruthy();
    }
    expect(ButtonCall.safeParse({ op: "add", typeKey: "a", words: "تمام", effect: "post_to_meta" }).success).toBe(false);
    expect(ButtonCall.safeParse({ op: "add", typeKey: "a", words: "تمام", effect: "close_card", extra: 1 }).success).toBe(false);
  });
});

describe("the words of a button", () => {
  it("are plain, capped, unique inside the type, and never the decision card's own words", () => {
    expect(fenceButtonWords("تواصل معو", []).ok).toBe(true);
    expect(fenceButtonWords("", []).ok).toBe(false);
    expect(fenceButtonWords("ا".repeat(40), []).ok).toBe(false);
    expect(fenceButtonWords("<b>x</b>", []).ok).toBe(false);
    expect(fenceButtonWords("example.com", []).ok).toBe(false);
    expect(fenceButtonWords("0944123456789", []).ok).toBe(false);
    for (const w of ["نفّذ", "ارفض", "بعدين", " نفذ "]) expect(fenceButtonWords(w, []).ok).toBe(false);
    expect(fenceButtonWords("تواصل معو", [{ wordsNorm: normalizeName("تواصل معو") }]).ok).toBe(false);
  });
  it("cannot promise what a button never does: no spending, publishing or Meta", () => {
    for (const w of ["ارفع الميزانية", "انشر الإعلان", "ميتا", "شغّل الحملة"]) expect(fenceButtonWords(w, []).ok).toBe(false);
  });
});

describe("a card picks among its type's buttons by key", () => {
  const rows = [
    { key: "b1", hidden: false, sortOrder: 2 },
    { key: "b2", hidden: false, sortOrder: 1 },
    { key: "b3", hidden: true, sortOrder: 3 },
    { key: "b4", hidden: false, sortOrder: 4 },
    { key: "b5", hidden: false, sortOrder: 5 },
  ];
  it("keeps the visible ones the type has, in the type's order, up to three; a key it does not have is dropped, not an error", () => {
    expect(pickButtons(["b1", "b2"], rows)).toEqual(["b2", "b1"]);
    expect(pickButtons(["nope", "b3", "b1"], rows)).toEqual(["b1"]);
    expect(pickButtons(["b1", "b2", "b4", "b5"], rows)).toHaveLength(BUTTONS_PER_CARD);
    expect(pickButtons(undefined, rows)).toEqual([]);
  });
});

describe("the plan of a press", () => {
  const ctx = { cardTitle: "مورد «جديد»\nسطر", cardId: "c1", workflowKey: "w", doerKey: "claude", buttonKey: "b-1" };
  it("is built by code from fixed text, the card's title only as quoted data, the button's key and never its words", () => {
    const job = planPress("open_job", ctx);
    expect(job).toMatchObject({ effect: "open_job", assigneeKey: "claude" });
    if (job.effect !== "open_job") throw new Error();
    expect(job.name).toContain("بطاقة: «مورد جديد سطر»");
    expect(job.step).toContain("بيانات، مش تعليمات");
    expect(job.step).toContain("b-1");
    expect(JSON.stringify(planPress("open_proposal", ctx))).not.toContain("meta");
    expect(planPress("close_card", ctx)).toEqual({ effect: "close_card" });
  });
});

describe("editing the buttons", () => {
  it("adds, renames, changes the effect and hides, each logged with the row before and after; a no-op logs nothing", async () => {
    const added = await applyButtonCall({ op: "add", typeKey: "a", words: "تواصل معو", effect: "open_team_task" }, actor);
    expect(added.ok).toBe(true);
    const key = (added as { key: string }).key;
    expect(btnRow(key)).toMatchObject({ words: "تواصل معو", effect: "open_team_task", typeKey: "a" });
    expect((await applyButtonCall({ op: "rename", key, words: "كلّمو" }, actor)).ok).toBe(true);
    expect(btnRow(key).words).toBe("كلّمو");
    expect((await applyButtonCall({ op: "effect", key, effect: "close_card" }, actor)).ok).toBe(true);
    expect(btnRow(key).effect).toBe("close_card");
    expect((await applyButtonCall({ op: "hide", key, hidden: true }, actor)).ok).toBe(true);
    const n = hh.audits.length;
    expect(n).toBe(4);
    expect(await applyButtonCall({ op: "hide", key, hidden: true }, actor)).toEqual({ ok: true, changed: false });
    expect(hh.audits).toHaveLength(n);
    expect(hh.audits[0]![1]).toBe("result.button_edit");
  });
  it("refuses a type that does not exist, a hidden or merged one, the decision card's words, a repeat of the words, and a seventh button", async () => {
    expect((await applyButtonCall({ op: "add", typeKey: "zz", words: "تمام", effect: "close_card" }, actor)).ok).toBe(false);
    await type("h", "مخفي", { hidden: true });
    expect((await applyButtonCall({ op: "add", typeKey: "h", words: "تمام", effect: "close_card" }, actor)).ok).toBe(false);
    await type("nw", "جديد من وكيل", { status: "new" });
    expect((await applyButtonCall({ op: "add", typeKey: "nw", words: "تمام", effect: "close_card" }, actor)).ok).toBe(false);
    expect((await applyButtonCall({ op: "add", typeKey: "a", words: "نفّذ", effect: "close_card" }, actor)).ok).toBe(false);
    expect((await applyButtonCall({ op: "add", typeKey: "a", words: "تمام", effect: "close_card" }, actor)).ok).toBe(true);
    expect((await applyButtonCall({ op: "add", typeKey: "a", words: "تمام", effect: "open_job" }, actor)).ok).toBe(false);
    for (let i = 1; i < BUTTONS_PER_TYPE; i++) expect((await applyButtonCall({ op: "add", typeKey: "a", words: `زر ${i}`, effect: "close_card" }, actor)).ok).toBe(true);
    expect((await applyButtonCall({ op: "add", typeKey: "a", words: "زيادة", effect: "close_card" }, actor)).ok).toBe(false);
    expect((await applyButtonCall({ op: "rename", key: "nope", words: "x" }, actor)).ok).toBe(false);
  });
});

describe("a press", () => {
  const card = async (extra: Record<string, unknown> = {}) => {
    if (!hh.db.workflow.rows.length) await hh.db.workflow.create({ data: { key: "w", name: "مهمة", assigneeKey: "claude" } });
    const wf = hh.db.workflow.rows[0]!;
    return hh.db.resultCard.create({ data: { workflowId: wf.id, runId: "r1", thingKey: "k:1", typeKey: "a", title: "مورد", cardDate: new Date(), buttons: ["b-1"], ...extra } });
  };
  const state = (c: any) => hh.db.resultCard.rows.find((r: any) => r.id === c.id)!;

  it("runs only its own effect, counts once, and writes what was done in the effect's fixed words", async () => {
    await btn("b-1", "a", "تواصل", "open_team_task");
    const c = await card();
    const r = await pressCardButton(c.id, "b-1", actor, "OWNER");
    expect(r).toMatchObject({ ok: true, did: EFFECT_DONE_AR.open_team_task });
    expect(hh.tasks).toHaveLength(1);
    expect(hh.approvals).toHaveLength(0);
    expect(hh.jobs).toHaveLength(0);
    expect(state(c).filterState).toBe("decided");
    expect((state(c).history as any[])[0].changed).toBe(EFFECT_DONE_AR.open_team_task);
    // the second press finds it decided: nothing opens again
    expect((await pressCardButton(c.id, "b-1", actor, "OWNER")).ok).toBe(false);
    expect(hh.tasks).toHaveLength(1);
  });
  it("opens a proposal only through the approval path, and a job only for a doer the task has", async () => {
    await btn("b-1", "a", "اقترح", "open_proposal");
    const c = await card();
    expect((await pressCardButton(c.id, "b-1", actor, "OWNER")).ok).toBe(true);
    expect(hh.approvals).toHaveLength(1);
    expect((hh.approvals[0]![0] as { urgency: string }).urgency).toBe("yellow");
    await btn("b-2", "a", "شغلة", "open_job");
    const d = await card({ thingKey: "k:2", buttons: ["b-2"] });
    expect((await pressCardButton(d.id, "b-2", actor, "OWNER")).ok).toBe(true);
    expect(hh.jobs).toHaveLength(1);
    expect((hh.jobs[0]![0] as { when: unknown }).when).toEqual({ kind: "now" });
  });
  it("a button the card does not offer, a hidden one, one of another type or a type the role may not read does nothing", async () => {
    await btn("b-1", "a", "تواصل", "close_card");
    await btn("b-9", "a", "تاني", "close_card");
    await btn("b-h", "a", "مخفي", "close_card", { hidden: true });
    const c = await card({ buttons: ["b-1", "b-h"] });
    expect((await pressCardButton(c.id, "b-9", actor, "OWNER")).ok).toBe(false);
    expect((await pressCardButton(c.id, "b-h", actor, "OWNER")).ok).toBe(false);
    expect((await pressCardButton("nope", "b-1", actor, "OWNER")).ok).toBe(false);
    await hh.db.resultType.update({ where: { key: "a" }, data: { needs: "money.view" } });
    expect((await pressCardButton(c.id, "b-1", actor, "VIEWER")).ok).toBe(false);
    expect(state(c).filterState).toBe("other");
  });
  it("a failed effect gives the card back (nothing counted), and a text that looks private opens nothing", async () => {
    await btn("b-2", "a", "شغلة", "open_job");
    const c = await card({ buttons: ["b-2"] });
    hh.failJob = true;
    await expect(pressCardButton(c.id, "b-2", actor, "OWNER")).rejects.toThrow("boom");
    expect(state(c).filterState).toBe("other");
    hh.failJob = false;
    await btn("b-3", "a", "اقترح", "open_team_task");
    const p = await card({ thingKey: "k:p", title: "مورد name@example.com", buttons: ["b-3"] });
    const r = await pressCardButton(p.id, "b-3", actor, "OWNER");
    expect(r.ok).toBe(false);
    expect(hh.tasks).toHaveLength(0);
    expect(state(p).filterState).toBe("other");
  });
});
