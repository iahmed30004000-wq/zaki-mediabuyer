/**
 * LEGO PARITY · P3-5 — the site's shell is the mockup's: the bottom bar (`#nav` + `.nv`, the «＋» in the middle), the header (`#top` + `.tic` + `.ib`), the desktop side bar (the same bar upright) and
 * the panels they open, all from the mockup's classes and tokens. Rendered on the server (no browser): the router, the toast and the bell's request are stand-ins.
 */
import { SPRITE_URL } from "@/lego/sprite-url";
import { readFileSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({ path: "/tasks" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => here.path, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("next/font/google", () => ({ Baloo_Bhaijaan_2: () => ({ variable: "baloo-var" }) }));

import { LegoBottomNav, LegoSidebar, LegoShell, LegoTopBar, ShellDataProvider, CONSULTANT_EVENT, SEARCH_EVENT, TOUR_EVENT, type ShellData } from "@/lego/shell";
import { ShellUiProvider } from "@/lego/shell/ui";
import { barFor, placesFor } from "@/lib/nav";
import { SEARCH_EVENT as SITE_SEARCH } from "@/components/shell/command-palette";
import { CONSULTANT_EVENT as SITE_CONSULTANT } from "@/components/shell/consultant";
import { TOUR_EVENT as SITE_TOUR } from "@/components/shell/page-help";
import { ROLES, ROLE_PLACES, canOpenPath, capabilitiesOf, type RoleKey } from "@/core/roles";

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const idx = (s: string, needle: string) => s.indexOf(needle);

const dataOf = (o: { role?: RoleKey; inbox?: number; settings?: boolean; signedIn?: boolean }): ShellData => {
  const role = o.role ?? "OWNER";
  return { places: ROLE_PLACES[role], role, inbox: o.inbox ?? 0, caps: capabilitiesOf(role), settings: o.settings ?? true, signedIn: o.signedIn ?? true, roleLabel: "المالك" };
};

function shell(opts: { role?: RoleKey; inbox?: number; settings?: boolean; path?: string; signedIn?: boolean } = {}) {
  here.path = opts.path ?? "/tasks";
  return (node: ReactNode) => render(h(QueryClientProvider, { client: new QueryClient() }, h(ShellDataProvider, { value: dataOf(opts), children: h(ShellUiProvider, null, node) })));
}

/** the whole shell as the layout renders it */
function whole(opts: Parameters<typeof shell>[0] = {}, extra: { stop?: ReactNode } = {}) {
  here.path = opts.path ?? "/tasks";
  return render(h(QueryClientProvider, { client: new QueryClient() }, h(LegoShell, { data: dataOf(opts), ...extra, children: h("div", { id: "page" }, "x") })));
}

describe("the bottom bar (mockup navH + #nav)", () => {
  it("is the mockup's `nav#nav` with `.nv` buttons — الرئيسية · النتائج · ＋ · الإعلانات · الأرقام, in that order, the open place on `.nv on`", () => {
    const out = shell({ path: "/tasks/results" })(h(LegoBottomNav));
    expect(out).toContain('<nav id="nav" aria-label="الأماكن">');
    const order = ["الرئيسية", "النتائج", 'aria-label="جديد"', "الإعلانات", "الأرقام"].map((x) => idx(out, x));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(count(out, /class="nv on"/g)).toBe(1);
    expect(out).toMatch(/class="nv on" aria-current="page"[^>]*>.*?النتائج/);
    expect(count(out, /class="nv add"/g)).toBe(1);
    // المهام and القواعد are not in the bar: they are under «المزيد»
    expect(out).not.toContain("المهام");
    expect(out).not.toContain("القواعد");
  });

  it("uses the sprite's icons: armchair · check-circle · megaphone · chart-bar (plus for the «＋»)", () => {
    const out = shell()(h(LegoBottomNav));
    for (const i of ["armchair", "check-circle", "megaphone", "chart-bar", "plus"]) expect(out, i).toContain(`href="${SPRITE_URL}#i-${i}"`);
  });

  it("the number of what waits for the owner sits on the office — in the mockup's waiting colour, never as a red alarm; nothing for 0", () => {
    expect(shell({ inbox: 3 })(h(LegoBottomNav))).toMatch(/class="shl-bdg" role="img" aria-label="3 بانتظارك">3<\/b>/);
    expect(shell({ inbox: 0 })(h(LegoBottomNav))).not.toContain("shl-bdg");
    expect(shell({ inbox: 140 })(h(LegoBottomNav))).toContain(">99+<");
  });

  it("a role sees only its own places, and no «＋» when it may start nothing", () => {
    for (const role of ROLES) {
      const out = shell({ role })(h(LegoBottomNav));
      const places = ROLE_PLACES[role];
      expect(count(out, /class="nv( on)?"/g), role).toBe(barFor(role).places.length);
      expect(out.includes("الأرقام"), role).toBe(places.includes("ads") || places.includes("ops"));
      expect(out.includes("الإعلانات"), role).toBe(places.includes("ads"));
      expect(out.includes("النتائج"), role).toBe(canOpenPath(role, "/tasks/results"));
    }
    const viewer = shell({ role: "VIEWER" })(h(LegoBottomNav));
    expect(viewer.includes('class="nv add"')).toBe(capabilitiesOf("VIEWER").some((c) => ["work.create", "tasks.manage", "ads.view"].includes(c)));
  });
});

describe("the member's way back", () => {
  it("the side bar of a member has «مهامي» → its own board, and neither «النتائج» nor the work list", () => {
    const out = shell({ role: "MEMBER", path: "/tasks/team" })(h(LegoSidebar));
    expect(out).toContain("مهامي");
    expect(out).toContain('href="/tasks/team"');
    expect(out).not.toContain('href="/tasks"');
    expect(out).not.toContain("النتائج");
  });
});

describe("the side bar (from 900 px)", () => {
  it("is the same bar upright: the same places in the same order with the «＋» as the mockup's ink `.btn`, the open one on `.nv on`, the settings at the bottom", () => {
    const out = shell({ path: "/rules", inbox: 2 })(h(LegoSidebar));
    expect(out).toContain('<aside class="shl-side">');
    const order = ["الرئيسية", "النتائج", ">جديد<", "الإعلانات", "الأرقام", "المهام", "القواعد", "الإعدادات"].map((x) => idx(out, x));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.every((i) => i > 0)).toBe(true);
    expect(out).toMatch(/class="nv on" aria-current="page"[^>]*>.*?القواعد/);
    expect(out).toContain('class="btn"');
  });

  it("the settings link is only for roles that may open them; the mark and the name are on top", () => {
    expect(shell({ settings: false })(h(LegoSidebar))).not.toContain("الإعدادات");
    expect(shell()(h(LegoSidebar))).toContain("Zaki Tasks");
    expect(shell()(h(LegoSidebar))).toContain("<small>مدير المهمات</small>");
    expect(shell()(h(LegoSidebar))).not.toContain("الإعلانات والتشغيل");
    expect(shell()(h(LegoSidebar))).toContain("/brand/zaki-task-logo.webp");
  });
});

describe("the header (mockup topH + #top)", () => {
  it("has the place's mark `.tic`, its name as the page's one h1, and the buttons as `.ib`: the bell, «⋯» and (for who may) the full stop", () => {
    const out = shell({ path: "/numbers" })(h(LegoTopBar));
    expect(out).toContain('<header id="top">');
    expect(out).toContain('<span class="tic">');
    expect(out).toContain("<h1>الأرقام</h1>");
    expect(out).toContain('aria-label="المزيد"');
    expect(out).toContain('aria-label="الإشعارات"');
    expect(out).toContain("وين كنا، وكيف صرنا؟");
  });

  it("draws the full stop where the layout puts it (the site's own button, in the `.shl-stop` frame) and only then", () => {
    expect(whole({ path: "/dashboard" }, { stop: h("button", { "data-tour": "kill" }, "stop") })).toContain('<span class="shl-stop"><button data-tour="kill">');
    expect(whole({ path: "/dashboard" })).not.toContain("shl-stop");
  });

  it("on the three screens that carry their own big title the question gives way to the day and the time (drawn in the browser: «—» on the server)", () => {
    const out = shell({ path: "/office" })(h(LegoTopBar));
    expect(out).toContain('class="shl-sub">—</p>');
    expect(out).not.toContain("شو صاير هلق، وشو بدّه مني؟");
  });

});

describe("the whole shell", () => {
  const out = () => whole({ path: "/settings" });

  it("keeps the bars inside ONE `.lego` root (display:contents) and the page OUTSIDE it, so a page of the site's own keeps its own spacing", () => {
    const o = out();
    expect(count(o, /class="lego baloo-var shl-chrome"/g)).toBe(1);
    expect(count(o, /<svg width="0" height="0"/g)).toBe(0); // D206: the sprite is a file now
    expect(count(o, /lego-sprite\.svg/g)).toBeGreaterThanOrEqual(1);
    const chromeEnd = o.indexOf('<div class="shl-col">');
    expect(chromeEnd).toBeGreaterThan(0);
    expect(o.indexOf('id="page"')).toBeGreaterThan(chromeEnd);
    expect(o.slice(chromeEnd)).not.toContain('class="lego');
    expect(o).toContain('<main class="shl-main">');
    expect(o).toContain('dir="rtl"');
  });

  it("has the landmarks: one header, one main, one nav bar and one side bar (CSS shows the right one)", () => {
    const o = out();
    expect(count(o, /<header /g)).toBe(1);
    expect(count(o, /<main /g)).toBe(1);
    expect(count(o, /<nav /g)).toBe(2);
  });
});

describe("the css and the wiring", () => {
  it("asks the site's boxes to open with the very names they listen to", () => {
    expect([SEARCH_EVENT, CONSULTANT_EVENT, TOUR_EVENT]).toEqual([SITE_SEARCH, SITE_CONSULTANT, SITE_TOUR]);
  });

  const css = readFileSync("src/lego/shell/shell.css", "utf8");

  it("is the mockup's tokens: every colour is a `var(--…)`, but the floor behind the page (the mockup's own, written once for light and dark); no scaling animation; no motion at all", () => {
    const hex = css.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? [];
    expect([...new Set(hex)].sort()).toEqual(["#0D0F17", "#F1F2F9"]);
    expect(css).not.toMatch(/@keyframes|animation\s*:|scale\(/);
  });

  it("everything it styles is under `.lego` (the bars) or is one of the page frame's own `.shl-…` classes", () => {
    const sel = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((r) => r.split("{")[0]!.trim())
      .filter((s) => s && !s.startsWith("@") && !/^[0-9.]+%?$/.test(s))
      .flatMap((s) => s.split(","))
      .map((s) => s.trim());
    const bad = sel.filter((s) => !s.startsWith(".lego") && !/^(html\.dark |html\[data-theme="dark"\] )?\.shl(-col|-main|-off)?\b/.test(s));
    expect(bad).toEqual([]);
  });

  it("the layout mounts the shell, keeps the «وضع تجريبي» line inside the demo check, and the old shell files are gone", () => {
    const layout = readFileSync("src/app/(app)/layout.tsx", "utf8");
    expect(layout).toContain('import { LegoShell } from "@/lego/shell"');
    expect(layout).toMatch(/isDemo\(process\.env\) \? \([\s\S]{0,200}وضع تجريبي — الأرقام أمثلة/);
    expect(layout).not.toMatch(/components\/shell\/(sidebar|bottom-nav|page-header)/);
    for (const f of ["sidebar", "bottom-nav", "page-header", "header-menu", "bell", "plus-sheet", "mode-menu-item"]) expect(() => readFileSync(`src/components/shell/${f}.tsx`)).toThrow();
  });
});
