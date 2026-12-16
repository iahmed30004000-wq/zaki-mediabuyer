/** الحملات (D339): the scope (what runs + stopped in the last 7 days, in running accounts; the rest is «الأرشيف»), the sections per country and product, the break-even that is read, and the verdict kept for the rows. Invented names. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/ads", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));

import { filterTree, sectionsOf, DEFAULT_COLUMNS } from "@/core/ads-table";
import { parseRange } from "@/core/dates";
import { breakevenOf, breakevenShownOf, BREAKEVEN_ALL, readRules } from "@/core/rules-v2";
import { EMPTY_SNAP, parseSnap, snapFor, snapOf } from "@/core/verdict-snapshot";
import { AdsTable } from "@/components/ads/ads-table";
import { accountRuns, assembleTable, type Ctx, type Source } from "@/lib/ads-table";
import { PRODUCTS } from "@/lib/mock/data";
import type { InsightRow } from "@/core/ads-table";
import { readFileSync } from "node:fs";

const NOW = new Date("2026-11-14T09:00:00Z");
const trf = PRODUCTS.find((p) => p.code === "TRF01")!;
const ins = (id: string, day: string, spend: number, level: InsightRow["level"] = "campaign"): InsightRow => ({ level, id, day, spend, impressions: 1000, clicks: 20, purchases: 1, v3s: 300, thru: 100, conversations: 0, frequency: 1.5 });
const camp = (id: string, o: Record<string, unknown> = {}) => ({ id, name: `SY_TRF01_WEB_SCALE_261012_${id}`, status: "active" as const, market: "SY", productCode: "TRF01", stage: "SCALE", namingOk: true, budget: null, start: null, adsets: [] as never[], ...o });
const source = (): Source => ({
  demo: false,
  products: [trf],
  campaigns: [
    camp("C-RUN", { adsets: [{ id: "S1", name: "BROAD_ADV_SP_CPT0012_v1", status: "active", pageCode: "SP", budget: 40, start: null, ads: [{ id: "A1", name: "CR00147_H07_HER_LP1", status: "active", start: null }, { id: "A2", name: "CR00152_H03_ING_LP1", status: "active", start: null }] }] }),
    camp("C-STOPPED-FRESH", { status: "paused" }),
    camp("C-STOPPED-OLD", { status: "paused" }),
    camp("C-CLOSED-ACCOUNT", { accountActive: false }),
    camp("C-JO", { market: "JO", productCode: null, namingOk: false, name: "حملة" }),
  ],
  insights: [ins("C-RUN", "2026-11-14", 10), ins("C-STOPPED-FRESH", "2026-11-10", 5), ins("C-STOPPED-OLD", "2026-10-01", 5), ins("C-CLOSED-ACCOUNT", "2026-11-14", 5), ins("C-JO", "2026-11-14", 2)],
  orders: [],
});
const ctx: Ctx = { fx: 0.01, testLimit: 0.2, stepPct: 0.2, target: 3, breakeven: (c) => (c === "TRF01" ? 4.5 : null), rulesMissing: false };
const table = () => assembleTable(source(), parseRange({ d: "7d" }, NOW), NOW, ctx);

describe("the scope: what runs, or stopped in the last 7 days, in a running account", () => {
  it("marks each campaign: running · stopped a few days ago = recent; stopped long ago or in a closed account = archive", () => {
    const t = table();
    const by = Object.fromEntries(t.rows.map((r) => [r.id, r.recent]));
    expect(by).toEqual({ "C-RUN": true, "C-STOPPED-FRESH": true, "C-STOPPED-OLD": false, "C-CLOSED-ACCOUNT": false, "C-JO": true });
  });
  it("a stopped campaign that spent in the last 7 days in a currency with no rate is still recent (only its dollars are unknown)", () => {
    const s = source();
    s.insights.push({ ...ins("C-STOPPED-OLD", "2026-11-12", 0), fxMissing: ["SYP"] } as never);
    const t = assembleTable(s, parseRange({ d: "7d" }, NOW), NOW, ctx);
    expect(t.rows.find((r) => r.id === "C-STOPPED-OLD")!.recent).toBe(true);
  });
  it("the default view holds the recent ones; «الأرشيف» holds the others; an ad set under a campaign follows it", () => {
    const rows = table().rows;
    expect(filterTree(rows, {}).map((r) => r.id).sort()).toEqual(["C-JO", "C-RUN", "C-STOPPED-FRESH"]);
    expect(filterTree(rows, { archive: true }).map((r) => r.id).sort()).toEqual(["C-CLOSED-ACCOUNT", "C-STOPPED-OLD"]);
  });
  it("a row that does not say (the older shape) is shown in the default view", () => {
    const rows = table().rows.map((r) => ({ ...r, recent: undefined })) as unknown as ReturnType<typeof table>["rows"];
    expect(filterTree(rows, {})).toHaveLength(5);
    expect(filterTree(rows, { archive: true })).toHaveLength(0);
  });
  it("Meta's account status: 1 and ACTIVE run; disabled, unsettled and closed do not", () => {
    expect([accountRuns("1"), accountRuns("ACTIVE"), accountRuns("active")]).toEqual([true, true, true]);
    expect([accountRuns("2"), accountRuns("3"), accountRuns("101"), accountRuns(null), accountRuns("")]).toEqual([false, false, false, false, false]);
  });
});

describe("the sections: per country, then per product", () => {
  it("groups the campaigns, the country first, the product inside it, a campaign with no product last in its country", () => {
    const rows = table().rows.filter((r) => r.recent);
    const s = sectionsOf(rows, (m) => (m === "SY" ? "سوريا" : m === "JO" ? "الأردن" : m));
    expect(s.map((x) => x.label)).toEqual([expect.stringContaining("الأردن · بلا منتج"), expect.stringContaining("سوريا · ")]);
    expect(s[1]!.rows.map((r) => r.id)).toEqual(["C-RUN", "C-STOPPED-FRESH"]);
  });
});

describe("the break-even (the owner's 4.5$ for every product)", () => {
  const rules = (be: Record<string, number>) => ({ ...readRules({}), breakeven: be });
  it("what the rounds read matches the code, ignoring case and spaces, and nothing else: «all products» never reaches them", () => {
    expect(breakevenOf(rules({ " trf01 ": 4 }), "TRF01")).toBe(4);
    expect(breakevenOf(rules({ [BREAKEVEN_ALL]: 4.5 }), "ANY01")).toBeNull();
    expect(breakevenOf(rules({ [BREAKEVEN_ALL]: 4.5 }), null)).toBeNull();
    expect(breakevenOf(rules({}), "TRF01")).toBeNull();
  });
  it("what the table shows falls to the owner's «all products» line for a product with no line, or whose product the site could not tell", () => {
    expect(breakevenShownOf(rules({ TRF01: 3, [BREAKEVEN_ALL]: 4.5 }), "TRF01")).toBe(3);
    expect(breakevenShownOf(rules({ [BREAKEVEN_ALL]: 4.5 }), "ANY01")).toBe(4.5);
    expect(breakevenShownOf(rules({ [BREAKEVEN_ALL]: 4.5 }), null)).toBe(4.5);
    expect(breakevenShownOf(rules({ TRF01: 4 }), null)).toBeNull();
  });
  it("the table's context reads the shown one and the night round and the scale run read the strict one", () => {
    expect(readFileSync("src/lib/ads-table.ts", "utf8")).toContain("breakevenShownOf(rules, code)");
    for (const f of ["src/jobs/night-round.ts", "src/jobs/scale-run.ts"]) expect(readFileSync(f, "utf8"), f).not.toContain("breakevenShownOf");
  });
});

describe("the verdict kept for the rows", () => {
  const plan = { gate: null, stale: false, groups: [{ adSetId: "S1", state: "success" as const, spendUsd: 40, liveVideos: 2, videos: [{ adId: "A1", video: "TRF01_V183", verdict: "success" as const, sharePct: 62.54, spendUsd: 25, orders: 12, cpo: 2.08, why: "حصته 62.5% · 12 طلب", stop: false, stopHeld: false }, { adId: "A2", video: "TRF01_V190", verdict: "failed" as const, sharePct: 5, spendUsd: 2, orders: 0, cpo: null, why: "صرف $2 وما باع", stop: true, stopHeld: false }] }, { adSetId: "S2", state: "failed" as const, spendUsd: 3, liveVideos: 0, videos: [] }] };
  it("keeps the groups and the ads compactly, and reads them back safely", () => {
    const snap = snapOf(plan, NOW);
    expect(snap.groups.S1).toEqual({ s: "success", sp: 40, n: 2 });
    expect(snap.ads.A1).toMatchObject({ v: "success", sh: 62.5, o: 12 });
    expect(snap.ads.A2).toMatchObject({ v: "failed", st: 1 });
    // the share is on its own line: the «why» keeps the rest
    expect(snap.ads.A1!.w).toBe("12 طلب");
    expect(parseSnap(JSON.parse(JSON.stringify(snap)))).toEqual(snap);
    expect(parseSnap({ groups: { X: { s: "nope" } }, ads: { Y: { v: "bogus", sh: "x" } } })).toMatchObject({ groups: {}, ads: { Y: { v: null, sh: null } } });
    expect(parseSnap(null)).toEqual(EMPTY_SNAP);
  });
  it("the page carries only the entries of the rows it has (the rest of the stored copy stays out of the payload)", () => {
    const snap = snapOf(plan, NOW);
    const rows = [{ id: "C", children: [{ id: "S1", children: [{ id: "A1" }] }] }];
    const cut = snapFor(snap, rows);
    expect(Object.keys(cut.groups)).toEqual(["S1"]);
    expect(Object.keys(cut.ads)).toEqual(["A1"]);
    expect(snapFor(EMPTY_SNAP, rows)).toBe(EMPTY_SNAP);
  });
  it("the table shows them ON the rows (the group in green or red, the ad's verdict and its share), and says when they were counted", () => {
    const withKids = { ...table(), verdicts: snapOf(plan, NOW), canRefreshVerdict: true };
    const html = render(h(AdsTable, { data: withKids, initialColumns: DEFAULT_COLUMNS as never, initialFilters: { product: "TRF01" }, onOpen: () => undefined }));
    expect(html).not.toContain("اعرض الباقي");
    for (const w of ["ناجحة (شغّالة)", "ناجح", "فاشل", "حصته 62.5% من صرف المجموعة", "رح ينوقّف", "TRF01_V183", "حدّث الحكم", "الأرشيف (2)", "الشغّال هلق (3)"]) expect(html, w).toContain(w);
    expect(html).toContain("bg-ok");
    expect(html).toContain("bg-danger");
  });
  it("the row says no «ناقص…» on every level (only on the campaign), and no «مش مبيعات» or «بدها تسمية» label per row", () => {
    const src = readFileSync("src/components/ads/ads-table.tsx", "utf8");
    expect(src).not.toContain('<Pill tone="neutral">مش مبيعات</Pill>');
    expect(src).not.toContain("shrink-0 rounded-md bg-warn/10 px-1 py-0.5 text-sm font-semibold text-warn\">بدها تسمية");
    expect(src).toContain('if (row.level !== "campaign") return dash;');
  });
  it("the page asks the server for the other list (the archive is not sent until it is asked for) and draws only the first groups at first", () => {
    const s = readFileSync("src/components/ads/ads-screen.tsx", "utf8");
    expect(s).toContain('const archive = searchParams.scope === "archive"');
    expect(s).toContain("rows: inScope");
    const c = readFileSync("src/components/ads/ads-table.tsx", "utf8");
    expect(c).toContain("router.replace(");
    expect(c).toContain("SECTIONS_AT_FIRST");
    expect(c).toContain("اعرض الباقي");
  });
  it("a read with a gate never overwrites the colours on screen, a busy press is 429, a press right after a good one answers that one", () => {
    const s = readFileSync("src/server/verdict-snapshot.ts", "utf8");
    expect(s).toContain("if (snap.gate) return");
    expect(s).toContain("MIN_GAP_MS");
    expect(readFileSync("src/app/api/videos/verdict/refresh/route.ts", "utf8")).toContain("new HttpError(429");
  });
  it("the snapshot is written only by the owner's press, to one setting row", () => {
    const r = readFileSync("src/app/api/videos/verdict/refresh/route.ts", "utf8");
    expect(r).toContain('requireCapability("owner_only")');
    const s = readFileSync("src/server/verdict-snapshot.ts", "utf8");
    expect(s).toContain('key: "verdict.snapshot"');
  });
});

describe("«حدّث الحكم» (the read that keeps the copy)", () => {
  it("a press while one runs is busy, a press right after a good one answers that one, a gate never overwrites the colours on screen", async () => {
    vi.resetModules();
    const store: { value: unknown } = { value: null };
    let calls = 0;
    let release: () => void = () => undefined;
    let gate: string | null = null;
    vi.doMock("@/server/db", () => ({ db: { setting: { upsert: async (a: { update: { value: unknown } }) => void (store.value = a.update.value) } } }));
    vi.doMock("@/server/settings", () => ({ getSetting: async () => store.value }));
    vi.doMock("@/server/video-verdict-plan", () => ({
      planVideoVerdicts: async () => {
        calls++;
        await new Promise<void>((go) => (release = go));
        return { gate, stale: false, groups: [{ adSetId: "S1", state: "success", spendUsd: 1, liveVideos: 1, videos: [] }] };
      },
    }));
    const { refreshVerdictSnapshot, VerdictBusy, MIN_GAP_MS } = await import("@/server/verdict-snapshot");
    const t0 = new Date("2026-12-16T10:00:00Z");
    const first = refreshVerdictSnapshot(t0);
    await expect(refreshVerdictSnapshot(new Date(t0.getTime() + 1000))).rejects.toBeInstanceOf(VerdictBusy);
    await vi.waitFor(() => expect(calls).toBe(1));
    release();
    expect((await first).fresh).toBe(true);
    expect(calls).toBe(1);
    // right after: the kept copy, no second read
    const again = await refreshVerdictSnapshot(new Date(t0.getTime() + 5000));
    expect([again.fresh, calls]).toEqual([false, 1]);
    // later, with a gate: the colours on screen stay
    gate = "إعلانات المجموعات أكتر من الحد";
    const later = refreshVerdictSnapshot(new Date(t0.getTime() + MIN_GAP_MS + 1000));
    await vi.waitFor(() => expect(calls).toBe(2));
    release();
    const r = await later;
    expect(r.fresh).toBe(false);
    expect(Object.keys((store.value as { groups: object }).groups)).toEqual(["S1"]);
    expect(r.snap.gate).toBe(gate);
  });
});
