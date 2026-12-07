/**
 * D232 · «أي منتج هاي الحملة؟»: a campaign the family match could not settle becomes ONE card with the candidates as buttons; one tap links it (owner-marked), only to a product that was a button, with an audit row.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.audits.push(a) }));
vi.mock("@/server/auth", () => ({
  HttpError: class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));
vi.mock("@/jobs/truth", () => ({ TRUTH_REBUILD_DAYS: 3, computeTruthDays: async () => undefined }));

import { campaignOfRef, chosenCode, MAX_CANDIDATES, pickRef, pickRequest } from "@/core/product-pick";
import { decideApproval } from "@/server/approvals";
import { applyProductPick, askProductPicks } from "@/server/product-pick";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const owner = { id: "u-owner", role: "OWNER" as const };
const unresolved = (over: Record<string, unknown> = {}) => ({ id: "c1", name: "Heareer Laser JO", family: "حرير", market: "JO", why: "في أكثر من منتج حرير بالأردن", candidates: ["HAR-1", "HAR-2"], ...over }) as never;

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  rows("user").push({ id: "u-owner", email: "o@x.test", role: "OWNER", active: true });
  rows("campaign").push({ metaId: "c1", name: "Heareer Laser JO", status: "ACTIVE", productCode: null }, { metaId: "c2", name: "old", status: "ARCHIVED", productCode: null }, { metaId: "c3", name: "linked", status: "ACTIVE", productCode: "X" });
  rows("productEconomics").push({ productCode: "HAR-1", name: "حرير ليزر" }, { productCode: "HAR-2", name: "حرير جهاز" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the card (pure)", () => {
  it("candidates become buttons, then «ولا واحد منهم»", () => {
    const r = pickRequest({ campaignMetaId: "c1", campaignName: "n", family: "حرير", market: "JO", why: "w", candidates: [{ code: "A", name: "أ" }, { code: "B", name: "ب" }] })!;
    expect(r.ref).toBe(pickRef("c1"));
    expect(r.kind).toBe("product_pick");
    expect(r.options.map((o) => o.key)).toEqual(["A", "B", "reject"]);
    expect(r.options.every((o) => o.key.length <= 30 && o.label.length <= 60)).toBe(true);
  });
  it("at most four products; duplicates, over-long codes and a code called «reject» are not buttons; no candidate = no card", () => {
    const many = ["A", "B", "C", "D", "E", "A", "reject", "x".repeat(31)].map((code) => ({ code, name: code }));
    expect(pickRequest({ campaignMetaId: "c", campaignName: "n", family: "f", market: null, why: "w", candidates: many })!.options.map((o) => o.key)).toEqual(["A", "B", "C", "D", "reject"]);
    expect(MAX_CANDIDATES).toBe(4);
    expect(pickRequest({ campaignMetaId: "c", campaignName: "n", family: "f", market: null, why: "w", candidates: [] })).toBeNull();
  });
  it("the answer links only a code that was a button", () => {
    const o = [{ key: "A" }, { key: "reject" }];
    expect(chosenCode(o, "A")).toBe("A");
    expect(chosenCode(o, "Z")).toBeNull();
    expect(chosenCode(o, "reject")).toBeNull();
    expect(chosenCode(o, "approve")).toBeNull();
    expect(chosenCode(o, null)).toBeNull();
    expect(campaignOfRef("product-pick:c1")).toBe("c1");
    expect(campaignOfRef("other:c1")).toBeNull();
  });
});

describe("asking", () => {
  it("one card per live product-less campaign, once", async () => {
    expect(await askProductPicks([unresolved(), unresolved({ id: "c2" }), unresolved({ id: "c3" }), unresolved({ id: undefined }), unresolved({ id: "c1", candidates: [] })])).toBe(1);
    expect(rows("approval")).toHaveLength(1);
    expect(rows("approval")[0]).toMatchObject({ ref: "product-pick:c1", kind: "product_pick", urgency: "yellow" });
    expect((rows("approval")[0]!.options as { key: string; label: string }[]).map((o) => o.key)).toEqual(["HAR-1", "HAR-2", "reject"]);
    expect(await askProductPicks([unresolved()])).toBe(0);
    expect(rows("approval")).toHaveLength(1);
  });
});

describe("answering", () => {
  const pick = async () => {
    await askProductPicks([unresolved()]);
    return rows("approval")[0]!.id as string;
  };
  it("a tap on a product links the campaign to it, marked as the owner's, with an audit row", async () => {
    const id = await pick();
    await decideApproval(id, { action: "approve", option: "HAR-2" }, owner);
    expect(rows("campaign").find((c) => c.metaId === "c1")).toMatchObject({ productCode: "HAR-2", productVia: "owner" });
    expect(h.audits.some((a) => a[1] === "campaign.product")).toBe(true);
  });
  it("«ولا واحد منهم» links nothing", async () => {
    const id = await pick();
    await decideApproval(id, { action: "reject" }, owner);
    expect(rows("campaign").find((c) => c.metaId === "c1")!.productCode).toBeNull();
  });
  it("a product that was not a button links nothing", async () => {
    const id = await pick();
    await decideApproval(id, { action: "approve", option: "HAR-9" }, owner);
    expect(rows("campaign").find((c) => c.metaId === "c1")!.productCode).toBeNull();
  });
  it("a campaign that got a product meanwhile is not overwritten", async () => {
    const id = await pick();
    rows("campaign").find((c) => c.metaId === "c1")!.productCode = "OTHER";
    await decideApproval(id, { action: "approve", option: "HAR-1" }, owner);
    expect(rows("campaign").find((c) => c.metaId === "c1")!.productCode).toBe("OTHER");
  });
  it("another kind of approval is never touched", async () => {
    expect(await applyProductPick({ kind: "other", status: "approved", ref: "product-pick:c1", chosenOption: "HAR-1", options: [{ key: "HAR-1" }] } as never, "u")).toBe(false);
    expect(rows("campaign").find((c) => c.metaId === "c1")!.productCode).toBeNull();
  });
});
