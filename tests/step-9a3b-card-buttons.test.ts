/** v7 · 9-A3b (D275) · `log_run` cards may name decision buttons by key: only the visible buttons of the card's own type are kept, an agent cannot make one, and a later call that names none keeps what the card had. */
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

import { CardInput } from "@/core/result-cards";
import { LogRunInput, logRun } from "@/server/workflows";

const NOW = new Date("2026-11-22T10:00:00.000Z");
const actor = { type: "agent" as const, id: "mcp:Claude" };
const call = (input: Parameters<typeof logRun>[0]) => logRun(input, actor, "mcp", NOW, { actorKey: "claude" });
const run = (ref: string, cards: Record<string, unknown>[]) => LogRunInput.parse({ job: "hunt", ref, status: "running", cards });
const card = (over: Record<string, unknown> = {}) => ({ title: "مصنع العبوات الأول", key: "supplier:a.test", state: "needs_decision", type: "مورد", ...over });
const buttonsOf = () => hh.db.resultCard.rows[0]!.buttons;

beforeEach(async () => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await hh.db.workflow.create({ data: jobRow("hunt", ["read"], { domain: "ops" }) });
  await hh.db.resultType.create({ data: { key: "supplier", nameAr: "مورد", nameNorm: "مورد", sortOrder: 1 } });
  await hh.db.resultType.create({ data: { key: "other", nameAr: "تاني", nameNorm: "تاني", sortOrder: 2 } });
  await hh.db.resultButton.create({ data: { key: "b-1", typeKey: "supplier", words: "تواصل", wordsNorm: "تواصل", effect: "open_team_task", sortOrder: 1 } });
  await hh.db.resultButton.create({ data: { key: "b-2", typeKey: "supplier", words: "سكّرها", wordsNorm: "سكرها", effect: "close_card", sortOrder: 2 } });
  await hh.db.resultButton.create({ data: { key: "b-hid", typeKey: "supplier", words: "قديم", wordsNorm: "قديم", effect: "close_card", sortOrder: 3, hidden: true } });
  await hh.db.resultButton.create({ data: { key: "b-oth", typeKey: "other", words: "تاني", wordsNorm: "تاني", effect: "close_card", sortOrder: 1 } });
});

describe("the buttons a card names", () => {
  it("the input takes at most three keys and nothing else of a button (no words, no effect)", () => {
    expect(CardInput.safeParse(card({ buttons: ["a", "b", "c", "d"] })).success).toBe(false);
    expect(CardInput.safeParse(card({ buttons: [{ words: "x", effect: "close_card" }] })).success).toBe(false);
    expect(CardInput.safeParse(card({ buttons: ["b-1"] })).success).toBe(true);
  });
  it("are kept to the visible buttons of the card's own type", async () => {
    await call(run("r1", [card({ buttons: ["b-oth", "b-hid", "b-2"] })]));
    expect(buttonsOf()).toEqual(["b-2"]);
  });
  it("a later call that names none keeps them; one that names an empty list clears them", async () => {
    await call(run("r1", [card({ buttons: ["b-1"] })]));
    await call(run("r2", [card()]));
    expect(buttonsOf()).toEqual(["b-1"]);
    await call(run("r3", [card({ buttons: [] })]));
    expect(buttonsOf()).toEqual([]);
  });
  it("a card that names buttons but no type keeps the buttons of the type it already has", async () => {
    await call(run("r1", [card()]));
    await call(run("r2", [card({ type: undefined, buttons: ["b-2"] })]));
    expect(buttonsOf()).toEqual(["b-2"]);
  });
  it("a card with no buttons stays as it was before: an empty list", async () => {
    await call(run("r1", [card()]));
    expect(buttonsOf()).toEqual([]);
  });
});
