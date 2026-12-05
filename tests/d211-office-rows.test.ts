/**
 * D211 — the office reads each table once. The world's snapshot takes the systems, the desks' looks and the «cut» links from the rows the office was built from (what the database's own join and its own ordering used to answer).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ db: {} }));

import { activeSystems, cutRows } from "@/server/world-snapshot";
import type { OfficeRows } from "@/server/office";

const rows = (over: Partial<OfficeRows> = {}): OfficeRows => ({
  actors: [
    { key: "claude", name: "Claude", preset: null, avatarUrl: null, logoUrl: null, look: {} },
    { key: "muse", name: "Muse", preset: null, avatarUrl: null, logoUrl: null, look: {} },
  ],
  systems: [
    { key: "b", name: "ب", active: true, order: 2, icon: "Plug", logoUrl: null },
    { key: "a", name: "أ", active: true, order: 1, icon: "Plug", logoUrl: "/x.png" },
    { key: "off", name: "مطفي", active: false, order: 0, icon: "Plug", logoUrl: null },
    { key: "c", name: "ت", active: true, order: 2, icon: "Plug", logoUrl: null },
  ],
  reach: [
    { actorKey: "muse", system: "b", state: "cut" },
    { actorKey: "claude", system: "b", state: "limited" },
    { actorKey: "claude", system: "off", state: "cut" },
    { actorKey: "ghost", system: "c", state: "cut" },
  ],
  ...over,
});

describe("the active systems for the world, from the office's rows", () => {
  it("only the active ones, by the owner's order then the name, with the icon and the logo", () => {
    expect(activeSystems(rows()).map((s) => s.key)).toEqual(["a", "b", "c"]);
    expect(activeSystems(rows())[0]).toEqual({ key: "a", name: "أ", icon: "Plug", logoUrl: "/x.png" });
  });
});

describe("the cut links, as the join gave them", () => {
  it("one row per cut link of an active system, with the actor's name; a system nobody is cut from has one row with nobody; a link of a switched-off system is not there", () => {
    const out = cutRows(rows());
    expect(out.filter((r) => r.key === "a")).toEqual([{ key: "a", name: "أ", actorKey: null, actorName: null }]);
    expect(out.filter((r) => r.key === "b")).toEqual([{ key: "b", name: "ب", actorKey: "muse", actorName: "Muse" }]); // «limited» is not cut
    expect(out.some((r) => r.key === "off")).toBe(false);
  });
  it("an actor that is not in the directory keeps its key (the name is empty, the screen falls back to the key)", () => {
    expect(cutRows(rows()).filter((r) => r.key === "c")).toEqual([{ key: "c", name: "ت", actorKey: "ghost", actorName: null }]);
  });
});
