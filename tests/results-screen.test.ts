/**
 * «النتائج» (9-B, D278) as drawn: the chips with their counts and «الكل» first, the date control beside the dates it covers, the state and source filters, «طلباتي», the search, «رتّب الأنواع» for the owner alone, and the cards with their source label.
 * Rendered on the server (no browser). Every name is invented.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined, refresh: () => undefined }), usePathname: () => "/tasks/results", useSearchParams: () => new URLSearchParams("type=supplier&q=x") }));

import { ResultCardList } from "@/components/tasks/result-card-list";
import { ResultsFilters, coversWords } from "@/components/tasks/results-filters";
import { resultsPeriod } from "@/core/compare";
import { parseResultFilters } from "@/core/results-filter";
import { PeriodSwitcher } from "@/components/numbers/period-switcher";
import { PAGE_GUIDE } from "@/lib/guide";
import type { ListedCard } from "@/server/result-list";

const NOW = new Date("2026-12-14T09:00:00Z");
const period = resultsPeriod({}, NOW);
const chips = [{ key: "supplier", name: "مورد", count: 5 }, { key: "t-1", name: "فكرة", count: 2 }];
const sources = [{ key: "s1", name: "بحث الموردين", count: 4 }];
const view = (over: Partial<Parameters<typeof ResultsFilters>[0]> = {}) => render(h(ResultsFilters, { base: {}, filters: parseResultFilters({}), all: 7, chips, sources, period, today: "2026-12-14", owner: false, ...over }));

describe("the chips and the filter box", () => {
  it("«الكل» first with its count, then each type with its own, the one chosen marked; nothing but what the register gave", () => {
    const html = view({ filters: parseResultFilters({ type: "supplier" }) });
    expect(html.indexOf("الكل · 7")).toBeLessThan(html.indexOf("مورد · 5"));
    expect(html).toContain("فكرة · 2");
    expect(html).toMatch(/<a [^>]*aria-current="true"[^>]*href="\/tasks\/results\?type=supplier"|<a [^>]*href="\/tasks\/results\?type=supplier"[^>]*aria-current="true"/);
  });
  it("says the dates the period covers beside the choice: a seven that ends today", () => {
    expect(coversWords(period)).toBe("آخر 7 أيام · 08/12 – 14/12");
    expect(view()).toContain("آخر 7 أيام · 08/12 – 14/12");
    expect(coversWords(resultsPeriod({ p: "y" }, NOW))).toBe("أمس · 13/12");
  });
  it("has the four states, «طلباتي», the source filter (with counts) and a search that keeps the other filters", () => {
    const html = view({ owner: true, filters: parseResultFilters({ q: "مورد", mine: "1", state: "waiting" }), base: { type: "supplier", p: "y" } });
    for (const w of ["جديد", "بانتظار قرارك", "اتقرّر", "فيها مشكلة", "طلباتي", "بحث الموردين · 4", "كل المصادر", 'name="q"', 'role="search"']) expect(html).toContain(w);
    expect(html).toContain('name="type" value="supplier"');
    expect(html).toContain('name="p" value="y"');
    expect(html).not.toMatch(/type="hidden"[^>]*name="q"|name="q"[^>]*type="hidden"/); // the search word is the field itself, not a second hidden copy
  });
  it("shows «طلباتي» to the owner alone, and at most thirty sources (the one picked is always there)", () => {
    expect(view()).not.toContain("طلباتي");
    expect(view({ owner: true })).toContain("طلباتي");
    const many = Array.from({ length: 40 }, (_, i) => ({ key: `s${i}`, name: `مصدر${i}`, count: 40 - i }));
    const html = view({ sources: many, filters: parseResultFilters({ source: "s39" }) });
    expect(html).toContain("مصدر29 ·");
    expect(html).not.toContain("مصدر35 ·");
    expect(html).toContain("مصدر39 ·");
  });
  it("shows «رتّب الأنواع» to the owner alone, and a sentence when no source is on the window's results", () => {
    expect(view({ owner: true })).toContain("رتّب الأنواع");
    expect(view()).not.toContain("رتّب الأنواع");
    expect(view({ sources: [] })).toContain("ما في مصدر");
  });
  it("is in the guide: the screen's tour names the chips and the filter box", () => {
    expect(PAGE_GUIDE.results.tour.map((s) => s.target)).toEqual(expect.arrayContaining(["results-chips", "results-filters"]));
    expect(view()).toContain('data-tour="results-chips"');
    expect(view()).toContain('data-tour="results-filters"');
  });
});

const listed = (over: Partial<ListedCard> = {}): ListedCard => ({ id: "c1", card: { kind: "supplier", key: "k", title: "مورد بسعر مناسب", state: "needs_decision", facts: [], warn: null, changed: null, image: null, details: null, links: [], built_by: null } as never, filterState: "waiting", typeName: "مورد", taskKey: "night", label: "جولة الليل · بحث الموردين", at: "2026-12-14T06:00:00.000Z", buttons: [], link: null, ...over });

describe("the cards", () => {
  it("each carries the label of where it came from (task · source), its type and when, linked to its task", () => {
    const html = render(h(ResultCardList, { cards: [listed()] }));
    const flat = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(flat).toContain("جولة الليل · بحث الموردين");
    expect(html).toContain('href="/tasks/night"');
    expect(html).toContain("مورد بسعر مناسب");
    expect(html).not.toContain("اتقرّر");
  });
  it("a decided card says so; a part that is only «—» is not written (D341: no «— · —» above a card)", () => {
    const html = render(h(ResultCardList, { cards: [listed({ filterState: "decided", label: "جولة الليل · —" })] }));
    expect(html).toContain("اتقرّر");
    expect(html).not.toContain("—");
    const none = render(h(ResultCardList, { cards: [listed({ taskKey: "", label: "— · —" })] }));
    expect(none).not.toMatch(/·\s*—|—\s*·/);
  });
  it("D341: everything is INSIDE the card: where it came from and when on top, the page where it was found and the buttons at the bottom", () => {
    const html = render(h(ResultCardList, { cards: [listed({ link: { href: "https://example.test/x", host: "example.test" } })] }));
    const card = html.slice(html.indexOf("<li>"), html.indexOf("</li>"));
    // the label, the date and the link all sit inside the card's own element, not beside it
    expect(card.indexOf("جولة الليل")).toBeGreaterThan(card.indexOf('class="rounded-card'));
    expect(card).toContain("اضغط هنا · example.test");
    expect(card.lastIndexOf("</div>")).toBeGreaterThan(card.indexOf("اضغط هنا"));
  });
});

describe("the one date control", () => {
  it("is the numbers' own, with its five choices by default («اليوم لهلق» first, step 10-B) and none of «النتائج»'s", () => {
    const html = render(h(PeriodSwitcher, { period: "7", from: "2026-12-07", to: "2026-12-13", yesterday: "2026-12-13" }));
    for (const w of ["اليوم لهلق", "أمس مقابل اللي قبله", "آخر 7 أيام", "آخر 30 يوم", "مخصص"]) expect(html).toContain(w);
    // «النتائج»'s own words for the same choices are not the numbers': its «اليوم» alone and its «أمس» alone
    expect(html).not.toMatch(/>اليوم</);
    expect(html).not.toMatch(/>أمس</);
  });
  it("takes «النتائج»'s choices (today, yesterday, seven, picked) and prints the dates it covers", () => {
    const html = view();
    for (const w of ["اليوم", "أمس", "آخر 7 أيام", "مخصص"]) expect(html).toContain(w);
    expect(html).not.toContain("آخر 30 يوم");
  });
  it("«اضغط هنا» opens in a new tab with the host beside it, and a card without a link has none", () => {
    const html = render(h(ResultCardList, { cards: [listed({ link: { href: "https://shop.example.org/p/1", host: "shop.example.org" } }), listed({ id: "c2" })] }));
    expect(html).toMatch(/<a [^>]*href="https:\/\/shop\.example\.org\/p\/1"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>/);
    expect(html).toContain("اضغط هنا · shop.example.org");
    expect(html.match(/اضغط هنا/g)).toHaveLength(1);
  });
  it("shows the owner's words on the buttons, and a disabled one says why in words", () => {
    const html = render(h(ResultCardList, { cards: [listed({ buttons: [{ key: "ans", words: "اسألو", effect: "answer_task", why: null }, { key: "job", words: "افتح شغلة", effect: "open_job", why: "المهمة بلا منفّذ معروف" }] })] }));
    expect(html).toContain("اسألو");
    expect(html).toContain("«افتح شغلة»: المهمة بلا منفّذ معروف");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<[^>]*>)*افتح شغلة/);
    expect(render(h(ResultCardList, { cards: [listed()] }))).not.toContain("<button");
  });
});

describe("the results on the wheel (D361)", () => {
  it("the same cards on a carousel: one slide per card, each with its own card inside, and the decision buttons reachable only on the centre card", () => {
    const html = render(h(ResultCardList, { cards: [listed(), listed({ id: "c2" })], wheel: true }));
    expect(html).toContain('aria-roledescription="carousel"');
    expect((html.match(/aria-roledescription="slide"/g) ?? []).length).toBe(2);
    expect(html).toContain("pointer-events-none");
  });
});

