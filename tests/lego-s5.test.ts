/**
 * LEGO S5 — the small notes of the audit (docs/lego/QA.md): text under 4.5:1 (axe `color-contrast`) in light AND dark, and ids that appear twice in a page (axe `duplicate-id`).
 * What can be held without a browser is held here: the colour pairs are computed from the stylesheet's own variables; the ids from the markup the shell and a screen render together.
 * The browser run itself (axe 4.14, 390×844 and 1280×800, both themes, the four places and their sheets) is in docs/lego/parity/S5/NOTES.md.
 */
import { readFileSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("next/font/google", () => ({ Baloo_Bhaijaan_2: () => ({ variable: "baloo-var" }) }));

import { LegoRoot } from "@/lego/root";
import { LegoShell, type ShellData } from "@/lego/shell";
import { Frame } from "@/lego/tasks/frame";
import { figureH } from "@/lego/office/art";
import { ROLE_PLACES, capabilitiesOf } from "@/core/roles";
import type { Actor } from "@/lego/types";

// ── WCAG contrast, from the stylesheet's own numbers ──────────────────────────────────────────
const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** `fg` at `opacity` over `under`, as a hex (what the eye, and axe, gets when a whole card is dimmed). */
const over = (fg: string, under: string, opacity: number) =>
  "#" + rgb(fg).map((c, i) => Math.round(c * opacity + rgb(under)[i]! * (1 - opacity)).toString(16).padStart(2, "0")).join("");

const base = readFileSync("src/lego/lego.css", "utf8");
const aa = readFileSync("src/lego/contrast.css", "utf8");
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1]!, m[2]!.toUpperCase()]));
const baseLight = vars(base.slice(0, base.indexOf("html.dark .lego")));
const baseDark = vars(base.slice(base.indexOf("html.dark .lego"), base.indexOf("html.dark .lego") + 2600));
const aaLight = vars(aa.split("\n").find((l) => l.startsWith(".lego{--get"))!);
const aaDark = vars(aa.split("\n").find((l) => l.startsWith("html.dark .lego,html[data-theme=\"dark\"] .lego{--get"))!);
const PIECES = ["get", "proc", "ai", "ppl", "out", "no"];

describe("white text on a piece colour (the chips, the green and red buttons, the second line of a rule's answer)", () => {
  for (const [theme, tokens] of [["light", { ...baseLight, ...aaLight }], ["dark", { ...baseDark, ...aaDark }]] as const) {
    for (const p of PIECES) {
      it(`${theme}: white on --${p} is at least 5:1, and the first line (.95 white) is over 4.5`, () => {
        expect(ratio("#FFFFFF", tokens[p]!)).toBeGreaterThanOrEqual(5);
        expect(ratio(over("#FFFFFF", tokens[p]!, 0.95), tokens[p]!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it("the new colours keep their hue: they are the mockup's, a few lightness steps down (never another colour)", () => {
    const hue = (hex: string) => {
      const [r, g, b] = rgb(hex).map((c) => c / 255) as [number, number, number];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      const x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return ((x * 60 + 360) % 360);
    };
    for (const [from, to] of [[baseLight, aaLight], [baseDark, aaDark]] as const)
      for (const p of PIECES) expect(Math.abs(hue(from[p]!) - hue(to[p]!)), p).toBeLessThan(8);
  });
  it("the second line under a piece is full white (at .88 it was 3.3–4.0:1 on every colour)", () => {
    expect(aa).toContain(".lego .tl.one,.lego .tp small{opacity:1}");
  });
  it("only the six fills that carry white text are changed (the lips, the scene and the ink stay the mockup's)", () => {
    expect(Object.keys(aaLight).sort()).toEqual([...PIECES].sort());
    expect(Object.keys(aaDark).sort()).toEqual([...PIECES].sort());
  });
});

describe("a dimmed card (a paused task, a stopped station): its quiet text", () => {
  for (const [theme, t, floor] of [["light", baseLight, baseLight.floor!], ["dark", baseDark, baseDark.floor!]] as const) {
    it(`${theme}: the quiet text takes the main ink, so after the .6 dimming it is ≥ 4.5:1 on the card`, () => {
      const card = over(t.paper!, floor, 0.6);
      expect(ratio(over(t.ink!, floor, 0.6), card)).toBeGreaterThanOrEqual(4.5);
      // the muted ink is what failed before
      expect(ratio(over(t["ink2"]!, floor, 0.6), card)).toBeLessThan(4.5);
    });
  }
  it("the override is the variable, scoped to the dimmed state only", () => {
    expect(aa).toMatch(/\.lego \.offc,\.lego \.st2\.s-off\{--ink2:var\(--ink\)\}/);
  });
});

describe("a step that is switched off (a pale tint of its colour with the main ink, not the card at 45% opacity)", () => {
  const FILL = ["get", "proc", "ai", "ppl", "out", "no", "flow", "trig"];
  for (const [theme, t] of [["light", { ...baseLight, ...aaLight }], ["dark", { ...baseDark, ...aaDark }]] as const) {
    it(`${theme}: the main ink on the tint of every piece colour is ≥ 4.5:1`, () => {
      for (const p of FILL) expect(ratio(t.ink!, over(t[p]!, t.paper!, 0.24)), p).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("is written as colour, with the opacity back to 1", () => {
    expect(aa).toMatch(/\.lego \.pc\.off\{opacity:1;background:color-mix\(in srgb,var\(--f\) 24%,var\(--paper\)\);color:var\(--ink\)/);
  });
});

describe("the number on a place of the bar", () => {
  it("light: dark ink on the amber is ≥ 4.5:1 (it was white, 2.7:1); dark keeps the dark ink on its yellow", () => {
    expect(ratio("#2A1F00", baseLight.warn!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(baseDark["cta-t"]!, baseDark.warn!)).toBeGreaterThanOrEqual(4.5);
  });
});

// ── ids ─────────────────────────────────────────────────────────────────────────────────────────
const data: ShellData = { places: ROLE_PLACES.OWNER, role: "OWNER", inbox: 0, caps: capabilitiesOf("OWNER"), settings: true, signedIn: true, roleLabel: "المالك" };
const page = (screen: ReactNode) => render(h(QueryClientProvider, { client: new QueryClient() }, h(LegoShell, { data, children: screen })));
const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!);
const dupes = (html: string) => {
  const seen = new Map<string, number>();
  for (const i of ids(html)) seen.set(i, (seen.get(i) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([i]) => i);
};

describe("one id, one element — the shell and a screen on the same page", () => {
  const screen = h(LegoRoot, { children: h(Frame, { top: h("h1", null, "x"), children: h("div", { className: "pg" }, "x") }) });
  const html = page(screen);
  it("D206: the sprite is not written into the page (no symbol); the browser is asked for its file once", () => {
    expect(html).not.toContain("<symbol");
    expect((html.match(/rel="preload"[^>]*lego-sprite\.svg/g) ?? []).length).toBe(1);
    expect(dupes(html)).toEqual([]);
  });
  it("one #toast, one #top (the header), one #nav", () => {
    for (const id of ["toast", "top", "nav"]) expect(ids(html).filter((i) => i === id), id).toHaveLength(1);
  });
  it("the tasks frame's top bar is a class (the shell's header owns #top)", () => {
    expect(render(h(Frame, { top: h("i"), children: null }))).toContain('<header class="tk-top">');
  });
  it("a root that stands alone (outside the shell) asks for the sprite file and brings its own toast, once", () => {
    const alone = render(h(LegoRoot, { alone: true, children: h("i", null) }));
    expect(alone).not.toContain("<symbol");
    expect((alone.match(/lego-sprite\.svg/g) ?? []).length).toBe(1);
    expect(ids(alone).filter((i) => i === "toast")).toHaveLength(1);
    expect(dupes(alone)).toEqual([]);
  });
  it("a screen's root inside the shell draws no sprite and no toast of its own", () => {
    const bare = render(h(LegoRoot, { children: h("i", null) }));
    expect(bare).not.toContain("<symbol");
    expect(bare).not.toContain('id="toast"');
  });
});

describe("the office's people: the design tool's layer names are not ids", () => {
  const person = (n: string, o: Partial<Actor> = {}): Actor => ({ k: "person", n, c: "#2F6BFF", fem: n.length % 2 === 0, ...o }) as Actor;
  const crowd = ["أحمد", "سارة", "ليلى", "خالد", "منى", "رامي", "هدى", "سامر", "نور", "باسل", "دانا", "عمر"].map((n, i) => figureH(`desk-${i}`, person(n, i === 0 ? { boss: 1 } : {}), "", i % 3 === 0 ? "stand" : "sit"));
  it("twelve people on one page share no id", () => {
    expect(dupes(crowd.map((x) => `<svg>${x}</svg>`).join(""))).toEqual([]);
  });
  it("what something points at (the hijab's mask) still points at its own element", () => {
    for (const x of crowd) for (const m of x.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) expect(ids(x), m[1]).toContain(m[1]);
  });
});

describe("the dashboard's product code", () => {
  it("is the muted text colour itself, not a 70% copy of it (that was 3.1:1)", () => {
    expect(readFileSync("src/components/ui/product-name.tsx", "utf8")).not.toContain("opacity-70");
  });
});
