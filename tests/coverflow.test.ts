/** D357 · the wheel: a carousel region with a slide per card, dots to jump, no horizontal page movement (clipped frame, vertical swipe left to the page), and it stands still under «reduce motion». */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Coverflow } from "@/components/ui/coverflow";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, title: `بطاقة ${i + 1}`, node: h("span", null, `محتوى ${i + 1}`) }));
const html = (n: number) => render(h(Coverflow, { items: items(n), label: "الفيديوهات", onOpen: () => undefined }));

describe("the wheel", () => {
  it("is a carousel with a slide per card (each says its place), and the cards inside", () => {
    const out = html(3);
    expect(out).toContain('aria-roledescription="carousel"');
    expect(out).toContain('aria-label="الفيديوهات"');
    expect((out.match(/aria-roledescription="slide"/g) ?? []).length).toBe(3);
    expect(out).toContain("بطاقة 2، 2 من 3");
    expect(out).toContain("محتوى 3");
  });
  it("three dots only (the dark one says first · middle · last), never a dot per card; the place is said in words for a screen reader; nothing for no card; arrows only when there is more than one", () => {
    const dots = (out: string) => (out.match(/size-2\.5 rounded-full/g) ?? []).length;
    expect(dots(html(5))).toBe(3);
    expect(dots(html(30))).toBe(3);
    expect(html(1)).not.toContain("size-2.5");
    expect(html(30)).toContain("1 من 30");
    expect(html(5)).toMatch(/rounded-full bg-fg"/);
    expect(html(0)).toBe("");
    expect(html(1)).not.toContain("التالي");
    expect(html(2)).toContain("التالي");
  });
  it("the frame clips the ring and leaves only the vertical swipe to the page; the motion jumps under «reduce motion»", () => {
    const src = readFileSync("src/lib/coverflow-core.tsx", "utf8");
    expect(src).toContain("overflow-hidden");
    expect(src).toContain("touch-pan-y");
    expect(src).toContain("prefers-reduced-motion: reduce");
    // the idea is the owner's pages screen's; this repository takes nothing from that one's files
    expect(src).not.toMatch(/zaki-pages|import .* from "\.\.\//);
  });
  it("the bank and the ads page have the wheel as one of their ways to look", () => {
    expect(readFileSync("src/components/bank/bank-views.tsx", "utf8")).toContain("<Coverflow");
    expect(readFileSync("src/components/ads/groups/groups-view.tsx", "utf8")).toContain("<Coverflow");
  });
});

import { Fold } from "@/components/ui/fold";
describe("the fold (D358)", () => {
  it("a part of a page the person can hide and bring back with one button; it starts open and stays on the page when hidden", () => {
    const out = render(h(Fold, { id: "t", title: "الفلاتر", extra: "(2 شغّالة)", children: h("p", null, "جوّا") }));
    expect(out).toContain("خبّي");
    expect(out).toContain("(2 شغّالة)");
    expect(out).toContain("جوّا");
    expect(out).toContain('aria-expanded="true"');
    expect(readFileSync("src/components/ui/fold.tsx", "utf8")).toContain("hidden={!open}");
  });
  it("the ads page and the bank page fold their numbers and filters", () => {
    expect(readFileSync("src/components/ads/groups/ad-groups-screen.tsx", "utf8")).toMatch(/<Fold id="ads\.cards"[\s\S]*<Fold id="ads\.filters"/);
    expect(readFileSync("src/components/bank/bank-filters.tsx", "utf8")).toContain('<Fold id="bank.filters"');
  });
});

describe("the wheel on the results and the tasks (D361)", () => {
  it("one engine for the site's kit and the mockup's screen: the tasks' wheel never imports the kit", () => {
    const tasks = readFileSync("src/lego/tasks/views/wheel-view.tsx", "utf8");
    expect(tasks).toContain("@/lib/coverflow-core");
    expect(tasks).not.toMatch(/from\s+["']@\/components\//);
    expect(readFileSync("src/components/ui/coverflow.tsx", "utf8")).toContain("@/lib/coverflow-core");
  });
  it("a far card is hidden and out of the keyboard's reach once (the frame's work follows the near cards); a key on a control inside a card is not the wheel's", () => {
    const src = readFileSync("src/lib/coverflow-core.tsx", "utf8");
    expect(src).toContain("dist > FAR");
    expect(src).toContain('setAttribute("inert"');
    expect(src).toContain("if (e.target !== e.currentTarget) return;");
  });
  it("the tasks' switch lists «عجل دوّار» and the screen draws it; the results page has `?v=wheel` on the same cards and filters", () => {
    expect(readFileSync("src/lego/tasks/views/model.ts", "utf8")).toContain('"wheel"');
    expect(readFileSync("src/lego/tasks/tasks-screen.tsx", "utf8")).toContain("<WheelView");
    const page = readFileSync("src/app/(app)/tasks/results/page.tsx", "utf8");
    expect(page).toContain('sp.v === "wheel"');
    expect(page).toContain("wheel={wheel}");
    expect(readFileSync("src/components/tasks/result-card-list.tsx", "utf8")).toContain("ResultCardWheel");
  });
});

