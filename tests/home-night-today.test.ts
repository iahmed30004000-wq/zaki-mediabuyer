/** الرئيسية (D342): «شو صار امبارح بالليل» و«شو صار اليوم» are always there, the owner can build them, and the bank on the home is the new bank. */
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const s = vi.hoisted(() => ({ owner: true, demo: false, built: [] as { slot: string; overwrite: boolean }[], fail: false, empty: false, view: { rows: [] as unknown[], noCountry: 0, cut: false } }));
vi.mock("@/server/auth", async () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    errorResponse: (e: unknown) => (e instanceof HttpError ? Response.json({ error: e.message }, { status: e.status }) : Response.json({ error: "x" }, { status: 500 })),
    requireCapability: async () => {
      if (!s.owner) throw new HttpError(403, "no");
      return { id: "o", role: "OWNER", demo: s.demo };
    },
  };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/jobs/site-cards", () => ({
  buildMorningCard: async (_n: Date, overwrite: boolean) => (s.fail ? Promise.reject(new Error("boom")) : s.empty ? { stored: false, day: "2026-12-16", why: "ما في أرقام هلق، والبطاقة القديمة بقيت" } : (s.built.push({ slot: "morning", overwrite }), { stored: true, day: "2026-12-16", products: 1 })),
  buildEveningCard: async (_n: Date, overwrite: boolean) => (s.built.push({ slot: "evening", overwrite }), { stored: true, day: "2026-12-16", products: 1 }),
}));
vi.mock("@/server/bank-states", () => ({ loadBankCounts: async () => s.view }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/office" }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { POST } from "@/app/api/home/cards/route";
import { BankSection } from "@/components/home/office-home";

const post = (body: unknown) => POST(new Request("http://x.test/api/home/cards", { method: "POST", body: JSON.stringify(body) }));
let tick = 0;
beforeEach(() => {
  // each test starts well after the last press (the route waits thirty seconds between two builds of one card)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-16T10:00:00Z") + ++tick * 120_000);
  Object.assign(s, { owner: true, demo: false, built: [], fail: false, empty: false, view: { rows: [], noCountry: 0, cut: false } });
});

describe("«ابنيها هلق»", () => {
  it("builds the card asked for, replacing that day's (the owner pressed), and says which day", async () => {
    const r = await post({ slot: "evening" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, day: "2026-12-16" });
    expect(s.built).toEqual([{ slot: "evening", overwrite: true }]);
    await post({ slot: "morning" });
    expect(s.built[1]).toEqual({ slot: "morning", overwrite: true });
  });
  it("is the owner's alone, never in the demo, and takes only the two slots", async () => {
    s.owner = false;
    expect((await post({ slot: "morning" })).status).toBe(403);
    s.owner = true;
    s.demo = true;
    expect((await post({ slot: "morning" })).status).toBe(409);
    s.demo = false;
    expect((await post({ slot: "other" })).status).toBe(400);
    expect((await post({ slot: "morning", extra: 1 })).status).toBe(400);
    expect(s.built).toEqual([]);
  });
  it("a second press of the same card within thirty seconds waits (no loop on the database)", async () => {
    expect((await post({ slot: "evening" })).status).toBe(200);
    expect((await post({ slot: "evening" })).status).toBe(429);
    expect((await post({ slot: "morning" })).status).toBe(200);
  });
  it("a build that finds no numbers at all does not replace the card on screen: 409 with the reason", async () => {
    s.empty = true;
    const r = await post({ slot: "morning" });
    expect(r.status).toBe(409);
    expect(JSON.stringify(await r.json())).toContain("البطاقة القديمة بقيت");
  });
  it("a failure is a plain sentence, never the error's text", async () => {
    s.fail = true;
    const r = await post({ slot: "morning" });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("boom");
  });
  it("the job keeps its own rule: the scheduled build never overwrites the day it already kept", () => {
    const src = readFileSync("src/jobs/site-cards.ts", "utf8");
    expect(src).toContain("overwrite = false");
    expect(src).toContain("if (!overwrite && ");
  });
});

describe("the bank on the home", () => {
  it("is the new bank's bars with a way into the bank page; the first six pairs, the rest counted", async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ product: `P${i}`, country: "SY", slots: 100, filled: 10, missing: 90, ratio: 0.1, counts: { new: 10, in_ad: 0, success: 0, wronged: 0, failed: 0 }, wave: null, next: { names: [], more: 0, note: "" } }));
    s.view = { rows, noCountry: 0, cut: false };
    const out = render(await BankSection());
    expect(out).toContain('href="/ads/videos"');
    expect(out).toContain("افتح البنك (+2)");
    expect((out.match(/aria-label="تعبئة /g) ?? []).length).toBe(6);
    expect(out).not.toContain("بالشيت");
  });
  it("an empty bank says so in the words of the bank, not «ما في فيديوهات بالشيت»", async () => {
    const out = render(await BankSection());
    expect(out).toContain("ما في فيديوهات بالبنك لسا");
    expect(out).not.toContain("بالشيت");
  });
});
