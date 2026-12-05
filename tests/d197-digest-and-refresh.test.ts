/** D197 · the dashboard's short table, and the 30-second gap of the live redraw. */
import { describe, expect, it } from "vitest";
import { digestRows, type TableRow, type TableState } from "@/core/run-table";
import { REFRESH_GAP_MS, refreshStep } from "@/core/jobs-live";

const row = (id: string, state: TableState): TableRow => ({ id, state, jobKey: id, number: 1, name: id, who: "—", whoKey: null, enabled: state !== "off", word: state, broke: null, started: null, ended: null, minutes: null, href: "/x", planned: null }) as TableRow;

describe("digestRows", () => {
  const rows = [
    ...Array.from({ length: 14 }, (_, i) => row(`d${i}`, "done")),
    row("b1", "broke"),
    row("m1", "missed"),
    row("w1", "wait"),
    row("r1", "run"),
    ...Array.from({ length: 9 }, (_, i) => row(`n${i}`, "next")),
    row("o1", "off"),
  ];
  const { rows: out, hidden } = digestRows(rows);
  const ids = out.map((r) => r.id);
  it("keeps every problem and what is running", () => {
    expect(ids).toEqual(expect.arrayContaining(["b1", "m1", "w1", "r1"]));
  });
  it("keeps the last 10 that ended and the first 5 that are coming", () => {
    expect(ids.filter((i) => i.startsWith("d"))).toEqual(Array.from({ length: 10 }, (_, i) => `d${i + 4}`));
    expect(ids.filter((i) => i.startsWith("n"))).toEqual(["n0", "n1", "n2", "n3", "n4"]);
  });
  it("leaves the switched-off tasks out, keeps the order, and counts what it hid", () => {
    expect(ids).not.toContain("o1");
    expect(ids).toEqual(rows.map((r) => r.id).filter((i) => ids.includes(i)));
    expect(hidden).toBe(4 + 4);
  });
  it("is empty for no rows", () => {
    expect(digestRows([])).toEqual({ rows: [], hidden: 0 });
  });
});

describe("refreshStep", () => {
  const base = { seen: "a", sig: "b", lastAt: 0, now: 1_000_000, hidden: false };
  it("only remembers the first answer", () => {
    expect(refreshStep({ ...base, seen: null })).toEqual({ act: "none", seen: "b" });
    expect(refreshStep({ ...base, sig: null })).toEqual({ act: "none", seen: "a" });
  });
  it("does nothing when nothing changed", () => {
    expect(refreshStep({ ...base, sig: "a" }).act).toBe("none");
  });
  it("redraws when it changed and the gap has passed", () => {
    expect(refreshStep(base)).toEqual({ act: "refresh", seen: "b" });
  });
  it("waits out the rest of the gap instead of redrawing again", () => {
    const s = refreshStep({ ...base, lastAt: base.now - 10_000 });
    expect(s).toEqual({ act: "later", seen: "a", waitMs: REFRESH_GAP_MS - 10_000 });
  });
  it("never redraws a hidden tab, and keeps the change for when it shows again", () => {
    expect(refreshStep({ ...base, hidden: true })).toEqual({ act: "none", seen: "a" });
  });
  it("the gap is 30 seconds", () => {
    expect(REFRESH_GAP_MS).toBe(30_000);
  });
});
