/** D358 · the fold: a folded part says so (the button, the state, the hidden attribute) and the wheel's dark dot follows the rule first · middle · last. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/use-saved", () => ({ useSaved: (key: string) => [key === "fold.closed-one" ? "closed" : null, () => undefined] }));

import { Fold } from "@/components/ui/fold";

describe("the fold, folded", () => {
  it("a folded part shows «أظهر», says it is not expanded, and keeps its content on the page, hidden", () => {
    const out = render(h(Fold, { id: "closed-one", title: "الفلاتر", tour: "x", children: h("p", null, "جوّا") }));
    expect(out).toContain("أظهر");
    expect(out).toContain('aria-expanded="false"');
    expect(out).toMatch(/<div hidden=""[^>]*><p>جوّا<\/p>/);
    expect(out).toContain('data-tour="x"');
  });
  it("an open part shows «خبّي» and its content is not hidden", () => {
    const out = render(h(Fold, { id: "open-one", title: "الفلاتر", children: h("p", null, "جوّا") }));
    expect(out).toContain("خبّي");
    expect(out).toContain('aria-expanded="true"');
    expect(out).not.toContain("<div hidden");
  });
});
