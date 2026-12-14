/**
 * THE CHAIN OF A TASK (the block on top of a task's page): a full sheet, an empty sheet (everything grey «ناقص»), a task that never ran, links by who may see them, the rules folded after four lines. Every name, number and link here is invented.
 * Rendered on the server (no browser).
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChainBlock, type TaskChainData } from "@/components/tasks/chain-block";
import { chainPlaces, chainResult, chainRules, chainSteps, gateRun, topicLink } from "@/core/job-chain";
import { normalizeBook } from "@/core/telegram-topics";
import type { WfGraph } from "@/core/workflow";

const full: WfGraph = {
  nodes: [
    { id: "start", type: "trigger", label: "كل ليلة" },
    { id: "a", type: "step", label: "اقرا الحملات", desc: "بتقرا أرقام اليوم", startedBy: "claude", handoffTo: "emp1", resultTo: { kind: "telegram_topic", name: "المشاكل" }, inputs: "حسابات الإعلانات" },
    { id: "b", type: "step", label: "راجع النتيجة", desc: "بيراجع", startedBy: "person:emp1", handoffTo: "owner", resultTo: { kind: "site", name: "بطاقة" }, outputs: "ملاحظات" },
    { id: "c", type: "step", label: "سجّل بالشيت", desc: "بيكتب", handoffTo: "site", resultTo: { kind: "sheet", name: "الشيت العام", ref: "https://example.com/sheet" } },
  ],
  edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "c" }],
};
const empty: WfGraph = { nodes: [{ id: "start", type: "trigger", label: "كل ليلة" }, { id: "a", type: "step", label: "خطوة أولى" }, { id: "b", type: "step", label: "خطوة تانية" }], edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }] };
const names = { emp1: "موظفة1" };
const book = normalizeBook({ chats: { management: "-1009999999999" }, threads: { problems: 7 } });

describe("the steps", () => {
  it("a full sheet: who, what it receives from the step before, what it does, whom it hands to", () => {
    const s = chainSteps(full, names, "المنفّذ");
    expect(s).toHaveLength(3); // the start is not a step
    expect(s[0]).toMatchObject({ n: 1, who: { text: "Claude" }, receives: { text: "حسابات الإعلانات" }, what: { text: "بتقرا أرقام اليوم" }, handsTo: { text: "موظفة1" } });
    expect(s[1]).toMatchObject({ who: { text: "موظفة1" }, receives: { text: "توبيك تيليجرام: المشاكل" }, handsTo: { text: "المالك" } });
    expect(s[2]).toMatchObject({ who: { text: "المنفّذ (منفّذ المهمة)" }, receives: { text: "الموقع: بطاقة" }, handsTo: { text: "الموقع" } }); // nobody starts it: the task's doer
  });
  it("an empty sheet: nothing is guessed — every field is the grey «ناقص» sentence (or «—» for what it receives)", () => {
    const s = chainSteps(empty, {}, null);
    for (const x of s) expect([x.who, x.what, x.handsTo].map((v) => v.missing)).toEqual(["ناقص: مين", "ناقص: شو", "ناقص: لمين"]);
    expect(s.map((x) => x.receives.text)).toEqual(["—", "—"]);
  });
});

describe("what a step receives, by the arrows", () => {
  const g = (extra: object[], edges: { from: string; to: string }[]): WfGraph => ({ nodes: [{ id: "start", type: "trigger", label: "x" }, ...(extra as WfGraph["nodes"])], edges });
  it("its own written input wins; two arrows into it say nothing single; a step before it that is switched off never ran", () => {
    const own = chainSteps(g([{ id: "a", type: "step", label: "أ", resultTo: { kind: "site", name: "بطاقة" } }, { id: "b", type: "step", label: "ب", inputs: "مكتوب عنده" }], [{ from: "start", to: "a" }, { from: "a", to: "b" }]), {}, null);
    expect(own[1]!.receives.text).toBe("مكتوب عنده");
    const two = chainSteps(g([{ id: "a", type: "step", label: "أ", outputs: "ناتج أ" }, { id: "b", type: "step", label: "ب", outputs: "ناتج ب" }, { id: "c", type: "step", label: "ج" }], [{ from: "start", to: "a" }, { from: "start", to: "b" }, { from: "a", to: "c" }, { from: "b", to: "c" }]), {}, null);
    expect(two[2]!.receives.text).toBe("—");
    const off = chainSteps(g([{ id: "a", type: "step", label: "أ", outputs: "ناتج أ", disabled: true }, { id: "b", type: "step", label: "ب" }], [{ from: "start", to: "a" }, { from: "a", to: "b" }]), {}, null);
    expect(off[0]).toMatchObject({ off: true });
    expect(off[1]!.receives.text).toBe("—");
  });
  it("it reads the step the arrow comes from, not the one drawn just before it", () => {
    const s = chainSteps(g([{ id: "a", type: "step", label: "أ", outputs: "ناتج أ" }, { id: "x", type: "step", label: "س", outputs: "ناتج س" }, { id: "b", type: "step", label: "ب" }], [{ from: "start", to: "a" }, { from: "start", to: "x" }, { from: "a", to: "b" }]), {}, null);
    expect(s.find((x) => x.id === "b")!.receives.text).toBe("ناتج أ");
  });
  it("a step nobody wrote «مين» for shows the task's doer and says so; with no doer it is the grey sentence", () => {
    expect(chainSteps(empty, {}, "منفّذ")[0]!.who).toEqual({ text: "منفّذ (منفّذ المهمة)" });
    expect(chainSteps(empty, {}, null)[0]!.who).toEqual({ missing: "ناقص: مين" });
  });
});

describe("the rules", () => {
  it("four lines are open, the rest folds; none written is null", () => {
    expect(chainRules(null)).toBeNull();
    expect(chainRules("  \n ")).toBeNull();
    const r = chainRules("1\n2\n\n3\n4\n5\n6")!;
    expect(r.shown).toEqual(["1", "2", "3", "4"]);
    expect(r.more).toEqual(["5", "6"]);
  });
});

describe("where the result shows", () => {
  const base = { graph: full, resultTopic: "problems", sheetTargets: ["شغل سوريا ← تيمو"], book, links: true, siteHref: "/tasks/results" };
  it("every place once, each with its link — a Telegram link from the register's numbers, the site's card, a sheet link only when its pointer is a real https address; else «ناقص: رابط»", () => {
    const p = chainPlaces(base);
    expect(p.map((x) => `${x.kind}: ${x.name}`)).toEqual(["توبيك تيليجرام: المشاكل", "الموقع: بطاقة", "شيت: الشيت العام", "شيت: شغل سوريا ← تيمو"]);
    expect(p[0]).toMatchObject({ link: "https://t.me/c/9999999999/7", noLink: null, gap: null });
    expect(p[1]!.link).toBe("/tasks/results");
    expect(p[2]!.link).toBe("https://example.com/sheet");
    expect(p[3]).toMatchObject({ link: null, noLink: "ناقص: رابط" });
  });
  it("a topic the register has no numbers for says what is missing, with no link", () => {
    const p = chainPlaces({ ...base, book: normalizeBook({}) });
    expect(p[0]).toMatchObject({ link: null, noLink: "ناقص: رابط" });
    expect(p[0]!.gap).toContain("ناقص");
    expect(chainPlaces({ ...base, book: null })[0]!.gap).toContain("ناقص");
  });
  it("a switched-off step writes no place; a workspace card keeps its kind; one name once; no site path without links", () => {
    const g: WfGraph = { nodes: [{ id: "start", type: "trigger", label: "x" }, { id: "a", type: "step", label: "أ", resultTo: { kind: "ws_card", name: "كرت", ref: "https://example.com/c" } }, { id: "b", type: "step", label: "ب", resultTo: { kind: "ws_card", name: "كرت" } }, { id: "c", type: "step", label: "ج", disabled: true, resultTo: { kind: "sheet", name: "مطفي" } }], edges: [] };
    const p = chainPlaces({ ...base, graph: g, resultTopic: null, sheetTargets: [] });
    expect(p.map((x) => `${x.kind}: ${x.name}`)).toEqual(["كرت الورك سبيس: كرت"]);
    expect(chainPlaces({ ...base, graph: { ...g, nodes: [...g.nodes, { id: "d", type: "step", label: "د", resultTo: { kind: "site", name: "بطاقة" } }] }, resultTopic: null, sheetTargets: [], links: false }).every((x) => x.link === null)).toBe(true);
  });
  it("those who may not work the task see the places but no link and no register number", () => {
    const p = chainPlaces({ ...base, links: false });
    expect(p.every((x) => x.link === null && x.noLink === null)).toBe(true);
  });
  it("a sheet pointer is a link only when it is a plain https address: javascript:, data:, http:, a user part, quotes, angle brackets and new lines give none", () => {
    const place = (ref: string) => chainPlaces({ ...base, resultTopic: null, graph: { nodes: [{ id: "start", type: "trigger", label: "x" }, { id: "a", type: "step", label: "s", resultTo: { kind: "sheet", name: "تبويب", ref } }], edges: [{ from: "start", to: "a" }] }, sheetTargets: [] })[0]!;
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://example.com/a", "https://a.com@evil.example/", 'https://example.com/a"b', "https://example.com/<b>", "https://example.com/a\nb", "//example.com", "https://localhost"]) expect(place(bad).link, bad).toBeNull();
    expect(place("https://example.com/s?x=1")).toMatchObject({ link: "https://example.com/s?x=1", host: "example.com" });
  });
  it("a chat number of another shape has no link (never built by a guess)", () => {
    expect(topicLink("-1009999999999", 7)).toBe("https://t.me/c/9999999999/7");
    expect(topicLink("-12345", 7)).toBeNull();
    expect(topicLink("-1009999999999", 0)).toBeNull();
  });
});

describe("the last run", () => {
  it("a role that may not read this area's results gets no summary and no proof; a live run says it is live", () => {
    const run = { live: true, word: "شغّالة", at: "08:14", summary: "تمام", nodeStates: { a: { proof: "إثبات" } } };
    expect(gateRun(run, true)).toBe(run);
    const closed = chainResult(gateRun(run, false), full)!;
    expect(closed).toMatchObject({ live: true, summary: null, proofs: [] });
    expect(render(h(ChainBlock, { chain: { ...data(full), result: closed } }))).toContain("التشغيل الحالي");
    expect(render(h(ChainBlock, { chain: { ...data(full), result: closed } }))).not.toContain("ناقص: ملخص التشغيل");
    expect(gateRun(null, false)).toBeNull();
  });
  it("its word, time, first summary line and the proof of each step", () => {
    const r = chainResult({ live: false, word: "خلصت", at: "08:14", summary: "\nتمام اليوم\nسطر تاني", nodeStates: { a: { proof: "رابط الإثبات" }, b: {}, start: { proof: "x" } } }, full)!;
    expect(r).toMatchObject({ word: "خلصت", at: "08:14", summary: "تمام اليوم" });
    expect(r.proofs).toEqual([{ title: "اقرا الحملات", proof: "رابط الإثبات" }]);
  });
  it("a task that never ran has no result", () => {
    expect(chainResult(null, full)).toBeNull();
  });
});

const data = (g: WfGraph, over: Partial<TaskChainData> = {}): TaskChainData => ({
  name: "جولة التوقيف",
  on: true,
  schedule: "كل ليلة 11:30",
  countries: "سوريا والأردن",
  steps: chainSteps(g, names, "المنفّذ"),
  rules: chainRules("قاعدة 1\nقاعدة 2\nقاعدة 3\nقاعدة 4\nقاعدة 5"),
  result: chainResult({ live: false, word: "خلصت", at: "08:14", summary: "تمام", nodeStates: { a: { proof: "إثبات 1" } } }, g),
  places: chainPlaces({ graph: g, resultTopic: "problems", sheetTargets: [], book, links: true, siteHref: "/tasks/results" }),
  ...over,
});

describe("the block as drawn", () => {
  it("a job with a full sheet: head, steps with arrows, rules (one folded), result, places with links", () => {
    const html = render(h(ChainBlock, { chain: data(full) }));
    for (const w of ["جولة التوقيف", "شغّالة", "الموعد: كل ليلة 11:30", "①", "②", "③", "مين:", "استلم:", "شو:", "بيسلّم لـ:", "📋 القواعد", "كمان سطر", "🏁 النتيجة", "آخر تشغيل: 08:14", "وين بتنعرض:", "الرابط ←", "https://t.me/c/9999999999/7"]) expect(html).toContain(w);
    expect(html).not.toContain("ناقص: مين");
    expect((html.match(/<svg/g) ?? []).length).toBe(2); // an arrow between three steps
  });
  it("a job with an empty sheet: every field is grey «ناقص», no rules, no place", () => {
    const html = render(h(ChainBlock, { chain: data(empty, { steps: chainSteps(empty, {}, null), rules: null, result: null, places: [] }) }));
    for (const w of ["ناقص: مين", "ناقص: شو", "ناقص: لمين", "ناقص: قواعد المهمة", "ناقص: وين بتنعرض النتيجة"]) expect(html).toContain(w);
    expect(html).not.toContain("الرابط ←");
  });
  it("a switched-off step stays on the chain, marked", () => {
    const html = render(h(ChainBlock, { chain: data({ nodes: [{ id: "start", type: "trigger", label: "x" }, { id: "a", type: "step", label: "مطفية", disabled: true }], edges: [{ from: "start", to: "a" }] }) }));
    expect(html).toContain("مطفية");
    expect(html).toContain("موقوفة");
  });
  it("a job that never ran says so, and a stopped one says it is stopped", () => {
    const html = render(h(ChainBlock, { chain: data(full, { result: null, on: false }) }));
    expect(html).toContain("ما اشتغلت لسا");
    expect(html).toContain("موقوفة");
  });
  it("an outside link carries rel/target and shows where it leads; a person who may not work the task gets no href and no Telegram address at all", () => {
    const html = render(h(ChainBlock, { chain: data(full) }));
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("t.me ←");
    const hidden = render(h(ChainBlock, { chain: data(full, { places: chainPlaces({ graph: full, resultTopic: "problems", sheetTargets: [], book, links: false, siteHref: "/tasks/results" }) }) }));
    expect(hidden).not.toContain("href=");
    expect(hidden).not.toContain("t.me");
    expect(hidden).not.toContain("9999999999");
  });
  it("a place with no link says «ناقص: رابط»", () => {
    const html = render(h(ChainBlock, { chain: data(full, { places: [{ kind: "شيت", name: "تبويب", link: null, host: null, noLink: "ناقص: رابط", gap: null }] }) }));
    expect(html).toContain("ناقص: رابط");
  });
  it("a task with no steps written says so", () => {
    expect(render(h(ChainBlock, { chain: data({ nodes: [{ id: "start", type: "trigger", label: "x" }], edges: [] }) }))).toContain("ما في خطوات");
  });
});
