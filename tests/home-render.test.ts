/**
 * The home as drawn (v6 · P5, docs/rebuild-v6/02-screens.md §2): «بدّها منك» (decisions, stopped runs, alerts — three shown, the rest counted), «شغّالة هلق» and «مين شغّال» (from the live answer),
 * «وين كنا وكيف صرنا» (four tiles with their words, or what is missing), «الجاي اليوم» and «آخر النتائج». Rendered on the server (no browser): the async sections are awaited and their output drawn.
 * What is held: every number arrives computed, a missing one says why, an empty section is not drawn, and no wide صاحي / نايم switch is on the page any more.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  me: { id: "u1", role: "OWNER", demo: false } as { id: string; role: string; demo: boolean } | null,
  quiet: [] as { name: string; word: string }[],
  inbox: [] as unknown[],
  alerts: [] as unknown[],
  tasks: { demo: false, stuck: { cards: [] as unknown[], total: 0 }, upcoming: { total: 0, lines: [] as unknown[] } },
  results: { demo: false, rows: [] as unknown[], hidden: 0, hiddenWhy: null as string | null },
  compare: null as unknown,
  live: undefined as unknown,
  office: undefined as unknown,
  homeCards: null as unknown,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/server/auth", () => ({ currentCaller: async () => state.me }));
vi.mock("@/server/settings", async (orig) => ({ ...(await orig<typeof import("@/server/settings")>()), getSetting: async (k: string) => (k === "home.cards" ? state.homeCards : null) }));
vi.mock("@/server/directory", () => ({ taskKeysFor: async () => null }));
vi.mock("@/server/account-activity", () => ({ quietShutAccounts: async () => state.quiet }));
vi.mock("@/server/inbox", () => ({ loadInbox: async () => state.inbox, rowDecisions: async () => new Map() }));
vi.mock("@/lib/today-view", () => ({ loadToday: async () => ({ alerts: state.alerts }) }));
vi.mock("@/lib/tasks-view", () => ({ loadHomeTasks: async () => state.tasks, loadResults: async () => state.results }));
vi.mock("@/lib/compare-view", () => ({ loadCompare: async () => state.compare }));
vi.mock("@/components/tasks/live", () => ({ useLive: () => ({ data: state.live }) }));
vi.mock("@/components/tasks/office", () => ({ useOffice: () => ({ data: state.office }) }));

import { HomeCardsSection, NumbersSection, ResultsSection, TopStatus, UpcomingSection } from "@/components/home/home-sections";
import { RunningNow, WhoWorks } from "@/components/home/live-sections";
import { homeTiles } from "@/core/compare";
import { buildOffice } from "@/core/office";
import { homePlan } from "@/core/home";
import { fromApproval, type ApprovalIn } from "@/core/inbox";
import { SET_KEYS, type NumbersSet } from "@/core/numbers";
import { numbersReadiness, type SourceFacts } from "@/core/numbers-readiness";
import { buildNow, type ViewJob, type ViewRun } from "@/core/tasks-view";

const NOW = new Date("2026-11-22T17:00:00.000Z");
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

const ask = (id: string, title: string): ApprovalIn => ({ id, title, why: "ليش", numbers: [], options: [{ key: "approve", label: "وافق" }, { key: "reject", label: "ارفض" }], amount: null, urgency: "orange", kind: null, source: "mcp", workflowKey: null, expiresAt: null, postponedUntil: null, createdAt: "2026-11-22T10:00:00.000Z" });
const graph = { nodes: [{ id: "start", type: "trigger" as const, label: "بداية" }, ...["a", "b"].map((id) => ({ id, type: "step" as const, label: `خطوة ${id}`, executor: "claude_mcp" as const }))], edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }] };
const job: ViewJob = { key: "stock", number: 14, name: "تنبيهات المخزون", domain: "ads", kind: "recurring", schedule: null, scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph };
const failedRun: ViewRun = { id: "r1", jobKey: "stock", status: "failed", trigger: "schedule", scheduledFor: null, startedAt: "2026-11-22T16:00:00.000Z", heartbeatAt: null, finishedAt: "2026-11-22T16:04:00.000Z", endReason: null, summary: null, doneBy: null, nodeStates: { a: { status: "failed", at: "2026-11-22T16:03:00.000Z", error: "ما قدرنا نقرا المخزون" } } };
const stuckCards = () => buildNow({ jobs: [job], runs: [failedRun], tasks: [], names: { claude: "Claude الرئيسي" }, now: NOW }).lanes.find((l) => l.key === "stuck")!.cards;

beforeEach(() => {
  state.me = { id: "u1", role: "OWNER", demo: false };
  state.inbox = [];
  state.alerts = [];
  state.quiet = [];
  state.tasks = { demo: false, stuck: { cards: [], total: 0 }, upcoming: { total: 0, lines: [] } };
  state.results = { demo: false, rows: [], hidden: 0, hiddenWhy: null };
  state.live = undefined;
  state.office = undefined;
  state.homeCards = null;
});

describe("the status bar and «بانتظار قرارك» (D199)", () => {
  it("nothing wrong: ONE line that says so, no bar to open and no card; the decisions line still leads to the inbox", async () => {
    const out = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(out).toContain("ما في شي بدّه انتباه ✓");
    expect(out).not.toContain("<details");
    expect(out).toContain('href="/inbox"');
    expect(out).toContain("ما في قرار ✓");
  });

  it("the bar says how many things need attention (the stopped runs and the alerts that ask) and opens on them; the decisions are counted on their own line, not in the bar", async () => {
    state.inbox = [1, 2, 3, 4].map((n) => fromApproval(ask(`a${n}`, `قرار رقم ${n}`)));
    state.tasks.stuck = { cards: stuckCards(), total: 1 };
    state.alerts = [{ key: "k", tone: "danger", text: "الاختبارات أخدت 31% من الصرف", href: "/ads" }];
    const out = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(out).toContain("2 شغلات بدها انتباه"); // 1 stopped run + 1 alert
    expect(out).toContain("<details");
    expect(out).toContain("تنبيهات المخزون"); // the stopped run's card is inside the bar
    expect(out).toContain("الاختبارات أخدت"); // a red alert is never cut off
    expect(out).toMatch(/بانتظار قرارك[^]*>4</); // the decisions: one line with their number
    expect(out).not.toContain("قرار رقم 1"); // the cards are the inbox's, not spread on the dashboard
    expect(out).toContain("كل القرارات");
  });

  it("one thing is «شغلة وحدة»; a red one colours the bar red, an orange one orange; an informational alert is a quiet «للعلم» line and is not counted", async () => {
    state.alerts = [
      { key: "w", tone: "warn", text: "مخزون TIN01: بيكفي 4 يوم", href: "/ads?product=TIN01" },
      { key: "i", tone: "info", text: "معلومة بس", href: "/ads" },
    ];
    const warn = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(warn).toContain("شغلة وحدة بدها انتباه");
    expect(warn).toContain("border-warn/40");
    expect(warn).toContain('href="/ads?product=TIN01"');
    expect(warn).toContain("للعلم: معلومة بس");
    state.alerts = [{ key: "d", tone: "danger", text: "حملة فوق التعادل", href: "/ads" }];
    expect(render(await TopStatus({ plan: homePlan("OWNER") }))).toContain("border-danger/40");
  });

  it("a shut account that spent nothing is NOT in the count: it is one grey folded line «حسابات معطّلة (2)»", async () => {
    state.quiet = [
      { name: "كيوان 2", word: "معطّل" },
      { name: "richy 5", word: "دفعة متأخرة" },
    ];
    state.alerts = [
      { key: "s1", tone: "danger", kind: "account_restricted", text: "كيوان 2: حالة الحساب عند ميتا: معطّل — نزّلت المستوى لصفر", href: "/ads/health#safety" },
      { key: "s2", tone: "danger", kind: "account_restricted", text: "richy 5: مشكلة بالدفع", href: "/ads/health#safety" },
    ];
    const out = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(out).toContain("ما في شي بدّه انتباه ✓");
    expect(out).toContain("حسابات معطّلة (2)");
    expect(out).toContain("كيوان 2 — معطّل");
    expect(out).not.toContain("نزّلت المستوى لصفر");
    expect(out).not.toContain("border-danger");
    // an account that DID spend keeps its red alert
    state.quiet = [{ name: "richy 5", word: "دفعة متأخرة" }];
    const spent = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(spent).toContain("شغلة وحدة بدها انتباه");
    expect(spent).toContain("كيوان 2: حالة الحساب");
    expect(spent).toContain("حسابات معطّلة (1)");
  });

  it("a stopped run inside the bar is the same card as in «هلق»: its number, its word, its rope and the buttons of its state", async () => {
    state.tasks.stuck = { cards: stuckCards(), total: 1 };
    const out = render(await TopStatus({ plan: homePlan("OWNER") }));
    expect(out).toContain("تنبيهات المخزون");
    expect(out).toContain("وقفت");
    expect(out).toContain("أعد المحاولة من هون");
    expect(out).toContain('href="/tasks/stock/runs/r1"');
    expect(out).toContain('role="img"'); // the light strip
  });

  it("a role with no inbox gets no decisions line, and one that may not control a run gets no button that changes it", async () => {
    state.me = { id: "u3", role: "ANALYST", demo: false };
    state.tasks.stuck = { cards: stuckCards(), total: 1 };
    const out = render(await TopStatus({ plan: homePlan("ANALYST") }));
    expect(out).not.toContain("بانتظار قرارك");
    expect(out).not.toContain("أعد المحاولة");
    expect(out).toContain("شوف التشغيل");
  });
});

describe("«وين كنا وكيف صرنا»", () => {
  const facts: SourceFacts = { now: NOW.toISOString(), metaLinked: true, spendYesterday: true, omsLinked: true, omsLastPullAt: "2026-11-22T16:30:00.000Z", productsWithoutBreakeven: 0, unmappedFolders: 0, productsWithoutName: 0, stockFresh: true };
  const set = (over: Partial<NumbersSet>): NumbersSet => ({ ...Object.fromEntries(SET_KEYS.map((k) => [k, null])), ...over }) as NumbersSet;
  const compare = (cur: NumbersSet, prev: NumbersSet, f: SourceFacts = facts) => {
    const tiles = homeTiles(cur, prev, f, { days: 7, toDay: "2026-11-21" });
    return { demo: false, range: { key: "custom", from: "2026-11-15", to: "2026-11-21", days: 7 }, prev: { from: "2026-11-08", to: "2026-11-14" }, tiles, facts: f, readiness: numbersReadiness(f), allMissing: tiles.every((t) => t.now === null) };
  };

  it("six tiles: the number now, «كنا», the difference IN WORDS, the source and «مبدئي» on the rate", async () => {
    state.compare = compare(set({ costPerOrder: 2.96, ordersIn: 987, confirmedDay: 490, costPerConfirmedDay: 5.96, confirmRate: 57, spend: 2814 }), set({ costPerOrder: 3.42, ordersIn: 826, confirmedDay: 410, costPerConfirmedDay: 7.36, confirmRate: 50, spend: 3017 }));
    const out = render(await NumbersSection({ plan: homePlan("OWNER") }));
    expect(count(out, /كنا </g)).toBe(6);
    for (const words of ["أرخص 13%", "أكتر 19%", "أحسن 7 نقاط", "نزل 7%", "أرخص 19%"]) expect(out, words).toContain(words);
    expect(out).toContain("تكلفة الطلب الجديد");
    expect(out).toContain("طلبات جديدة باليوم");
    expect(out).toContain("طلبات مؤكدة باليوم");
    expect(out).toContain("تكلفة الطلب المؤكد");
    expect(out).not.toContain("الحقيقي");
    expect(out).not.toContain("حقيقية باليوم");
    expect(out).toContain("الصرف باليوم");
    expect(out).toContain("402$"); // the day's average, written whole
    expect(out).toContain("مبدئي"); // the confirm rate of yesterday can still move
    expect(out).toContain("آخر 7 أيام مقابل الـ7 اللي قبلهم");
    expect(out).toContain('href="/numbers"'); // «كل الأرقام» leads to the summary (P6)
    expect(out).toContain("كل الأرقام");
    expect(out).not.toContain("شو ناقص لتطلع الأرقام");
  });

  it("a missing tile says WHY under a dash — never a zero", async () => {
    state.compare = compare(set({ ordersIn: 70 }), set({ ordersIn: 56 }));
    const out = render(await NumbersSection({ plan: homePlan("OWNER") }));
    expect(out).toContain("ما في صرف مسجّل للفترة");
    expect(out).toContain("أكتر 25%");
    expect(out).not.toContain("0.00$");
  });

  it("all four missing: the card «شو ناقص لتطلع الأرقام» in place of four dashes, each missing thing with its button", async () => {
    const none: SourceFacts = { ...facts, metaLinked: false, spendYesterday: false, omsLinked: false, omsLastPullAt: null, stockFresh: false, productsWithoutBreakeven: 5 };
    state.compare = compare(set({}), set({}), none);
    const out = render(await NumbersSection({ plan: homePlan("OWNER") }));
    expect(out).toContain("شو ناقص لتطلع الأرقام");
    expect(out).toContain("الصرف ناقص: ميتا مش مربوطة، وClaude ما بعت أرقام أمس");
    expect(out).toContain("5 منتجات بلا نقطة تعادل");
    expect(out).toContain("اربط ميتا");
    expect(out).toContain('href="/settings/connections"');
    expect(out).not.toContain("كنا <");
  });

  it("a role that cannot open the settings sees what is missing but no button that would lead to a closed door", async () => {
    state.me = { id: "u2", role: "ADS_MANAGER", demo: false };
    const none: SourceFacts = { ...facts, metaLinked: false, spendYesterday: false, omsLinked: false, omsLastPullAt: null, stockFresh: false, productsWithoutBreakeven: 5 };
    state.compare = compare(set({}), set({}), none);
    const out = render(await NumbersSection({ plan: homePlan("ADS_MANAGER") }));
    expect(out).toContain("الصرف ناقص: ميتا مش مربوطة");
    expect(out).not.toContain("اربط ميتا");
    expect(out).not.toContain('href="/settings/connections"');
    expect(out).toContain('href="/numbers"'); // «كل الأرقام»: the numbers place is the ads' and the operations' together
  });
});

describe("«الجاي اليوم» and «آخر النتائج»", () => {
  const line = (n: number) => ({ id: `u${n}`, time: `2${n}:00`, jobKey: `j${n}`, number: n, name: `مهمة ${n}`, who: "Claude الرئيسي", line: null, href: `/tasks/j${n}` });

  it("the first THREE moments to come (D199), with the word «جاية», and the link to the whole day with how many there are", async () => {
    state.tasks.upcoming = { total: 6, lines: [1, 2, 3, 4, 5, 6].map(line) };
    const out = render(await UpcomingSection());
    expect(count(out, /جاية/g)).toBe(3);
    expect(out).toContain("مهمة 3");
    expect(out).not.toContain("مهمة 4");
    expect(out).toContain('href="/tasks/day"');
    expect(out).toContain("كل جدول اليوم (6)");
  });

  it("nothing to come: the section is not drawn", async () => {
    expect(await UpcomingSection()).toBeNull();
  });

  it("the last three results, each with its word and its sentence; the rest is behind «الكل»", async () => {
    state.results.rows = [1, 2, 3, 4].map((n) => ({ id: `run:${n}`, kind: "run", title: `نتيجة ${n}`, jobKey: "j", jobNumber: n, domain: "ads", status: n === 3 ? "failed" : "ok", at: "2026-11-22T10:00:00.000Z", summary: `14 طلب نزلوا على الشحن (${n})`, hasFull: true, href: `/tasks/results/run:${n}`, empty: false, count: 1 }));
    const out = render(await ResultsSection());
    expect(out).toContain("نتيجة 3");
    expect(out).not.toContain("نتيجة 4");
    expect(out).toContain("خلصت");
    expect(out).toContain("وقفت");
    expect(out).toContain("14 طلب نزلوا على الشحن (1)");
    expect(out).toContain('href="/tasks/results"');
  });

  it("no result: the section is not drawn", async () => {
    expect(await ResultsSection()).toBeNull();
  });
});

describe("«شغّالة هلق» and «مين شغّال» — from the live answer", () => {
  const steps = [
    { id: "a", n: 1, no: "14.1", label: "اقرا", lamp: "done", note: null, startedAt: null, endedAt: null, error: null, inferred: false },
    { id: "b", n: 2, no: "14.2", label: "قارن", lamp: "run", note: null, startedAt: null, endedAt: null, error: null, inferred: false },
  ];
  const liveRun = (id: string, status: string, name: string) => ({ id, jobKey: "team", jobNumber: 10, jobName: name, status, lamp: "run", scheduledFor: null, startedAt: "2026-11-22T16:00:00.000Z", heartbeatAt: null, sentence: `هلق عند الخطوة 2 من 2 (${name})`, steps });

  it("a card for every run that is going — its number, name, rope and sentence — and none for the ones that wait or finished", () => {
    state.live = { at: NOW.toISOString(), agents: [], queue: [], runs: [liveRun("r1", "running", "جولة الفريق"), liveRun("r2", "waiting", "بانتظار قرار"), liveRun("r3", "ok", "خلصت")] };
    const out = render(h(RunningNow));
    expect(out).toContain("شغّالة هلق");
    expect(out).toContain("جولة الفريق");
    expect(out).not.toContain("بانتظار قرار");
    expect(count(out, /data-state="run"/g)).toBe(1);
    expect(out).toContain('href="/tasks/team/runs/r1"');
    expect(out).toContain('role="img"');
    expect(out).toContain("هلق عند الخطوة 2 من 2");
  });

  it("nothing going, or no answer yet: not drawn", () => {
    expect(render(h(RunningNow))).toBe("");
    state.live = { at: NOW.toISOString(), agents: [], queue: [], runs: [liveRun("r2", "waiting", "x")] };
    expect(render(h(RunningNow))).toBe("");
  });

  it("who is working (a short strip of the office): a character and a word for each desk — what the site saw; the ones with something going on first; nobody in the directory, not drawn", () => {
    const actor = (key: string, name: string, lastSeenAt: Date | null) => ({ key, name, kind: "agent" as const, team: null, active: true, thinks: true, preset: null, lastSeenAt, deskOrder: null });
    const office = (actors: ReturnType<typeof actor>[], runs: { id: string; workflowId: string; status: string; startedAt: Date; nodeStates: never }[] = []) =>
      buildOffice({ now: NOW, actors, systems: {}, reach: [], runs, jobs: [{ id: "j1", key: "stock", name: "تنبيهات المخزون", assigneeKey: "claude", graph }], approvals: [], requests: [], taskAssignees: [] });
    state.office = office([actor("muse", "ميوز", new Date("2026-11-22T14:00:00.000Z")), actor("claude", "Claude الرئيسي", NOW)], [{ id: "r1", workflowId: "j1", status: "running", startedAt: NOW, nodeStates: {} as never }]);
    const out = render(h(WhoWorks));
    expect(out).toContain("مين شغّال");
    expect(out).toContain("المكتب كله");
    expect(out).toContain("Claude الرئيسي");
    expect(out).toContain("ميوز");
    expect(out).toContain("شغّال");
    expect(out).toContain("جاهز");
    // the one at work comes first
    expect(out.indexOf("Claude الرئيسي")).toBeLessThan(out.indexOf("ميوز"));
    expect(out).toContain('href="/tasks"');
    state.office = office([]);
    expect(render(h(WhoWorks))).toBe("");
  });
});

describe("«اللي صار أمس وبالليل» on the home (v7 · step 6 part 2, D252)", () => {
  const card = { kind: "summary", key: "morning:account", title: "أرقام أمس", state: "fyi", facts: [{ label: "الصرف", source: "ميتا" }] };
  const keep = (day: string) => ({ morning: { day, cards: [card] } });
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T07:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());
  const draw = async () => render(await HomeCardsSection());

  it("the older dashboard keeps its way: with no card ever kept it draws nothing", async () => {
    expect(await HomeCardsSection()).toBeNull();
  });
  it("D342: with no card ever kept the office home still has both places, says why, and the owner may build them", async () => {
    const html = render(await HomeCardsSection({ always: true }));
    expect(html).toContain("شو صار امبارح بالليل");
    expect(html).toContain("شو صار اليوم");
    expect(html).toContain("لسا ما انبنت بطاقة أمس");
    expect(html).toContain("بطاقة اليوم بتنبني آخر اليوم");
    expect((html.match(/ابنيها هلق/g) ?? []).length).toBe(2);
    state.me = { id: "u3", role: "ADS_MANAGER", demo: false };
    expect(render(await HomeCardsSection({ always: true }))).not.toContain("ابنيها هلق");
    state.me = { id: "owner", role: "OWNER", demo: false };
  });
  it("draws today's card with no old-day notice, and says it is the whole account", async () => {
    state.homeCards = keep("2026-11-22");
    const html = await draw();
    expect(html).toContain("أرقام أمس");
    expect(html).toContain("كل الحسابات");
    expect(html).not.toContain("اللي قبل");
  });
  it("a card of an older day says which day it is from, never passed off as today's", async () => {
    state.homeCards = keep("2026-11-19");
    const html = await draw();
    expect(html).toContain("أرقام أمس");
    expect(html).toContain("2026-11-19");
  });
  it("is for the roles that may see the ads only", async () => {
    state.homeCards = keep("2026-11-22");
    state.me = { id: "u2", role: "MEMBER", demo: false };
    expect(await HomeCardsSection()).toBeNull();
    state.me = null;
    expect(await HomeCardsSection()).toBeNull();
  });
});

describe("«اللي صار اليوم» on the home (v7 · step 6 part 3, D256)", () => {
  const ev = { kind: "summary", key: "evening:account", title: "أرقام اليوم لحد هلأ", state: "fyi", facts: [{ label: "الصرف", source: "ميتا" }] };
  const mo = { kind: "summary", key: "morning:account", title: "أرقام أمس", state: "fyi", facts: [{ label: "الصرف", source: "ميتا" }] };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T19:30:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());
  const draw = async () => render(await HomeCardsSection());

  it("shows today's end-of-day card above the morning one", async () => {
    state.homeCards = { morning: { day: "2026-11-22", cards: [mo] }, evening: { day: "2026-11-22", cards: [ev] } };
    const html = await draw();
    expect(html).toContain("شو صار اليوم");
    expect(html.indexOf("أرقام اليوم لحد هلأ")).toBeLessThan(html.indexOf("أرقام أمس"));
  });
  it("shows it alone when no morning card was kept", async () => {
    state.homeCards = { morning: { day: null, cards: [] }, evening: { day: "2026-11-22", cards: [ev] } };
    const html = await draw();
    expect(html).toContain("أرقام اليوم لحد هلأ");
    expect(html).not.toContain("أرقام أمس");
  });
  it("is for the roles that may see the ads only, the end-of-day card too", async () => {
    state.homeCards = { morning: { day: null, cards: [] }, evening: { day: "2026-11-22", cards: [ev] } };
    state.me = { id: "u2", role: "MEMBER", demo: false };
    expect(await HomeCardsSection()).toBeNull();
    state.me = { id: "owner", role: "OWNER", demo: false };
  });
  it("after midnight the finished day's card stays, with its day, until the new morning card exists", async () => {
    state.homeCards = { morning: { day: "2026-11-21", cards: [mo] }, evening: { day: "2026-11-21", cards: [ev] } };
    vi.setSystemTime(new Date("2026-11-21T22:30:00.000Z")); // 01:30 on the 22nd in Amman
    const html = await draw();
    expect(html).toContain("أرقام اليوم لحد هلأ");
    expect(html).toContain("هاي بطاقة يوم 2026-11-21");
  });
  it("an end-of-day card of an older day is not shown (it would pass for today's)", async () => {
    state.homeCards = { morning: { day: "2026-11-22", cards: [mo] }, evening: { day: "2026-11-21", cards: [ev] } };
    const html = await draw();
    expect(html).not.toContain("أرقام اليوم لحد هلأ");
    expect(html).toContain("أرقام أمس");
  });
});
