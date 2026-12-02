/**
 * T4 · D140 — the ads screen says WHY the spend is missing («ناقص مفتاح ميتا») and WHERE it came from when it is Claude's push (badge + «ليش؟»), and says nothing when it is Meta's own.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { spendSourceNote } from "@/core/spend-source";
import { SOURCE_AR, SOURCE_HINT } from "@/lib/glossary";

const h = vi.hoisted(() => ({ token: null as string | null, groups: [] as { source: string; _count: { _all: number } }[], asked: null as unknown }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => h.token }));
vi.mock("@/server/db", () => ({ db: { insightDaily: { groupBy: async (a: unknown) => ((h.asked = a), h.groups) } } }));

describe("what the ads screen says about the spend", () => {
  it("no key and no rows: «ناقص مفتاح ميتا», with the button to the connections page", () => {
    const n = spendSourceNote({ metaLinked: false, fromMeta: 0, pushed: 0 });
    expect(n).toMatchObject({ state: "no_key", quiet: false, text: "ناقص مفتاح ميتا", badge: null, action: { href: "/settings/connections" } });
    expect(n.why).toContain("جولة الليل");
  });
  it("a key but no rows is a different sentence (it is not «ناقص مفتاح»)", () => {
    const n = spendSourceNote({ metaLinked: true, fromMeta: 0, pushed: 0 });
    expect(n.state).toBe("no_rows");
    expect(n.text).not.toContain("ناقص مفتاح");
  });
  it("only Claude's pushes: the badge says so, whether or not a key is saved", () => {
    const n = spendSourceNote({ metaLinked: false, fromMeta: 0, pushed: 12 });
    expect(n).toMatchObject({ state: "pushed", badge: "pushed", quiet: false });
    expect(SOURCE_AR.pushed).toBe("من Claude");
    expect(SOURCE_HINT.pushed).toContain("جولة الليل");
    expect(n.action).not.toBeNull();
    expect(spendSourceNote({ metaLinked: true, fromMeta: 0, pushed: 12 }).action).toBeNull();
  });
  it("mixed days are told; Meta's own spend alone says nothing", () => {
    expect(spendSourceNote({ metaLinked: true, fromMeta: 5, pushed: 2 }).state).toBe("mixed");
    expect(spendSourceNote({ metaLinked: true, fromMeta: 5, pushed: 0 })).toMatchObject({ state: "meta", quiet: true });
    expect(spendSourceNote({ metaLinked: false, fromMeta: 0, pushed: 0, imported: 3 }).state).toBe("meta");
  });
});

describe("the loader reads the window and the key", () => {
  const range = { key: "7d", from: "2026-11-26", to: "2026-12-02", days: 7 } as never;
  it("counts rows by who wrote them; no key + pushed rows → «from Claude»", async () => {
    const { loadSpendSource } = await import("@/lib/spend-source");
    h.token = null;
    h.groups = [{ source: "mcp", _count: { _all: 9 } }];
    expect(await loadSpendSource(range)).toMatchObject({ state: "pushed" });
    expect(JSON.stringify(h.asked)).toContain("campaign");
    h.groups = [];
    expect(await loadSpendSource(range)).toMatchObject({ state: "no_key" });
    h.token = "x";
    h.groups = [{ source: "api", _count: { _all: 4 } }];
    expect(await loadSpendSource(range)).toBeNull();
  });
});

describe("the line", () => {
  it("shows the reason, the badge, «ليش؟» and the fix", async () => {
    vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) }));
    const { SpendSourceLine } = await import("@/components/ads/spend-source-note");
    const a = renderToStaticMarkup(createElement(SpendSourceLine, { note: spendSourceNote({ metaLinked: false, fromMeta: 0, pushed: 0 }) }));
    expect(a).toContain("ناقص مفتاح ميتا");
    expect(a).toContain("ليش؟");
    expect(a).toContain('href="/settings/connections"');
    const b = renderToStaticMarkup(createElement(SpendSourceLine, { note: spendSourceNote({ metaLinked: false, fromMeta: 0, pushed: 3 }) }));
    expect(b).toContain("من Claude");
  });
});

describe("the Meta key on the settings screen (already there — held so it stays)", () => {
  it("is a sealed secret field with a read-only test, saved from the site", async () => {
    const { ROWS } = await import("@/core/connections");
    const meta = ROWS.find((r) => r.key === "meta")!;
    expect(meta).toMatchObject({ testable: true, kind: "external" });
    expect(meta.fields[0]).toMatchObject({ name: "META_SYSTEM_USER_TOKEN", kind: "secret" });
    // the only secret on the card is the key itself (T6 · D150 added the version, dataset and test code beside it, none secret)
    expect(meta.fields.filter((f) => f.kind === "secret")).toHaveLength(1);
  });
});
