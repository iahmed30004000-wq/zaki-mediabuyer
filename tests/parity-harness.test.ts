/**
 * LEGO PARITY P6 — the parity harness (src/lego/fixtures + /dev/parity/*):
 *  1. the fixtures ARE the mockup's seed (docs/lego/world-pack/mockup/src/data.js, run as it is): the same names, the same rules word for word, the same goals;
 *  2. the harness is dev-only: nothing but the dev parity routes imports the fixtures, the routes 404 on a production server unless the demo is on, and the live states are real-shaped and move forward;
 *  3. the diff script's masks are written down (docs/lego/shots/PARITY/NOTES.md names every one of them).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { ruleOf } from "../src/lego/adapter-rules";
import { mapGoals } from "../src/lego/adapter-rules";
import { FIXTURE_DECISIONS, FIXTURE_GOALS, FIXTURE_JOBS, FIXTURE_OFFICE, FIXTURE_RULES, FIXTURE_WORLD, OFFICE_STEPS, RULES_STEPS, officeWorldAt, parityNow, rulesCatchesAt } from "../src/lego/fixtures";
import { MOCKUP_WORDS } from "../src/lego/tasks/mockup-words";
import { PIECES } from "../src/core/pieces";
import { SEED_FILE, seedJson } from "../scripts/parity-extract-seed";
import { fixtureTasks, whoOf } from "../src/lego/fixtures";
import { freshCatches } from "../src/lego/rules/rules-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/rules", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/font/google", () => ({ Baloo_Bhaijaan_2: () => ({ variable: "v", className: "c" }) }));

interface Chip {
  v: string;
}
interface MockRule {
  seg: Array<string | Chip>;
  then: string;
  scope: string;
}
interface MockGoal {
  per: string;
  target: string;
  unit: string;
  on: string;
  ifb: string;
  got: number;
}
/** data.js, evaluated as it is (it only declares data and pure functions). */
const seed = ((): { rules: MockRule[]; goals: MockGoal[]; actors: Record<string, { n: string; k: string; off?: string }>; tasks: { id: string; n: string }[] } => {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync("docs/lego/world-pack/mockup/src/data.js", "utf8") + "\n;globalThis.__seed = { rules: seedRules(), goals: seedGoals(), actors: A0, tasks: seedTasks() };", ctx);
  return JSON.parse(JSON.stringify((ctx as { __seed: unknown }).__seed));
})();

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (seg: Array<string | Chip>) => squash(seg.map((g) => (typeof g === "string" ? g : g.v)).join(""));

describe("the fixtures are the mockup's own seed", () => {
  it("the same rules, in the same order, word for word (the sentence the owner reads)", () => {
    expect(FIXTURE_RULES).toHaveLength(seed.rules.length);
    FIXTURE_RULES.forEach((r, i) => {
      const site = ruleOf(r);
      const mock = seed.rules[i]!;
      expect(text(site.seg), `rule ${i + 1}`).toBe(text(mock.seg));
      expect(site.then, `rule ${i + 1} «وإذا انكسرت»`).toBe(mock.then);
      expect(site.scope, `rule ${i + 1} scope`).toBe(mock.scope);
      // the same chips (the white words), one for one
      expect(site.seg.filter((g) => typeof g !== "string").map((g) => (g as Chip).v)).toEqual(mock.seg.filter((g) => typeof g !== "string").map((g) => (g as Chip).v));
    });
  });

  it("the same tasks are named by the rules (scope)", () => {
    expect(FIXTURE_JOBS).toEqual(seed.tasks.map((t) => ({ key: t.id, name: t.n })));
  });

  it("the same goals: period, target, unit, where, what happens when late, how far", () => {
    const g = mapGoals({ goals: FIXTURE_GOALS, now: parityNow() }).goals;
    expect(g).toHaveLength(seed.goals.length);
    g.forEach((row, i) => {
      const m = seed.goals[i]!;
      expect([row.per, row.target, row.unit, row.on, row.got]).toEqual([m.per, m.target, m.unit, m.on, m.got]);
      expect(row.ifb).toBe(m.ifb === "نبّهني بس" ? "نبّهني بس" : m.ifb);
    });
    // the frozen moment puts the weekly goals 2.1 days into their week and the monthly one 29.1 into its month, as the seed says (`el`)
    expect(g.map((x) => x.el)).toEqual([2.1, 2.1, 29.1]);
  });

  it("the same people: the agents then the team, with the owner on his own desk, with the lines `deskSt` wrote", () => {
    const names = (kind: "agents" | "team") => FIXTURE_OFFICE.rooms.filter((r) => r.kind === kind).flatMap((r) => r.desks.filter((d) => d.kind !== "owner").map((d) => d.name));
    const mock = Object.values(seed.actors);
    expect(names("agents")).toEqual(mock.filter((a) => a.k === "bot").map((a) => a.n));
    expect(names("team")).toEqual(mock.filter((a) => a.k === "person" && a.n !== "أحمد").map((a) => a.n));
    expect(FIXTURE_OFFICE.rooms.flatMap((r) => r.desks).find((d) => d.kind === "owner")?.name).toBe("أحمد");
    expect(FIXTURE_OFFICE.counters).toEqual({ working: 2, waiting: 2, cut: 1 });
    expect(FIXTURE_WORLD.desks.map((d) => d.key).sort()).toEqual(FIXTURE_OFFICE.rooms.flatMap((r) => r.desks.map((d) => d.key)).sort());
    expect(FIXTURE_DECISIONS).toHaveLength(1);
  });
});

describe("the tasks are the mockup's", () => {
  it("mockup-seed.json is what scripts/parity-extract-seed.ts reads out of data.js (run `npx tsx scripts/parity-extract-seed.ts` after the mockup changes)", () => {
    expect(readFileSync(SEED_FILE, "utf8")).toBe(seedJson());
  });

  it("the doers are the mockup's own (app.js `whoOf`): the numbers its office writes under each desk come out", () => {
    const data = fixtureTasks();
    const count = (k: string) => data.tasks.reduce((n, t) => n + t.p.filter((p) => whoOf(p) === k).length, 0);
    // «الموقع: جاهز، عليه 28 قطعة» · «ChatGPT: عليه قطعة وحدة» · «Gemini: عليه قطعة وحدة» · «منار» · «شيماء»: إلها قطعة وحدة
    expect([count("site"), count("gpt"), count("gemini"), count("manar"), count("shaimaa")]).toEqual([28, 1, 1, 1, 1]);
    // the card that is running is on the first piece, the ones that wait wait on the owner / on Aya
    const x = data.extra;
    expect([x.t3!.state, x.t4!.state, x.t4!.waitOn, x.t5!.waitOn, x.t1!.state]).toEqual(["run", "approval", "owner", "aya", "done"]);
    expect(data.tasks).toHaveLength(7);
  });
});

describe("the words of the pieces are the mockup's", () => {
  it("MOCKUP_WORDS is data.js `T` (the verb, what is written on the desk, the line in the tray), kind for kind", () => {
    const ctx = vm.createContext({});
    vm.runInContext(readFileSync("docs/lego/world-pack/mockup/src/data.js", "utf8") + "\n;globalThis.__T = Object.fromEntries(Object.entries(T).map(([k, t]) => [k, { v: t.v, g: t.g, h: t.h }]));", ctx);
    expect(MOCKUP_WORDS).toEqual((ctx as { __T: unknown }).__T);
  });
  it("every piece of the site has its words", () => {
    for (const p of PIECES) expect(MOCKUP_WORDS[p.key], p.key).toBeDefined();
  });
});

describe("the live states (the video) are real-shaped and move forward", () => {
  it("the office: everybody starts at the door, then the doers walk into rooms (one is stopped at a shut door)", () => {
    const at = (n: number) => Object.fromEntries(officeWorldAt(n).desks.filter((d) => d.at).map((d) => [d.key, d.blocked ? "blocked" : d.at]));
    expect(at(0)).toEqual({});
    expect(at(1)).toEqual({ claude: "meta" });
    expect(at(2)).toEqual({ claude: "meta", muse: "blocked" });
    expect(at(OFFICE_STEPS - 1)).toMatchObject({ claude: "meta", muse: "blocked", aya: "sheet" });
    // every room a desk walks to exists in the snapshot
    const rooms = new Set(officeWorldAt(0).systems.map((s) => s.key));
    for (const d of officeWorldAt(OFFICE_STEPS - 1).desks) if (d.at) expect(rooms.has(d.at)).toBe(true);
  });

  it("the rules: a catch is news only once it exists, and the counter of its rule goes up by one", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    expect(rulesCatchesAt(0, now).catches).toEqual([]);
    const one = rulesCatchesAt(1, now);
    expect(one.catches.map((c) => c.rule)).toEqual(["r1"]);
    expect(one.today?.r1).toBe(5);
    expect(freshCatches(one.catches, Date.parse(one.now))).toHaveLength(1);
    const two = rulesCatchesAt(RULES_STEPS - 1, now);
    expect(two.catches.map((c) => c.rule)).toEqual(["r9", "r1"]);
    expect(two.today?.r9).toBe(3);
    // every catch names a rule that is on the screen
    for (const c of two.catches) expect(FIXTURE_RULES.some((r) => r.id === c.rule)).toBe(true);
  });
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p.split(path.sep).join("/")] : [];
  });
}
const read = (f: string) => readFileSync(f, "utf8");

describe("the harness is dev-only", () => {
  it("only the dev parity routes import src/lego/fixtures (a production route, a component, a server file never does)", () => {
    const importers = [...files("src"), ...files("scripts")].filter((f) => !f.startsWith("src/lego/fixtures/") && /from\s+["'](?:@\/lego\/fixtures|(?:\.\.?\/)+(?:lego\/)?fixtures)/.test(read(f)));
    expect(importers.length).toBeGreaterThan(0);
    for (const f of importers) expect(f.startsWith("src/app/(app)/dev/parity/"), f).toBe(true);
  });

  it("the fixtures import nothing of the site's data layer (no database, no network, no clock of their own)", () => {
    for (const f of files("src/lego/fixtures")) {
      const src = read(f);
      expect(src, f).not.toMatch(/@\/server\/db|@\/lib\/call|fetch\(|Date\.now\(|Math\.random\(/);
    }
  });

  it("every /dev/parity page is behind the demo gate (404 on a production server unless the owner switched the demo on), and /dev/layout.tsx gates the whole folder", () => {
    for (const f of files("src/app/(app)/dev/parity").filter((x) => /\/page\.tsx$/.test(x))) {
      const src = read(f);
      expect(src, f).toMatch(/NODE_ENV === "production"\s*&&\s*!\(await demoAllowed\(\)\)\)\s*notFound\(\)/);
    }
    expect(read("src/app/(app)/dev/layout.tsx")).toMatch(/demoAllowed/);
  });

  it("the timers of the video live in the dev route only: the screens in src/lego take their states as props", () => {
    expect(read("src/app/(app)/dev/parity/parity-live.tsx")).toMatch(/setTimeout|setInterval/);
    for (const f of files("src/lego/fixtures")) expect(read(f), f).not.toMatch(/setTimeout|setInterval/);
  });
});
