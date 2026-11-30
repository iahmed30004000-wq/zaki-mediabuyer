import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { outside, overlaps, type Lane } from "@/core/world-lanes";

const lanes = JSON.parse(readFileSync("docs/lego/parity-lanes.json", "utf8")) as Lane[];
const world = JSON.parse(readFileSync("docs/lego/world-pack/lanes.json", "utf8")) as Lane[];

/** The files only the lead edits (docs/lego/PARITY_LANES.md «Owned by the lead only»). */
const LEAD_ONLY = [
  "package.json",
  "package-lock.json",
  "prisma/schema.prisma",
  "src/app/globals.css",
  "src/app/layout.tsx",
  "src/lego/lego.css",
  "src/lego/root.tsx",
  "src/lego/sprite.tsx",
  "src/lego/icon.tsx",
  "src/lego/types.ts",
  "src/lego/adapter.ts",
  "src/lego/index.ts",
  "src/lego/font.ts",
  "scripts/ui-rules.ts",
  "tests/kit-look.test.ts",
];

describe("parity lanes", () => {
  it("has the five lanes", () => {
    expect(lanes.map((l) => l.id)).toEqual(["P3-office", "P3-tasks", "P3-rules", "P3-sheets-motion", "P3-shell"]);
    expect(new Set(lanes.map((l) => l.id)).size).toBe(lanes.length);
  });
  it("gives no path to two lanes", () => {
    expect(overlaps(lanes)).toEqual([]);
  });
  it("gives no path to a world lane and a parity lane both", () => {
    expect(overlaps([...world, ...lanes])).toEqual([]);
  });
  it("owns none of the lead's shared files", () => {
    for (const l of lanes) for (const f of LEAD_ONLY) expect(outside(l, [f]), `${l.id} owns ${f}`).toEqual([f]);
  });
  it("rejects a file outside the lane", () => {
    const l = lanes.find((x) => x.id === "P3-rules")!;
    expect(outside(l, ["src/lego/rules/list.tsx", "src/lego/adapter-rules.ts", "src/lego/adapter.ts", "package.json"])).toEqual(["src/lego/adapter.ts", "package.json"]);
  });
  it("every file a lane owns (not a folder, not a test) exists: the foundation made the stub, the lane fills it", () => {
    for (const l of lanes) for (const o of l.owns) if (!o.endsWith("/**") && !o.startsWith("tests/")) expect(existsSync(o), `${l.id}: ${o}`).toBe(true);
  });
  it("every lane folder under src/lego has its stub index", () => {
    for (const d of ["office", "tasks", "rules", "sheets", "motion", "shell"]) expect(existsSync(`src/lego/${d}/index.ts`), d).toBe(true);
  });
  it("each lane has the adapter file its docs name", () => {
    const own = (id: string) => lanes.find((l) => l.id === id)!.owns;
    expect(own("P3-office")).toContain("src/lego/adapter-office.ts");
    expect(own("P3-tasks")).toContain("src/lego/adapter-tasks.ts");
    expect(own("P3-rules")).toContain("src/lego/adapter-rules.ts");
    expect(own("P3-sheets-motion")).toContain("src/lego/adapter-shared.ts");
  });
});
