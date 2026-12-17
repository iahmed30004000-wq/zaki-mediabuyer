/**
 * D359 follow-up · BEHAVIOUR (not source text) of the last country a person SAVES and the «مش إلنا» door, with a fake database and a fake settings store. The READ side (which country the page opens on) is `chooseCountry`, pinned in country-scope.test.ts.
 * The fake `mutateSetting` has no transaction and no advisory lock: the two-presses-at-once safety is the real one's and is not exercised here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  campaigns: new Set<string>(),
  audits: [] as { type: string; target: string }[],
  asked: [] as string[],
  caller: { id: "u1", role: "OWNER", demo: false } as { id: string; role: string; demo: boolean } | null,
  offered: [{ key: "SY", label: "سوريا" }, { key: "JO", label: "الأردن" }, { key: "all", label: "عام" }],
}));

vi.mock("@/server/db", () => ({
  db: {
    setting: {
      findUnique: async ({ where }: { where: { key: string } }) => (s.settings.has(where.key) ? { value: s.settings.get(where.key) } : null),
      upsert: async ({ where, create, update }: { where: { key: string }; create: { value: unknown }; update: { value: unknown } }) => void s.settings.set(where.key, s.settings.has(where.key) ? update.value : create.value),
    },
    campaign: { findUnique: async ({ where }: { where: { metaId: string } }) => (s.campaigns.has(where.metaId) ? { metaId: where.metaId, name: "حملة" } : null), findMany: async () => [] },
  },
}));
vi.mock("@/server/settings", () => ({
  getSetting: async (k: string) => s.settings.get(k) ?? [],
  mutateSetting: async (k: string, fn: (cur: unknown) => Promise<{ value: unknown; result: unknown } | null>) => {
    const made = await fn(s.settings.get(k) ?? []);
    if (made) s.settings.set(k, made.value);
    return made ? { version: 1, value: made.value, result: made.result } : null;
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, type: string, t: { id: string }) => void s.audits.push({ type, target: t.id }) }));
vi.mock("@/server/auth", async () => {
  class HttpError extends Error { constructor(public status: number, m: string) { super(m); } }
  return {
    HttpError,
    requireSignedIn: async () => { if (!s.caller) throw new HttpError(401, "لازم تسجّل دخول"); return s.caller; },
    // like the real one: the capability named decides (only «owner_only» is the owner's); the name is recorded so the test pins which gate the route asks
    requireCapability: async (cap: string) => { s.asked.push(cap); if (!s.caller) throw new HttpError(401, "x"); if (cap !== "owner_only" || s.caller.role !== "OWNER") throw new HttpError(403, "دورك ما بيسمح بهالإجراء"); return s.caller; },
    errorResponse: (e: { status?: number; message?: string }) => Response.json({ error: e.message ?? "خطأ" }, { status: e.status ?? 500 }),
  };
});
vi.mock("@/server/country", () => ({ countryChoices: async () => s.offered }));

import { loadLastCountry, saveLastCountry } from "@/server/country-last";
import { PUT as putCountry } from "@/app/api/me/country/route";
import { POST as postHidden } from "@/app/api/campaigns/[id]/hidden/route";
import { loadHiddenCampaigns } from "@/server/not-ours";

const json = (body: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  s.settings.clear();
  s.campaigns = new Set(["1234567890"]);
  s.audits.length = 0;
  s.asked.length = 0;
  s.caller = { id: "u1", role: "OWNER", demo: false };
});

describe("the last country a person chose", () => {
  it("is kept per person, read back, and a stored value that is not a country is ignored", async () => {
    expect(await loadLastCountry("u1")).toBeNull();
    await saveLastCountry("u1", "JO");
    expect(await loadLastCountry("u1")).toBe("JO");
    expect(await loadLastCountry("u2")).toBeNull();
    await saveLastCountry("u1", "all");
    expect(await loadLastCountry("u1")).toBe("all");
    s.settings.set("country.last:u3", "not a country!");
    expect(await loadLastCountry("u3")).toBeNull();
  });
  it("PUT /api/me/country keeps an offered country (any letter case), refuses one the site does not offer, needs a sign-in, and writes nothing in the demo", async () => {
    const put = (c: unknown) => putCountry(new Request("http://x/", { method: "PUT", body: JSON.stringify({ country: c }), headers: { "content-type": "application/json" } }));
    const first = await put("jo");
    expect(first.status).toBe(200);
    expect(((await first.json()) as { country: string }).country).toBe("JO");
    expect(await loadLastCountry("u1")).toBe("JO");
    expect((await put("EG")).status).toBe(400);
    expect((await put(7)).status).toBe(400);
    expect(await loadLastCountry("u1")).toBe("JO");
    s.caller = { id: "demo-owner", role: "OWNER", demo: true };
    expect((await put("SY")).status).toBe(200);
    expect(await loadLastCountry("demo-owner")).toBeNull();
    s.caller = null;
    expect((await put("SY")).status).toBe(401);
  });
});

describe("POST /api/campaigns/[id]/hidden", () => {
  it("the owner hides a known campaign (logged), it is idempotent, and putting it back removes it", async () => {
    const r1 = await postHidden(json({ hidden: true }), ctx("1234567890"));
    expect(r1.status).toBe(200);
    expect(await loadHiddenCampaigns()).toEqual(["1234567890"]);
    const hid = () => s.audits.filter((a) => a.type === "campaign.hidden");
    expect(hid()).toEqual([{ type: "campaign.hidden", target: "1234567890" }]);
    expect(((await r1.json()) as { hidden: string[] }).hidden).toEqual(["1234567890"]);
    expect(s.asked).toContain("owner_only");
    await postHidden(json({ hidden: true }), ctx("1234567890"));
    expect(await loadHiddenCampaigns()).toEqual(["1234567890"]);
    expect(hid().length).toBe(1);
    await postHidden(json({ hidden: false }), ctx("1234567890"));
    expect(await loadHiddenCampaigns()).toEqual([]);
    expect(hid().length).toBe(2);
    // putting back what is not hidden changes nothing and writes no log line
    await postHidden(json({ hidden: false }), ctx("1234567890"));
    expect(hid().length).toBe(2);
  });
  it("refuses a campaign the site does not know (404), an id that is not a Meta id (400), a body it does not understand (400), and anybody but the owner (403)", async () => {
    expect((await postHidden(json({ hidden: true }), ctx("9999999999"))).status).toBe(404);
    expect((await postHidden(json({ hidden: true }), ctx("abc"))).status).toBe(400);
    expect((await postHidden(json({ hidden: "yes" }), ctx("1234567890"))).status).toBe(400);
    expect((await postHidden(json({ hidden: true, extra: 1 }), ctx("1234567890"))).status).toBe(400);
    s.caller = { id: "u2", role: "MEMBER", demo: false };
    expect((await postHidden(json({ hidden: true }), ctx("1234567890"))).status).toBe(403);
    expect(await loadHiddenCampaigns()).toEqual([]);
  });
  it("in the demo it answers and writes nothing", async () => {
    s.caller = { id: "demo-owner", role: "OWNER", demo: true };
    // an unknown id on purpose: the demo answers before it looks anything up
    const r = await postHidden(json({ hidden: true }), ctx("9999999999"));
    expect(r.status).toBe(200);
    expect(await loadHiddenCampaigns()).toEqual([]);
  });
});
