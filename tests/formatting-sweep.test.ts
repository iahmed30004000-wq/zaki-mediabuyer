/** التنسيق (D343): label and value from the same edge, an empty number says why, the empty state reads from the start edge, a line of explanation has a reading width. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { EmptyState } from "@/components/ui/card";
import { FactsTable } from "@/components/ui/facts-table";

const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the facts table", () => {
  it("puts the label and its value side by side from the start edge (no value thrown to the far end)", () => {
    const out = render(h(FactsTable, { facts: [{ label: "الصرف", value: "$36" }] }));
    expect(out).toContain("grid-cols-[minmax(6.5rem,36%)_minmax(0,1fr)]");
    expect(out).not.toContain("justify-between");
    expect(out).not.toContain("text-end");
    expect(out).toContain("text-start");
  });
  it("an empty number is a dash AND the reason, said beside it", () => {
    const out = render(h(FactsTable, { showEmpty: true, facts: [{ label: "تكلفة المؤكد", value: null }, { label: "الصرف", value: undefined, why: "ما وصل من ميتا" }] }));
    expect(text(out)).toContain("— ما انحسب لسا");
    expect(text(out)).toContain("— ما وصل من ميتا");
  });
  it("a fact with no value is still not shown unless the table asks for the gap", () => {
    expect(render(h(FactsTable, { facts: [{ label: "س", value: null }] }))).toBe("");
  });
});

describe("the empty state and the lines", () => {
  it("the empty state starts at the start edge, not in the middle of the page", () => {
    const out = render(h(EmptyState, { title: "ما في نتائج", hint: "غيّر الفلتر" }));
    expect(out).toContain("items-start");
    expect(out).toContain("text-start");
    expect(out).not.toContain("text-center");
    expect(readFileSync("src/lego/tasks/tasks.css", "utf8")).toContain(".lego .tkv-pg .note{text-align:start");
  });
  it("a line of explanation has a reading width, with zero specificity (a class still wins)", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/:where\(main\) :where\(p:not\(\[class\*="flex-1"\], \[class\*="max-w"\], \[class\*="w-"\]\)\) \{\s*max-inline-size: 72ch;/);
    // a paragraph that grows beside a button, or has its own width, is left alone
    expect(css).toContain('[class*="flex-1"]');
  });
});
