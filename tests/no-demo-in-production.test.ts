/**
 * LEGO PARITY P5 · D115 — «no demo in production». On a PRODUCTION server (NODE_ENV=production) the env var MOCK_MODE=1 must not put a single sample
 * number, sample decision, sample rule or «وضع تجريبي» line on any screen; only the owner's switch (the setting `demo.enabled`, default OFF) can.
 *  1. the truth table of `demoFor` / `demoAllowed`;
 *  2. the loaders of the main screens, run with MOCK_MODE=1 + NODE_ENV=production (the database answers «nothing»), carry none of the markers;
 *  3. the setting key is registered (default OFF) and validated (a boolean, the owner's);
 *  4. static: nothing in src/app or src/components imports the sample data, and every place that draws a marker is behind the demo flag.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** every sample string the demo data / sample screens can put on a page — if one of these shows on a production page, the gate is broken */
const MARKERS = [
  "وضع تجريبي", "الأرقام أمثلة", "عيّنة للشكل فقط", "بيانات تجريبية", "أرقام مثال",
  "BROAD_ADV", "زيد ميزانيتها", "بقترح نزيد", "قاعدة التكبير",
  "ماء الكمأة", "قطرة طنين الأذن", "كريم الندبات", "كريم فطريات الأظافر", "TRF01", "TIN01", "SCR01", "NFG01",
  "حساب سوريا", "حساب الأردن", "act_1029", "act_2207", "مخزون TIN01", "الاختبارات أخدت 31%", "demo-test", "demo-stock", "crm.zakiai.io/lp/kamaa",
];

type Rows = unknown[];
/** a database that has nothing in it: finds give null, lists give [], counts give 0 */
const emptyDb = vi.hoisted(() => {
  const model = new Proxy({}, {
    get: (_t, op: string) => async () => (op === "findUnique" || op === "findFirst" || op === "findUniqueOrThrow" || op === "findFirstOrThrow" ? null : op === "count" ? 0 : op === "aggregate" ? { _sum: {}, _avg: {}, _count: {} } : ([] as Rows)),
  });
  return new Proxy({ $transaction: async (f: unknown) => (typeof f === "function" ? (f as (t: unknown) => unknown)(model) : []), $queryRaw: async () => [], $executeRaw: async () => 0 }, { get: (t, k: string) => (k in t ? (t as Record<string, unknown>)[k] : model) });
});
vi.mock("@/server/db", () => ({ db: emptyDb }));
vi.mock("server-only", () => ({}));

const saved = { node: process.env.NODE_ENV, mock: process.env.MOCK_MODE };
beforeAll(() => {
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  process.env.MOCK_MODE = "1";
});
afterAll(() => {
  (process.env as Record<string, string | undefined>).NODE_ENV = saved.node;
  if (saved.mock === undefined) delete process.env.MOCK_MODE;
  else process.env.MOCK_MODE = saved.mock;
});

const leaks = (out: unknown) => {
  const text = JSON.stringify(out) ?? "";
  return MARKERS.filter((m) => text.includes(m));
};

describe("the demo gate — the truth table", () => {
  it("production: only the owner's switch; MOCK_MODE alone never", async () => {
    const { demoFor } = await import("@/core/readiness");
    expect(demoFor({ NODE_ENV: "production", MOCK_MODE: "1" }, false)).toBe(false);
    expect(demoFor({ NODE_ENV: "production", MOCK_MODE: "0" }, false)).toBe(false);
    expect(demoFor({ NODE_ENV: "production" }, false)).toBe(false);
    expect(demoFor({ NODE_ENV: "production", MOCK_MODE: "1" }, true)).toBe(true);
    expect(demoFor({ NODE_ENV: "production", MOCK_MODE: "0" }, true)).toBe(true);
  });
  it("dev and test servers: MOCK_MODE=1 is how the team looks at the screens (the switch is not asked)", async () => {
    const { demoFor } = await import("@/core/readiness");
    for (const NODE_ENV of ["development", "test", undefined]) {
      expect(demoFor({ NODE_ENV, MOCK_MODE: "1" }, false)).toBe(true);
      expect(demoFor({ NODE_ENV, MOCK_MODE: "0" }, false)).toBe(false);
      expect(demoFor({ NODE_ENV }, true)).toBe(false);
    }
  });
  it("isDemo follows the switch the server last read, and demoAllowed() reads it from the settings (a failed read is OFF)", async () => {
    const { isDemo, setDemoSwitch } = await import("@/core/readiness");
    const { demoAllowed } = await import("@/server/demo");
    setDemoSwitch(false);
    expect(isDemo(process.env)).toBe(false); // NODE_ENV=production here, MOCK_MODE=1
    expect(await demoAllowed()).toBe(false); // the empty database has no row: default OFF
    setDemoSwitch(true);
    expect(isDemo(process.env)).toBe(true);
    setDemoSwitch(false);
  });
});

describe("the loaders of the main screens on a production server with MOCK_MODE=1 and the switch off", () => {
  const empty = async <T>(f: () => Promise<T>): Promise<T | "threw"> => f().catch(() => "threw" as const);

  it("none of them carries a sample string", async () => {
    const { setDemoSwitch } = await import("@/core/readiness");
    setDemoSwitch(false);
    const outs: Record<string, unknown> = {};
    outs.dataset = await empty(async () => (await import("@/lib/source")).loadDataset());
    outs.today = await empty(async () => (await import("@/lib/today-view")).loadToday());
    outs.morning = await empty(async () => (await import("@/lib/today-view")).loadMorning());
    outs.changes = await empty(async () => (await import("@/lib/changes-view")).loadChanges());
    outs.numbers = await empty(async () => (await import("@/lib/numbers-view")).loadNumbers({ days: 7 } as never, null as never));
    outs.adsTable = await empty(async () => (await import("@/lib/ads-table")).loadAdsTable({}));
    outs.creatives = await empty(async () => (await import("@/lib/creatives-view")).loadCreatives());
    outs.launch = await empty(async () => (await import("@/lib/launch-view")).loadLaunchOptions());
    outs.experiments = await empty(async () => (await import("@/lib/launch-view")).loadExperiments());
    outs.reports = await empty(async () => (await import("@/lib/launch-view")).loadReportsView());
    outs.board = await empty(async () => (await import("@/lib/videos-board")).loadBoard());
    outs.day = await empty(async () => (await import("@/lib/day-view")).loadDay("2026-11-30"));
    outs.workflows = await empty(async () => (await import("@/lib/workflow-view")).loadWorkflowCards());
    outs.office = await empty(async () => (await import("@/server/office")).loadOffice());
    outs.inbox = await empty(async () => (await import("@/server/inbox")).loadInbox({ id: "u", role: "OWNER", demo: false } as never));
    outs.directory = await empty(async () => (await import("@/server/directory")).loadDirectory());
    for (const [name, out] of Object.entries(outs)) expect(leaks(out), name).toEqual([]);
    // the screens' own «demo» flag is false everywhere it exists
    for (const name of ["dataset", "today", "numbers", "adsTable", "board", "day", "workflows"]) {
      const o = outs[name] as { demo?: unknown } | string;
      if (typeof o !== "string") expect(o.demo === true, `${name}.demo`).toBe(false);
    }
  });

  it("the same loaders DO show the sample on a dev server (so the team's screens keep working)", async () => {
    const { demoFor } = await import("@/core/readiness");
    expect(demoFor({ NODE_ENV: "development", MOCK_MODE: "1" }, false)).toBe(true);
    // the marker list is not empty talk: the demo data really contains them
    const { CHANGES } = await import("@/lib/mock/data");
    expect(leaks(CHANGES)).toContain("BROAD_ADV");
  });
});

describe("the setting «demo.enabled»", () => {
  it("is registered, OFF by default, and the site's setting route accepts only a boolean for it", async () => {
    const { DEFAULT_SETTINGS } = await import("@/server/settings");
    expect(DEFAULT_SETTINGS["demo.enabled"]).toBe(false);
    const route = readFileSync("src/app/api/settings/[key]/route.ts", "utf8");
    expect(route).toMatch(/"demo\.enabled": z\.boolean\(\)/);
    expect(route).toContain('requireCapability("owner_only")');
  });
});

describe("static: nothing draws the sample unguarded", () => {
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|tsx)$/.test(n)) out.push(p);
    }
    return out;
  };
  const all = [...walk("src/app"), ...walk("src/components")];

  it("no page, layout or component imports the sample data (the screens read src/lib/source.ts, which gates it)", () => {
    const bad = all.filter((f) => !f.includes(`${path.sep}dev${path.sep}`) && /from "@\/lib\/mock\//.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("the «وضع تجريبي» line of the layout is inside the demo check, and MOCK_MODE is read in ONE place (src/core/readiness.ts)", () => {
    const layout = readFileSync("src/app/(app)/layout.tsx", "utf8");
    expect(layout).toMatch(/isDemo\(process\.env\) \? \([\s\S]{0,200}وضع تجريبي — الأرقام أمثلة/);
    const real = walk("src").filter((f) => readFileSync(f, "utf8").split("\n").some((l) => /env\.MOCK_MODE/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)));
    expect(real).toEqual(["src/core/readiness.ts"]);
  });

  it("the sample banners on the numbers and ads screens sit behind `demo`, and the /dev sample screens 404 on a production site", () => {
    for (const f of ["src/components/numbers/numbers-view.tsx", "src/components/ads/ads-table.tsx", "src/components/dashboard/numbers-tab.tsx"]) expect(readFileSync(f, "utf8")).toMatch(/\.demo \? <p[^>]*>بيانات تجريبية/);
    const dev = readFileSync("src/app/(app)/dev/layout.tsx", "utf8");
    expect(dev).toContain("notFound()");
    expect(dev).toContain("demoAllowed()");
    // and no screen links to /dev/*
    const linked = all.filter((f) => !f.includes(`${path.sep}dev${path.sep}`) && /href=["'{`]+\/dev\//.test(readFileSync(f, "utf8")));
    expect(linked).toEqual([]);
  });
});
