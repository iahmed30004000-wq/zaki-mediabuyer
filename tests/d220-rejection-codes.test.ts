import { describe, expect, it } from "vitest";
import { OmsOrder, reasonFields } from "@/adapters/oms";
import { DEFAULT_REJECTION_RULES, REASON_CODE_RE, cleanReasonCode, reasonWords, refusalOf, rulesFrom, sourceOf } from "@/core/rejection";

describe("D220 · the OMS's reason codes are an open list, with digits", () => {
  it("the codes the OMS really holds are kept, the pattern is the OMS's own", () => {
    for (const c of ["FOUND_CHEAPER_ELSEWHERE", "NO_ANSWER_3_ATTEMPTS", "NO_ANSWER_5_ATTEMPTS", "MODERATOR_DATA_ERROR", "A_NEW_ONE_2"]) {
      expect(cleanReasonCode(c), c).toBe(c);
      expect(REASON_CODE_RE.test(c), c).toBe(true);
    }
    expect(cleanReasonCode("no_answer_3_attempts")).toBe("NO_ANSWER_3_ATTEMPTS");
  });

  it("a number, a sentence or free text is still never a code", () => {
    for (const bad of ["0791234567", "A0791234567", "CALL_0791234567", "1_NO_ANSWER", "he said call me later", "رقمه غلط", "NO ANSWER", "A", null, 5]) expect(cleanReasonCode(bad as never), String(bad)).toBeNull();
  });

  it("the new codes go to the offer and the confirmation", () => {
    for (const c of ["FOUND_CHEAPER_ELSEWHERE", "NO_ANSWER_3_ATTEMPTS", "NO_ANSWER_5_ATTEMPTS", "MODERATOR_DATA_ERROR"]) expect(DEFAULT_REJECTION_RULES[c], c).toBe("offer");
    expect(refusalOf({ status: "canceled", rejectionReason: "NO_ANSWER_5_ATTEMPTS" }, rulesFrom(null))).toEqual({ code: "NO_ANSWER_5_ATTEMPTS", source: "offer" });
    expect(reasonWords("FOUND_CHEAPER_ELSEWHERE")).toBe("لقى أرخص بمكان تاني");
  });

  it("a code nobody classified is «غير محدد» but its own name stays in the detail; the owner can classify it", () => {
    const rules = rulesFrom(null);
    const r = refusalOf({ status: "canceled", rejectionReason: "BRAND_NEW_REASON" }, rules);
    expect(r).toEqual({ code: "BRAND_NEW_REASON", source: "unspecified" });
    expect(reasonWords("BRAND_NEW_REASON")).toBe("BRAND_NEW_REASON");
    expect(sourceOf("BRAND_NEW_REASON", rulesFrom({ BRAND_NEW_REASON: "shipping" }))).toBe("shipping");
    expect(rulesFrom({ NO_ANSWER_3_ATTEMPTS: "ad" }).NO_ANSWER_3_ATTEMPTS).toBe("ad");
  });

  it("the pull keeps the new codes and still drops a note and a number", () => {
    const base = { order_id: "o1", product_code: "TRF01", country: "JO", channel: "whatsapp", status: "canceled", created_at: "2026-12-05T10:00:00+03:00", order_value: "20.00", currency: "USD" };
    const o = OmsOrder.parse({ ...base, rejection_reason: "NO_ANSWER_3_ATTEMPTS", return_reason: "0791234567", store_id: "st_1", rejectionNote: "اتصل 0791234567" });
    expect(reasonFields(o)).toEqual({ rejectionReason: "NO_ANSWER_3_ATTEMPTS", returnReason: null, storeId: "st_1" });
  });
});
