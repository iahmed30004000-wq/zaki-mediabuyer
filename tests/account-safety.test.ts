import { describe, expect, it } from "vitest";
import { appealDraft, attributionHealth, capiLine, judgeAccount, messagingLine } from "@/core/account-safety";
import { effectiveLevel } from "@/core/autonomy";

describe("account safety (spec S11 / T4.5)", () => {
  it("an active account with no rejection is fine", () => expect(judgeAccount({ accountStatus: 1, rejected24h: 0, paymentOk: true })).toMatchObject({ verdict: "ok", downgrade: false, freezeCreate: false }));
  it("a disabled account or a payment problem drops to level 0", () => {
    const v = judgeAccount({ accountStatus: 2, disableReason: 1, rejected24h: 0, paymentOk: true });
    expect(v).toMatchObject({ verdict: "restricted", downgrade: true });
    expect(effectiveLevel(2, { accountHealthAlert: v.downgrade, tokenExpired: false, sourceDown: false, bigGap: false }).level).toBe(0);
    expect(judgeAccount({ accountStatus: 1, rejected24h: 0, paymentOk: false }).downgrade).toBe(true);
    expect(judgeAccount({ accountStatus: 3, rejected24h: 0, paymentOk: true }).notes[0]).toContain("دفعة متأخرة");
  });
  it("three rejections in 24 h freeze creation, two only warn", () => {
    expect(judgeAccount({ accountStatus: 1, rejected24h: 3, paymentOk: true })).toMatchObject({ verdict: "watch", freezeCreate: true, downgrade: false });
    expect(judgeAccount({ accountStatus: 1, rejected24h: 2, paymentOk: true })).toMatchObject({ verdict: "watch", freezeCreate: false });
  });
  it("an appeal is drafted for a clean text, and advised against when our dictionary agrees with Meta", () => {
    const clean = appealDraft({ name: "CR00147_H07_HER_LP1", text: "قطرة طبيعية للعناية اليومية" }, { "Health": "Personal health" });
    expect(clean.worthAppeal).toBe(true);
    expect(clean.draft).toContain("CR00147_H07_HER_LP1");
    expect(clean.draft).toContain("بإيد المالك");
    const bad = appealDraft({ name: "CR00148_H01_PRB_LP1", text: "بيشفي المي الزرقا نهائياً" }, {});
    expect(bad.worthAppeal).toBe(false);
    expect(bad.draft).toContain("نعدّل");
  });
});

describe("attribution health (M09 / T4.4)", () => {
  const base = { ordersByMethod: { ad_id: 90, naming: 8, none: 2 }, capiAcceptedPct: 96, capiErrors: [] };
  it("small gaps, most orders tied by ad id, CAPI accepted: good", () => {
    const h = attributionHealth({ ...base, campaigns: [{ campaign: "SY_TRF01_WEB_CRT_261026_C01", metaPurchases: 52, webOrders: 50 }] });
    expect(h).toMatchObject({ attribution_health: "good", attributed_pct: 90, notify: [] });
    expect(h.gaps[0]).toMatchObject({ gap_pct: 4, likely_cause: "ضمن المقبول" });
  });
  it("a big gap shows per campaign with its likely cause, worst first", () => {
    const h = attributionHealth({ ...base, campaigns: [{ campaign: "A", metaPurchases: 30, webOrders: 50 }, { campaign: "B", metaPurchases: 80, webOrders: 50 }, { campaign: "tiny", metaPurchases: 9, webOrders: 2 }] });
    expect(h.gaps.map((g) => [g.campaign, g.gap_pct])).toEqual([["B", 60], ["A", -40]]);
    expect(h.gaps[1]!.likely_cause).toContain("معاملات الرابط");
    expect(h).toMatchObject({ attribution_health: "weak", notify: ["mediabuyer"] });
  });
  it("orders that do not reach their ad: broken, and the OMS is told", () => {
    const h = attributionHealth({ campaigns: [], ordersByMethod: { ad_id: 30, none: 70 }, capiAcceptedPct: null, capiErrors: ["Meta 400 190/: token expired"] });
    expect(h.attribution_health).toBe("broken");
    expect(h.notify).toEqual(expect.arrayContaining(["oms", "replies"]));
    expect(h.capi_issues[0]!.fix).toContain("توكن");
  });
});

describe("v7 — the messaging orders and the CAPI line", () => {
  it("«أحداث الشراء لميتا: N% مقبولة» when there is a percentage", () => {
    expect(capiLine(96.5)).toBe("أحداث الشراء لميتا: 96.5% مقبولة");
  });
  it("no percentage: never «—» — it says nothing came and why (the site's sending is off · on but nothing was made · events exist but none was decided)", () => {
    const none = { sent: 0, rejected: 0, pending: 0, expired: 0, skipped: 0 };
    const off = capiLine(null, { ...none, sending: false });
    expect(off).toContain("ما وصل ولا حدث");
    expect(off).toContain("الـOMS هو اللي بيرسل");
    expect(off).not.toContain("—");
    expect(capiLine(null, { ...none, sending: true })).toContain("ما انولد ولا حدث");
    const waiting = capiLine(null, { ...none, pending: 4, skipped: 2, sending: true });
    expect(waiting).toContain("4 بالانتظار");
    expect(waiting).toContain("2 بلا معرّف");
    expect(waiting).not.toContain("ما وصل ولا حدث");
    expect(capiLine(null)).not.toContain("—");
  });
  it("the messaging line carries the count; nothing when there are none", () => {
    expect(messagingLine({ total: 1000, withAdId: 3 })).toBe("رسائل — الإسناد عند نظام الردود (مش مربوط لسا): 1000 طلب");
    expect(messagingLine({ total: 0, withAdId: 0 })).toBeNull();
    expect(messagingLine(undefined)).toBeNull();
  });
  it("the thresholds did not move: the same ratio, on landing-page orders, judges the same way", () => {
    expect(attributionHealth({ campaigns: [], ordersByMethod: { ad_id: 40, none: 60 }, capiAcceptedPct: 95, capiErrors: [] }).attribution_health).toBe("broken");
    expect(attributionHealth({ campaigns: [], ordersByMethod: { ad_id: 70, none: 30 }, capiAcceptedPct: 95, capiErrors: [] }).attribution_health).toBe("weak");
    expect(attributionHealth({ campaigns: [], ordersByMethod: { ad_id: 90, none: 10 }, capiAcceptedPct: 95, capiErrors: [] }).attribution_health).toBe("good");
  });
  it("a week of messaging orders only is not an empty report (the count is its content); a week with nothing still is", async () => {
    const { isEmptyReport } = await import("@/core/report-empty");
    const rep = (messaging?: { total: number }) => JSON.stringify({ gaps: [], attribution_health: "good", attributed_pct: null, capi_accepted_pct: null, capi_issues: [], notify: [], ...(messaging ? { messaging } : {}) });
    expect(isEmptyReport("attribution", rep({ total: 30 }))).toBe(false);
    expect(isEmptyReport("attribution", rep())).toBe(true);
    expect(isEmptyReport("attribution", rep({ total: 0 }))).toBe(true);
  });
});
