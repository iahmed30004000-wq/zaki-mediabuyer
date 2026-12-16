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
  it("up to 24 cards get dots to jump to; more get «n من m»; nothing for no card; arrows only when there is more than one", () => {
    expect(html(5)).toContain("اذهب إلى بطاقة 4");
    expect(html(30)).toContain("1 من 30");
    expect(html(0)).toBe("");
    expect(html(1)).not.toContain("التالي");
    expect(html(2)).toContain("التالي");
  });
  it("the frame clips the ring and leaves only the vertical swipe to the page; the motion jumps under «reduce motion»", () => {
    const src = readFileSync("src/components/ui/coverflow.tsx", "utf8");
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
