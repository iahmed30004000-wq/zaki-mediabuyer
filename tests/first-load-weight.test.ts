import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as workflow from "../src/core/workflow";
import * as workflowPure from "../src/core/workflow-pure";
import * as currency from "../src/core/currency";
import * as missing from "../src/core/missing-currencies";
import * as recipes from "../src/core/recipes";
import * as watch from "../src/core/watch-metrics";
import * as lego from "../src/core/lego-push";
import * as goalEnums from "../src/core/goal-enums";
import * as ruleSegs from "../src/core/rule-segs";
import * as rules from "../src/core/rules-v2";
import * as rulesText from "../src/core/rules-v2-text";
import * as adsModel from "../src/core/ads-model";
import * as adsLevels from "../src/core/ads-levels";
import * as pushRows from "../src/core/push-rows";
import * as refuse from "../src/core/refuse-private";
import * as week from "../src/core/week";
import * as dates from "../src/core/dates";

/**
 * S4 — the first script of a page. Some core files that every screen takes (the pieces, the sentence rules, the run states, the task views…) used to reach `zod` and `decimal.js` through a constant or a small function that lived beside a schema,
 * so a phone paid ≈ 40 KB (gzip) for libraries a first look never runs. The small parts now live in files of their own (`*-pure`, `missing-currencies`, `goal-enums`…), the files that were their homes say them again, and this test keeps the walls up:
 * the files the screens take reach neither library, and the three boxes that only open on a tap (assistant, search, the panel for the team's boards) are not in the layout's imports.
 */
const R = path.resolve(__dirname, "..");
const exts = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(R, "src", spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const e of exts) {
    const p = base + e;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

/** The files a module takes at load: value imports and re-exports (`import type` and `export type` are erased; `import("…")` is a later load), and the packages it names. */
function closure(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [path.join(R, entry)];
  while (queue.length) {
    const f = queue.pop()!;
    if (files.has(f)) continue;
    files.add(f);
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:^|\n)\s*(import|export)\s+(type\s+)?([^;"']*?)\s*from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']/g)) {
      if (m[2]) continue;
      // `import { type A, type B } from …` is erased as a whole
      if (m[3] && /^\{\s*(type\s+[\w$]+\s*(as\s+[\w$]+)?\s*,?\s*)+\}$/.test(m[3].trim())) continue;
      const spec = (m[4] ?? m[5])!;
      const next = resolve(f, spec);
      if (next) queue.push(next);
      else if (!spec.startsWith(".") && !spec.startsWith("@/")) packages.add(spec);
    }
  }
  return { files, packages };
}

describe("the files a first look takes carry no schema library and no decimal library", () => {
  const LIGHT = [
    "src/core/pieces.ts",
    "src/core/numbers.ts",
    "src/core/sentence-rules.ts",
    "src/core/goals.ts",
    "src/core/rules-v2-text.ts",
    "src/core/run-state.ts",
    "src/core/handoff.ts",
    "src/core/jobs.ts",
    "src/core/tasks-view.ts",
    "src/core/slot-for.ts",
    "src/core/today.ts",
    "src/core/ads-table.ts",
    "src/core/compare.ts",
    "src/core/numbers-readiness.ts",
    "src/core/run-rules.ts",
    "src/core/ads-levels.ts",
    "src/core/business-lines.ts",
  ];
  it("(the walk itself works: the files that keep the schemas do reach the libraries)", () => {
    expect(closure("src/core/workflow.ts").packages.has("zod")).toBe(true);
    expect(closure("src/core/currency.ts").packages.has("decimal.js")).toBe(true);
  });
  for (const entry of LIGHT) {
    it(`${entry} reaches neither zod nor decimal.js`, () => {
      const { packages, files } = closure(entry);
      expect([...packages].filter((p) => p === "zod" || p === "decimal.js")).toEqual([]);
      expect([...files].map((f) => path.relative(R, f)).filter((f) => /^src\/(server|components)\//.test(f))).toEqual([]);
    });
  }
});

describe("the layout loads the boxes that only open on a tap when they are first asked for", () => {
  it("(app)/layout.tsx does not import the assistant, the search box or the panel for the boards directly", () => {
    const src = readFileSync(path.join(R, "src/app/(app)/layout.tsx"), "utf8");
    for (const heavy of ["components/shell/consultant", "components/shell/command-palette", "components/customize/edit-panel", "components/shell/page-help\"]"]) expect(src).not.toContain(heavy);
    expect(src).toContain("components/shell/lazy-shell");
  });
  it("the tour (driver.js and its style sheets) is a module of its own, loaded by import()", () => {
    const help = readFileSync(path.join(R, "src/components/shell/page-help.tsx"), "utf8");
    expect(help).not.toMatch(/from\s+"driver\.js|import\s+"[^"]*\.css"/);
    expect(help).toContain('import("./tour-run")');
  });
});

describe("the files that were the homes of the small parts say them again (nothing moved for anyone else)", () => {
  const same = (home: object, part: object) => {
    for (const k of Object.keys(part)) expect((home as Record<string, unknown>)[k], k).toBe((part as Record<string, unknown>)[k]);
    expect(Object.keys(part).length).toBeGreaterThan(0);
  };
  it("workflow ← workflow-pure, assignee", () => same(workflow, workflowPure));
  it("currency ← missing-currencies", () => same(currency, missing));
  it("recipes ← watch-metrics", () => same(recipes, watch));
  it("lego-push ← goal-enums, rule-segs", () => {
    same(lego, goalEnums);
    same(lego, ruleSegs);
  });
  it("rules-v2 ← rules-v2-text (the sentences, the missing numbers, the break-even)", () => same(rules, rulesText));
  it("ads-model ← ads-levels", () => same(adsModel, adsLevels));
  it("push-rows ← refuse-private", () => same(pushRows, refuse));
  it("week ← dates (the weekday of a date)", () => {
    expect(week.weekdayOf).toBe(dates.weekdayOf);
    expect(week.weekdayOfKey).toBe(dates.weekdayOfKey);
  });
});
