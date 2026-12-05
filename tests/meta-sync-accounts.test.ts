/**
 * D194: one ad account that Meta refuses must not stop the sync of the others (the structure first, then the insights). The failure is named in the result (the account and Meta's short
 * sentence), never silent — before this, the first error stopped everything after it, and the insights (the spend) were never pulled at all.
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
    insightDaily: makeTable(() => ({}), [["level", "objectId", "date"]], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));

import { syncInsights, syncStructure } from "@/jobs/meta-sync";
import { MetaClient } from "@/meta/client";

const json = (data: unknown[]) => new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
/** act_bad answers 400 on every call; act_ok answers normally */
function meta() {
  const fetchStub = (async (url: string) => {
    const path = new URL(url).pathname.replace(/^\/[^/]+\//, "");
    if (path === "me/adaccounts")
      return json([
        { id: "act_bad", name: "حساب مرفوض", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 },
        { id: "act_ok", name: "حساب سليم", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 },
      ]);
    if (path.startsWith("act_bad/")) return new Response(JSON.stringify({ error: { message: "(#200) Permission denied", code: 200 } }), { status: 400, headers: { "content-type": "application/json" } });
    if (path === "act_ok/campaigns") return json([{ id: "c1", name: "JO_TRF01_WEB_CRT_261026_C01", effective_status: "ACTIVE", objective: "OUTCOME_SALES" }]);
    if (path === "act_ok/insights") return json([{ ad_id: "ad1", ad_name: "x", date_start: "2026-12-03", date_stop: "2026-12-03", spend: "12.5", impressions: "100", inline_link_clicks: "3" }]);
    return json([]);
  }) as unknown as typeof fetch;
  return new MetaClient({ token: "t", fetch: fetchStub, sleep: async () => undefined });
}

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

describe("one failing ad account", () => {
  it("the structure of the good account is still written, and the bad one is named with Meta's sentence", async () => {
    const r = await syncStructure(meta());
    expect(r.campaigns).toBe(1);
    expect(h.db.campaign.rows.map((c: any) => c.metaId)).toEqual(["c1"]);
    expect(r.failed).toHaveLength(1);
    expect(r.failed[0]).toMatchObject({ account: "act_bad", step: "structure" });
    expect(r.failed[0]!.error).toContain("Permission denied");
  });

  it("the insights of the good account are still pulled when another account fails", async () => {
    await syncStructure(meta());
    const r = await syncInsights(meta(), "2026-12-03", "2026-12-04");
    expect(r.rows).toBe(1);
    expect(r.failed.map((f) => f.account)).toEqual(["act_bad"]);
    // D202: the account's own total of the day is kept beside the ad rows (as evidence); the ad rows are what the numbers add up
    expect(h.db.insightDaily.rows.filter((r: any) => r.level === "ad")).toHaveLength(1);
  });
});
