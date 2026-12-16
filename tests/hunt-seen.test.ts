/** D305/D322 · the «شفناه» log of the two hunts: a link is kept only as a hash of its normal form, one log per hunt, and the tool says «new» once. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HUNTS, hashOfLink, isHunt, normalizeLink } from "@/core/hunt-seen";

describe("the normal form of a link", () => {
  it("the same page under different clothes is one link", () => {
    const a = normalizeLink("https://www.Example.com/p/blue-cream/?utm_source=fb&fbclid=1&color=red&size=m#reviews");
    expect(a).toBe("example.com/p/blue-cream?color=red&size=m");
    for (const same of ["http://example.com/p/blue-cream?size=m&color=red", "https://example.com:443//p//blue-cream/?gclid=zz&size=m&color=red", " https://WWW.example.com/p/blue-cream?size=m&color=red&utm_campaign=x "]) expect(normalizeLink(same), same).toBe(a === null ? null : normalizeLink("https://example.com/p/blue-cream?color=red&size=m"));
  });
  it("different pages are different links; the path's case is kept; the root keeps its slash", () => {
    expect(normalizeLink("https://example.com/P/Item")).not.toBe(normalizeLink("https://example.com/p/item"));
    expect(normalizeLink("https://example.com/")).toBe("example.com/");
    expect(normalizeLink("https://example.com:8443/a")).toBe("example.com:8443/a");
    expect(normalizeLink("https://example.com/a?id=1")).not.toBe(normalizeLink("https://example.com/a?id=2"));
  });
  it("what is not a keepable link is null: no address, another scheme, a login, a key, an e-mail, too long (a long number in the path is a product id, not a phone)", () => {
    for (const bad of ["", "   ", "not a link", "ftp://example.com/a", "javascript:alert(1)", "https://user:pw@example.com/a", "https://example.com/?k=" + ["sk", "ant", "api03", "abcdefghijklmnopqrstuvwxyz"].join("-"), "https://localhost/a", `https://example.com/${"a".repeat(2100)}`, "https://example.com/?mail=a%40b.com&x=a@b.com"]) expect(normalizeLink(bad), bad.slice(0, 40)).toBeNull();
  });
  it("the hash is a sha-256 hex of the normal form, and never contains the link", () => {
    const h = hashOfLink("https://example.com/p/1?utm_source=x")!;
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(hashOfLink("http://www.example.com/p/1/")!);
    expect(h).not.toContain("example");
    expect(hashOfLink("nope")).toBeNull();
  });
  it("the two hunts are the owner's list", () => {
    expect([...HUNTS]).toEqual(["digital", "manufacturing"]);
    expect(isHunt("digital")).toBe(true);
    expect(isHunt("both")).toBe(false);
  });
});

const h = vi.hoisted(() => ({ rows: [] as { hunt: string; hash: string; source: string | null }[], counted: 0 }));
vi.mock("@/server/db", () => ({
  db: {
    huntSeen: {
      findMany: async (a: { where: { hunt: string; hash: { in: string[] } } }) => h.rows.filter((r) => r.hunt === a.where.hunt && a.where.hash.in.includes(r.hash)).map((r) => ({ hash: r.hash })),
      count: async (a: { where: { hunt: string } }) => (h.counted || h.rows.filter((r) => r.hunt === a.where.hunt).length),
      createMany: async (a: { data: { hunt: string; hash: string; source: string | null }[] }) => {
        let n = 0;
        for (const d of a.data) if (!h.rows.some((r) => r.hunt === d.hunt && r.hash === d.hash)) (h.rows.push(d), n++);
        return { count: n };
      },
    },
  },
}));
import { HuntSeenRefused, huntSeen } from "@/server/hunt-seen";

beforeEach(() => Object.assign(h, { rows: [], counted: 0 }));

describe("the log", () => {
  it("a link is new once: the first ask says new and marks it, the second says seen", async () => {
    expect((await huntSeen("digital", ["https://a.example.com/x"], { mark: true })).results).toEqual([false]);
    expect(h.rows).toHaveLength(1);
    expect((await huntSeen("digital", ["https://www.a.example.com/x/?utm_source=q"], { mark: true })).results).toEqual([true]);
    expect(h.rows).toHaveLength(1);
  });
  it("each hunt has its own log: what the digital hunt saw is new to the manufacturing one", async () => {
    await huntSeen("digital", ["https://a.example.com/x"], { mark: true });
    expect((await huntSeen("manufacturing", ["https://a.example.com/x"], { mark: true })).results).toEqual([false]);
    expect(h.rows.map((r) => r.hunt).sort()).toEqual(["digital", "manufacturing"]);
  });
  it("«mark: false» only asks: nothing is written, so the answer is the same twice", async () => {
    const a = await huntSeen("digital", ["https://a.example.com/x"], { mark: false });
    const b = await huntSeen("digital", ["https://a.example.com/x"], { mark: false });
    expect([a.results, b.results, a.added, h.rows.length]).toEqual([[false], [false], 0, 0]);
  });
  it("a link given twice in one call: the first is new, the second is seen; a link that cannot be kept is null and is not stored", async () => {
    const r = await huntSeen("digital", ["https://a.example.com/x", "https://a.example.com/x?utm_x=1", "not a link", "https://u:p@a.example.com/y"], { mark: true, source: "amazon" });
    expect(r).toEqual({ results: [false, true, null, null], added: 1 });
    expect(h.rows).toEqual([{ hunt: "digital", hash: hashOf("https://a.example.com/x"), source: "amazon" }]);
  });
  it("only the hash and the platform's plain name are kept (never the link)", async () => {
    await huntSeen("manufacturing", ["https://shop.example.com/secret-product-name"], { mark: true, source: "alibaba" });
    expect(JSON.stringify(h.rows)).not.toMatch(/shop|secret-product|https/);
  });
  it("refuses: no links, too many, a source that is not a platform's plain name, a log that is full", async () => {
    await expect(huntSeen("digital", [], { mark: true })).rejects.toBeInstanceOf(HuntSeenRefused);
    await expect(huntSeen("digital", Array.from({ length: 51 }, (_, i) => `https://a.example.com/${i}`), { mark: true })).rejects.toBeInstanceOf(HuntSeenRefused);
    await expect(huntSeen("digital", ["https://a.example.com/x"], { mark: true, source: "علي" })).rejects.toBeInstanceOf(HuntSeenRefused);
    await expect(huntSeen("digital", ["https://a.example.com/x"], { mark: true, source: "a b" })).rejects.toBeInstanceOf(HuntSeenRefused);
    h.counted = 200_000;
    await expect(huntSeen("digital", ["https://a.example.com/x"], { mark: true })).rejects.toBeInstanceOf(HuntSeenRefused);
    expect((await huntSeen("digital", ["https://a.example.com/x"], { mark: false })).results).toEqual([false]);
  });
});

const hashOf = (l: string) => hashOfLink(l)!;

describe("the tool", () => {
  it("is on the push door, takes a hunt and up to 50 links, and says new and seen in words", async () => {
    const { TOOL_SCOPE } = await import("@/core/token-scopes");
    expect(TOOL_SCOPE.hunt_seen).toBe("mcp:push");
    const { TOOLS } = await import("@/server/mcp/tools");
    const tool = TOOLS.find((t) => t.name === "hunt_seen")!;
    expect(tool.readOnly).toBe(false);
    expect(tool.input.safeParse({ hunt: "both", links: ["https://a.example.com/x"] }).success).toBe(false);
    expect(tool.input.safeParse({ hunt: "digital", links: [] }).success).toBe(false);
    expect(tool.input.safeParse({ hunt: "digital", links: ["https://a.example.com/x"], surprise: 1 }).success).toBe(false);
    const r = await tool.run({ hunt: "digital", links: ["https://a.example.com/x", "https://a.example.com/x", "nope"] }, { actor: { type: "agent", id: "claude" } } as never);
    expect(JSON.stringify(r)).toMatch(/جديد/);
    expect(JSON.stringify(r)).toMatch(/شفناه قبل/);
  });
});
