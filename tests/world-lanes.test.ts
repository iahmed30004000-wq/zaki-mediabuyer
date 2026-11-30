import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { covers, outside, overlaps, type Lane } from "@/core/world-lanes";

const lanes = JSON.parse(readFileSync("docs/lego/world-pack/lanes.json", "utf8")) as Lane[];

describe("world lanes", () => {
  it("has the twenty lanes, ten to a round", () => {
    expect(lanes).toHaveLength(20);
    expect(lanes.filter((l) => l.round === 1)).toHaveLength(10);
    expect(new Set(lanes.map((l) => l.id)).size).toBe(20);
  });
  it("gives no path to two lanes", () => {
    expect(overlaps(lanes)).toEqual([]);
  });
  it("catches an overlap", () => {
    const a: Lane = { id: "a", round: 1, title: "", owns: ["x/**"], reads: [] };
    const b: Lane = { id: "b", round: 1, title: "", owns: ["x/y/z.ts"], reads: [] };
    expect(overlaps([a, b])).toHaveLength(1);
  });
  it("covers folders and exact files only", () => {
    expect(covers("a/b/**", "a/b/c/d.ts")).toBe(true);
    expect(covers("a/b/**", "a/bb/c.ts")).toBe(false);
    expect(covers("a/b.ts", "a/b.ts")).toBe(true);
    expect(covers("a/b.ts", "a/b.tsx")).toBe(false);
  });
  it("rejects a file outside the lane", () => {
    const l = lanes.find((x) => x.id === "W3-room-props")!;
    expect(outside(l, ["src/components/ui/world/props/rack.ts", "package.json"])).toEqual(["package.json"]);
  });
  it("every stub a lane owns exists (the lane fills it, never creates the path)", () => {
    for (const l of lanes) for (const o of l.owns) if (!o.endsWith("/**") && !o.startsWith("tests/")) expect(existsSync(o), `${l.id}: ${o}`).toBe(true);
  });
});
