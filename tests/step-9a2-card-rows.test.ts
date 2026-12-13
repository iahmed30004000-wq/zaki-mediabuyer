/**
 * v7 · 9-A2 (D273) · result cards as rows of their own: the pure rules (filter state, one card per thing, history, sources add up, the tally), `log_run` writing the rows in the run's own transaction (the type and the
 * sources a card names are fenced), the press counted once, the backfill that copies the old cards, and who sees which tally. Numbers here are small and synthetic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const hh = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  hh.db = addUsers(makeFakeDb());
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/topics", () => ({ loadBook: async () => ({}) }));

import { CardsInput, normalizeCards } from "@/core/result-cards";
import { HISTORY_PER_CARD, cardRow, filterStateOf, mergeSources, tallyAdds, thingKeyOf, withoutSource } from "@/core/result-card-rows";
import { backfillPending, backfillResultCards, loadSourceTally, recordCardPress } from "@/server/result-cards";
import { LogRunInput, RunRefused, logRun } from "@/server/workflows";

const NOW = new Date("2026-11-22T10:00:00.000Z");
const actor = { type: "agent" as const, id: "mcp:Claude" };
const call = (input: Parameters<typeof logRun>[0], now = NOW) => logRun(input, actor, "mcp", now, { actorKey: "claude" });
const card = (over: Record<string, unknown> = {}) => ({ title: "مصنع العبوات الأول", key: "supplier:a.test", state: "new", ...over });
const input = (over: Record<string, unknown> = {}) => LogRunInput.parse({ job: "hunt", ref: "r1", status: "running", cards: [card()], ...over });
const cardRows = () => hh.db.resultCard.rows;
const days = () => hh.db.resultSourceDay.rows;

beforeEach(async () => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await hh.db.workflow.create({ data: jobRow("hunt", ["read"], { domain: "ops" }) });
  await hh.db.resultType.create({ data: { key: "supplier", nameAr: "مورد", nameNorm: "مورد", sortOrder: 1 } });
});

describe("the pure rules", () => {
  it("a decision asked and not made is «waiting», a pressed card is «decided» (it wins), a danger or a failed run is «problem»", () => {
    expect(filterStateOf("needs_decision")).toBe("waiting");
    expect(filterStateOf("needs_decision", { pressed: true })).toBe("decided");
    expect(filterStateOf("danger")).toBe("problem");
    expect(filterStateOf("fyi", { runFailed: true })).toBe("problem");
    expect(filterStateOf("new")).toBe("other");
  });
  it("the same key is the same thing; a card with no key is the place it holds in its run", () => {
    expect(thingKeyOf("run1", 0, "supplier:a.test")).toBe("k:supplier:a.test");
    expect(thingKeyOf("run1", 2, null)).toBe("r:run1:2");
  });
  it("a thing found again keeps its history newest first, one entry per run, capped", () => {
    const [c] = normalizeCards(CardsInput.parse([card()]));
    const ctx = { workflowId: "w", index: 0, typeKey: "supplier", runFailed: false, existing: null as never };
    let row = cardRow(c!, { ...ctx, kind: "", runId: "run1", at: new Date("2026-11-01T00:00:00Z") });
    expect(row.history).toHaveLength(1);
    const again = (runId: string, day: number) => cardRow(c!, { ...ctx, kind: "", runId, at: new Date(Date.UTC(2026, 10, day)), existing: { id: "x", typeKey: "supplier", filterState: "other", history: row.history, sourceKeys: [] } });
    row = again("run2", 2);
    row = again("run2", 3); // the same run again replaces its own entry
    expect(row.history.map((h) => h.runId)).toEqual(["run2", "run1"]);
    for (let i = 3; i < 40; i++) row = again(`run${i}`, (i % 27) + 1);
    expect(row.history).toHaveLength(HISTORY_PER_CARD);
    expect(row.history[0]!.runId).toBe("run39");
  });
  it("a pressed card stays decided when it lands again", () => {
    const [c] = normalizeCards(CardsInput.parse([card({ state: "needs_decision" })]));
    const row = cardRow(c!, { workflowId: "w", runId: "r2", index: 0, typeKey: "", kind: "", runFailed: false, at: NOW, existing: { id: "x", typeKey: "", filterState: "decided", history: [], sourceKeys: [] } });
    expect(row.filterState).toBe("decided");
  });
  it("sources add up and none is overwritten; a card with none has the «—» row until a real one arrives", () => {
    expect(mergeSources([], [])).toEqual({ add: [""], drop: [] });
    expect(mergeSources([""], [])).toEqual({ add: [], drop: [] });
    expect(mergeSources([""], ["s-a"])).toEqual({ add: ["s-a"], drop: [""] });
    expect(mergeSources(["s-a"], ["s-b", "s-a"])).toEqual({ add: ["s-b"], drop: [] });
  });
  it("the tally is one add per type and source, however many cards the run landed", () => {
    expect(tallyAdds([{ typeKey: "t", sourceKey: "a" }, { typeKey: "t", sourceKey: "a" }, { typeKey: "t", sourceKey: "" }])).toEqual([
      { typeKey: "t", sourceKey: "a", cards: 2 },
      { typeKey: "t", sourceKey: "", cards: 1 },
    ]);
    expect(withoutSource([{ sourceKey: "", cards: 3 }, { sourceKey: "a", cards: 5 }])).toBe(3);
  });
  it("what an agent may write on a card is bounded: type 40, three sources of 40, three https links; a kind is optional", () => {
    expect(CardsInput.safeParse([card({ type: "ا".repeat(41) })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ sources: ["a", "b", "c", "d"] })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ links: ["https://a.test", "https://b.test", "https://c.test", "https://d.test"] })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ links: ["http://a.test"] })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ kind: "supplier" })]).success).toBe(true);
    expect(CardsInput.safeParse([card()]).success).toBe(true);
  });
});

describe("log_run writes the rows with the run", () => {
  it("a card becomes a row of its task, with its type (the kind's own), its date and the «—» source; the tally counts it once", async () => {
    await call(input({ cards: [card({ kind: "supplier" })] }));
    expect(cardRows()).toHaveLength(1);
    expect(cardRows()[0]).toMatchObject({ typeKey: "supplier", kind: "supplier", filterState: "other", thingKey: "k:supplier:a.test" });
    expect(hh.db.resultCardSource.rows.map((r: any) => r.sourceKey)).toEqual([""]);
    expect(days()).toHaveLength(1);
    expect(days()[0]).toMatchObject({ typeKey: "supplier", sourceKey: "", day: "2026-11-22", cards: 1 });
  });
  it("the same call twice is the same rows and counts nothing twice", async () => {
    await call(input());
    await call(input());
    expect(cardRows()).toHaveLength(1);
    expect(days()[0]!.cards).toBe(1);
  });
  it("a card that names sources: new names become «new» sources (owner-only) and the card keeps every source that brought it", async () => {
    await call(input({ cards: [card({ sources: ["صفحة الإعلانات الأعلى"] })] }));
    const src = hh.db.resultSource.rows;
    expect(src).toHaveLength(1);
    expect(src[0]).toMatchObject({ status: "new", origin: "agent" });
    await call(input({ ref: "r2", cards: [card({ sources: ["بحث إنستغرام"] })] }));
    expect(cardRows()).toHaveLength(1); // the same thing
    expect(hh.db.resultCardSource.rows.map((r: any) => r.sourceKey).sort()).toEqual(hh.db.resultSource.rows.map((r: any) => r.key).sort());
    expect(days().reduce((n: number, r: any) => n + r.cards, 0)).toBe(2);
    expect(cardRows()[0]!.history).toHaveLength(2);
  });
  it("a source that arrives after a «—» card takes its place and the «—» row goes", async () => {
    await call(input());
    await call(input({ ref: "r2", cards: [card({ sources: ["موقع تسوّق"] })] }));
    expect(hh.db.resultCardSource.rows.map((r: any) => r.sourceKey)).not.toContain("");
  });
  it("a task that names its types takes only those; a card naming another is refused with a sentence and nothing is written", async () => {
    await hh.db.workflow.update({ where: { key: "hunt" }, data: { resultTypes: ["supplier"] } });
    await call(input({ cards: [card({ type: "مورد" })] }));
    expect(cardRows()[0]!.typeKey).toBe("supplier");
    await expect(call(input({ ref: "r2", cards: [card({ key: "x", type: "نوع غريب" })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(cardRows()).toHaveLength(1);
    expect(hh.db.resultType.rows).toHaveLength(1);
  });
  it("a task that names none lets a card name a type nobody met: it starts «new» for the owner only, and the card goes under it", async () => {
    await call(input({ cards: [card({ type: "منتجات رقمية" })] }));
    const created = hh.db.resultType.rows.find((r: any) => r.origin === "agent");
    expect(created).toMatchObject({ status: "new", origin: "agent" });
    expect(cardRows()[0]!.typeKey).toBe(created!.key);
  });
  it("a name that is a phone number is refused before anything is written (the same filter as every text an agent sends)", async () => {
    await expect(call(input({ cards: [card({ sources: ["0791234567"] })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(cardRows()).toHaveLength(0);
  });
  it("a link with a user name or password is refused (as the details link is)", async () => {
    await expect(call(input({ cards: [card({ links: ["https://user:pw@a.test/x"] })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(cardRows()).toHaveLength(0);
  });
  it("one bad name in a call leaves no «new» type or source behind from the good ones", async () => {
    await expect(call(input({ cards: [card({ type: "منتجات رقمية", sources: ["موقع تسوّق", "0791234567"] })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(hh.db.resultSource.rows).toHaveLength(0);
    expect(hh.db.resultType.rows).toHaveLength(1);
  });
  it("a re-logged run with other keys leaves no row of the old keys", async () => {
    await call(input({ cards: [card({ key: "a" }), card({ key: "b" })] }));
    await call(input({ cards: [card({ key: "c" })] }));
    expect(cardRows().map((r: any) => r.thingKey)).toEqual(["k:c"]);
  });
  it("keyless cards of a run that sends fewer the second time leave no stale row", async () => {
    await call(input({ cards: [card({ key: undefined, title: "أ" }), card({ key: undefined, title: "ب" })] }));
    expect(cardRows()).toHaveLength(2);
    await call(input({ cards: [card({ key: undefined, title: "أ" })] }));
    expect(cardRows()).toHaveLength(1);
  });
  it("an empty list of cards takes the run's rows with it", async () => {
    await call(input({ cards: [card({ key: "a" }), card({ key: "b" })] }));
    expect(cardRows()).toHaveLength(2);
    await call(input({ cards: [] }));
    expect(cardRows()).toHaveLength(0);
  });
  it("the cards of a run that ended are not rewritten, and no row is", async () => {
    await call(input({ status: "ok", finished_at: new Date(NOW.getTime() + 1000).toISOString() }));
    await call(input({ status: "ok", cards: [card({ title: "غيّرتها" })] }));
    expect(cardRows()[0]!.title).toBe("مصنع العبوات الأول");
  });
  it("a failed run marks its cards «problem»", async () => {
    await call(input({ status: "failed", finished_at: new Date(NOW.getTime() + 1000).toISOString() }));
    expect(cardRows()[0]!.filterState).toBe("problem");
  });
  it("an agent that sends neither kind nor type is accepted: the card reads as a summary, under no type", async () => {
    await call(input());
    expect(cardRows()[0]).toMatchObject({ typeKey: "", kind: "" });
  });
});

describe("the tally counts arrivals once", () => {
  it("the same named source sent again counts once; two cards of one call with the same type and source are one add of 2", async () => {
    await call(input({ cards: [card({ key: "a", kind: "supplier", sources: ["موقع تسوّق"] }), card({ key: "b", kind: "supplier", sources: ["موقع تسوّق"] })] }));
    expect(days()).toHaveLength(1);
    expect(days()[0]!.cards).toBe(2);
    await call(input({ cards: [card({ key: "a", kind: "supplier", sources: ["موقع تسوّق"] })] }));
    expect(days()[0]!.cards).toBe(2);
  });
  it("a pressed card that lands again as «needs_decision» stays decided", async () => {
    await call(input({ cards: [card({ state: "needs_decision" })] }));
    await recordCardPress(cardRows()[0]!.id, NOW);
    await call(input({ ref: "r2", cards: [card({ state: "needs_decision" })] }));
    expect(cardRows()[0]!.filterState).toBe("decided");
  });
});

describe("a press counts once, per source", () => {
  it("the card becomes decided and each of its sources counts one press that day; pressing again counts nothing", async () => {
    await call(input({ cards: [card({ state: "needs_decision", sources: ["موقع تسوّق"] })] }));
    const id = cardRows()[0]!.id;
    expect(cardRows()[0]!.filterState).toBe("waiting");
    expect((await recordCardPress(id, NOW)).counted).toBe(true);
    expect((await recordCardPress(id, NOW)).counted).toBe(false);
    expect(cardRows()[0]!.filterState).toBe("decided");
    expect(days().reduce((n: number, r: any) => n + r.pressed, 0)).toBe(1);
    expect((await recordCardPress("nope", NOW)).counted).toBe(false);
  });
});

describe("the backfill copies the old cards once", () => {
  const oldRun = (id: string, startedAt: string, cards: unknown) => hh.db.workflowRun.create({ data: { id, workflowId: wfId(), ref: id, status: "ok", startedAt: new Date(startedAt), cards } });
  const wfId = () => hh.db.workflow.rows[0]!.id as string;
  it("each old card becomes a row with its task and «—»; the newest version of a keyed thing wins and the older one joins its history; running it again adds nothing", async () => {
    const c = (title: string) => ({ kind: "supplier", key: "supplier:a.test", title, state: "fyi", facts: [], warn: null, changed: null, image: null, details: null, built_by: null });
    await oldRun("run-a", "2026-10-01T00:00:00Z", [c("قديم")]);
    await oldRun("run-b", "2026-10-05T00:00:00Z", [c("جديد")]);
    await oldRun("run-c", "2026-10-02T00:00:00Z", null);
    expect(await backfillPending()).toBe(true);
    const r1 = await backfillResultCards(NOW, 2);
    expect(r1.done).toBe(false);
    const r2 = await backfillResultCards(NOW, 2);
    expect(r2.done).toBe(true);
    expect(cardRows()).toHaveLength(1);
    expect(cardRows()[0]).toMatchObject({ title: "جديد", typeKey: "supplier" });
    expect(cardRows()[0]!.history).toHaveLength(2);
    expect(hh.db.resultCardSource.rows.map((r: any) => r.sourceKey)).toEqual([""]);
    expect(await backfillPending()).toBe(false);
    await backfillResultCards(NOW);
    expect(cardRows()).toHaveLength(1);
  });
  it("history never doubles: an older run of a thing that has a newer one joins once, a live row reached by the backfill adds nothing, and the same batch twice changes nothing", async () => {
    const c = (title: string) => ({ kind: "supplier", key: "supplier:a.test", title, state: "fyi", facts: [], warn: null, changed: null, image: null, details: null, built_by: null });
    await oldRun("run-new", "2026-10-05T00:00:00Z", [c("جديد")]);
    await oldRun("run-old", "2026-10-01T00:00:00Z", [c("قديم")]);
    // newest first by id order here: the newer run is written first, the older one then joins its history
    await backfillResultCards(NOW, 10);
    const ids = () => cardRows()[0]!.history.map((h: any) => h.runId).sort();
    expect(cardRows()).toHaveLength(1);
    expect(ids()).toEqual(["run-new", "run-old"]);
    // the cursor reset (a crash before it was saved): the same batch again
    await hh.db.setting.deleteMany({ where: { key: "results.backfill" } });
    await backfillResultCards(NOW, 10);
    expect(ids()).toEqual(["run-new", "run-old"]);
    // a card written live (its date is now) and then reached by the backfill for the same run
    await call(input({ ref: "live", cards: [card({ key: "supplier:live" })] }));
    const live = hh.db.workflowRun.rows.find((r: any) => r.ref === "live")!;
    await hh.db.setting.deleteMany({ where: { key: "results.backfill" } });
    await backfillResultCards(NOW, 10);
    expect(cardRows().find((r: any) => r.thingKey === "k:supplier:live")!.history.map((h: any) => h.runId)).toEqual([live.id]);
  });
  it("the owner's-requests topic is empty until he writes it; then the tasks whose results go there are marked once, and a task he already moved is left", async () => {
    await hh.db.workflow.update({ where: { key: "hunt" }, data: { resultTopic: "طلبات المالك" } });
    await hh.db.workflow.create({ data: jobRow("other", ["read"], { resultTopic: "غيره" }) });
    const r0 = await backfillResultCards(NOW);
    expect(r0.seededOwner).toBe(0);
    expect(hh.db.workflow.rows.map((w: any) => w.requestedBy)).toEqual(["schedule", "schedule"]);
    await hh.db.setting.create({ data: { key: "results.ownerTopic", value: "طلبات  المالك" } });
    expect(await backfillPending()).toBe(true);
    const r1 = await backfillResultCards(NOW);
    expect(r1.seededOwner).toBe(1);
    expect(hh.db.workflow.rows.find((w: any) => w.key === "hunt")!.requestedBy).toBe("owner");
    expect(hh.db.workflow.rows.find((w: any) => w.key === "other")!.requestedBy).toBe("schedule");
    expect(await backfillPending()).toBe(false);
  });
});

describe("who sees which tally", () => {
  it("counts per source with the «—» row and the cards without a source; a type that needs money.view does not count for a role without it, and a «new» source is the owner's", async () => {
    await hh.db.resultType.create({ data: { key: "costly", nameAr: "تكاليف", nameNorm: "تكاليف", sortOrder: 2, needs: "money.view" } });
    await hh.db.resultSource.create({ data: { key: "s-ok", nameAr: "موقع تسوّق", nameNorm: "موقع تسوق", status: "accepted" } });
    await hh.db.resultSource.create({ data: { key: "s-new", nameAr: "مصدر جديد", nameNorm: "مصدر جديد", status: "new" } });
    const wf = hh.db.workflow.rows[0]!.id as string;
    const day = (typeKey: string, sourceKey: string, cards: number) => hh.db.resultSourceDay.create({ data: { workflowId: wf, typeKey, sourceKey, day: "2026-11-21", cards, pressed: 1 } });
    await day("supplier", "s-ok", 3);
    await day("supplier", "", 2);
    await day("costly", "s-ok", 7);
    await day("supplier", "s-new", 4);
    const owner = await loadSourceTally(wf, "OWNER", NOW);
    expect(owner.rows.find((r) => r.sourceKey === "s-ok")).toMatchObject({ name: "موقع تسوّق", cards: 10 });
    expect(owner.rows.find((r) => r.sourceKey === "s-new")).toMatchObject({ cards: 4 });
    expect(owner.withoutSource).toBe(2);
    const viewer = await loadSourceTally(wf, "VIEWER" as never, NOW);
    expect(viewer.rows.find((r) => r.sourceKey === "s-ok")).toMatchObject({ cards: 3 });
    expect(viewer.rows.find((r) => r.sourceKey === "s-new")).toBeUndefined();
    expect(viewer.withoutSource).toBe(2);
  });
});
