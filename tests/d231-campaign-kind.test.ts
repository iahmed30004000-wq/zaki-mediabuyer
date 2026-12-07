/**
 * D231 · «مبيعات أو لا»: the owner's mark first, else Meta's objective (anything but OUTCOME_SALES is not sales), an unread objective stays sales; the name is never read.
 */
import { describe, expect, it } from "vitest";
import { isSalesCampaign, kindOf, normalizeKinds } from "@/core/campaign-kind";

describe("is it a sales campaign", () => {
  it("Meta's objective decides when the owner has not", () => {
    expect(kindOf({ metaId: "1", objective: "OUTCOME_SALES" }, {})).toEqual({ sales: true, by: "objective" });
    for (const o of ["OUTCOME_LEADS", "OUTCOME_ENGAGEMENT", "OUTCOME_AWARENESS", "OUTCOME_TRAFFIC", "LINK_CLICKS"]) expect(isSalesCampaign({ metaId: "1", objective: o }, {}), o).toBe(false);
    expect(isSalesCampaign({ metaId: "1", objective: " outcome_sales " }, {})).toBe(true);
  });
  it("an objective nobody read says nothing: it stays sales", () => {
    expect(kindOf({ metaId: "1", objective: null }, {})).toEqual({ sales: true, by: "unknown" });
    expect(kindOf({ metaId: "1", objective: "" }, {}).sales).toBe(true);
  });
  it("the owner's mark wins either way", () => {
    expect(kindOf({ metaId: "1", objective: "OUTCOME_LEADS" }, { "1": "sales" })).toEqual({ sales: true, by: "owner" });
    expect(kindOf({ metaId: "1", objective: "OUTCOME_SALES" }, { "1": "other" })).toEqual({ sales: false, by: "owner" });
  });
  it("the name is not read", () => {
    expect(isSalesCampaign({ metaId: "1", objective: "OUTCOME_SALES", name: "SehaPlus_Hiring_SY" } as never, {})).toBe(true);
  });
  it("the saved marks are checked", () => {
    expect(normalizeKinds({ a: "sales", b: "other", c: "x", " ": "sales", d: 3 })).toEqual({ a: "sales", b: "other" });
    expect(normalizeKinds(null)).toEqual({});
    expect(normalizeKinds([1])).toEqual({});
  });
});
