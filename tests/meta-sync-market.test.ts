/**
 * T11 · D189: the Meta campaign sync (the real `syncStructure`, through the real MetaClient with a stand-in fetch) never takes away the market the owner confirmed (`marketConfirmed`),
 * and still writes the market from the name for a campaign the owner did not confirm. A name that says a market wins over a confirmed one (the name is Meta's own word).
 * No customer data: only account, campaign and ad set names.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, any> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const clock = () => new Date();
  h.db = Object.assign(base, {
    adSet: makeTable(() => ({}), [["metaId"]], clock),
    ad: makeTable(() => ({}), [["metaId"]], clock),
    productAlias: makeTable(() => ({}), [], clock),
    reviewIssue: makeTable(() => ({ status: "open" }), [], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));

import { syncStructure } from "@/jobs/meta-sync";
import { MetaClient } from "@/meta/client";

type Meta = { id: string; name: string };
/** A stand-in for graph.facebook.com: answers each list endpoint with what the test put there, one page, no paging link. */
function metaWith(campaigns: Meta[]) {
  const fetchStub = (async (url: string) => {
    const path = new URL(url).pathname.replace(/^\/[^/]+\//, "");
    const list = (data: unknown[]) => new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
    if (path === "me/adaccounts") return list([{ id: "act_1", name: "حساب تجريبي", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }]);
    if (path === "act_1/campaigns") return list(campaigns.map((c) => ({ ...c, effective_status: "PAUSED", objective: "OUTCOME_SALES" })));
    return list([]); // adsets, ads
  }) as unknown as typeof fetch;
  return new MetaClient({ token: "t", fetch: fetchStub, sleep: async () => undefined });
}

const market = (metaId: string) => h.db.campaign.rows.find((r: any) => r.metaId === metaId)?.parsedMarket;
const confirmedOf = (metaId: string) => h.db.campaign.rows.find((r: any) => r.metaId === metaId)?.marketConfirmed;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  const account = await h.db.adAccount.create({ data: { metaId: "act_1", name: "حساب تجريبي", currency: "USD", timezone: "Asia/Amman", status: "1" } });
  const old = { accountId: account.id, status: "PAUSED", parsedMarket: null };
  await h.db.campaign.create({ data: { metaId: "c_confirmed", name: "حملة بلا بلد", ...old, marketConfirmed: "JO" } });
  await h.db.campaign.create({ data: { metaId: "c_open", name: "حملة ثانية بلا بلد", ...old } });
  await h.db.campaign.create({ data: { metaId: "c_named", name: "حملة قديمة", ...old } });
  await h.db.campaign.create({ data: { metaId: "c_renamed", name: "حملة ثالثة", ...old, marketConfirmed: "JO" } });
});

describe("meta sync and the confirmed market", () => {
  const names: Meta[] = [
    { id: "c_confirmed", name: "حملة بلا بلد" },
    { id: "c_open", name: "حملة ثانية بلا بلد" },
    { id: "c_named", name: "SY_TRF01_WEB_CRT_261026_C01" },
    { id: "c_renamed", name: "EG_TRF01_WEB_CRT_261026_C02" },
    { id: "c_new", name: "JO_TRF01_WEB_CRT_261026_C03" },
  ];

  it("a campaign the owner confirmed keeps that market when its name says none", async () => {
    await syncStructure(metaWith(names));
    expect(market("c_confirmed")).toBe("JO");
    expect(confirmedOf("c_confirmed")).toBe("JO");
  });

  it("a campaign that was not confirmed gets its market from the name, and none when the name says none", async () => {
    await syncStructure(metaWith(names));
    expect(market("c_named")).toBe("SY");
    expect(market("c_open")).toBeNull();
    expect(market("c_new")).toBe("JO");
  });

  it("the confirmed market stays through every later sync (the second pull changes nothing)", async () => {
    await syncStructure(metaWith(names));
    await syncStructure(metaWith(names));
    await syncStructure(metaWith(names));
    expect(market("c_confirmed")).toBe("JO");
    expect(h.db.campaign.rows.filter((r: any) => r.metaId === "c_confirmed")).toHaveLength(1);
  });

  it("the sync never writes marketConfirmed itself, and a name that says a market wins over a confirmed one", async () => {
    await syncStructure(metaWith(names));
    expect(confirmedOf("c_open")).toBeNull();
    expect(confirmedOf("c_named")).toBeNull();
    expect(market("c_renamed")).toBe("EG");
    expect(confirmedOf("c_renamed")).toBe("JO");
  });
});
