import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildPlan, launchItems, CREATIVE_FEATURES_OFF, TEMPLATES, type LaunchRequest, type TemplateKey } from "@/core/templates";
import { assertV27Payload, creativeOptOutProblems, FORBIDDEN_TARGETING_KEYS, targetingDeviceProblems } from "@/core/meta-v27-guards";
import { verifyAdSet, verifyCreative } from "@/core/verify";
import { applyItem } from "@/meta/write";
import type { ChangeItemDraft } from "@/core/changeset";

// Meta v27.0 (D160): every creative the site builds carries explicit OPT_OUT for standard_enhancements, product_extensions and contextual_multi_ads;
// no ad set targets a device or an OS. Nothing here calls Meta.
const base: LaunchRequest = {
  template: "CRT", market: "SY", productCode: "TRF01", accountId: "act_1029", pageId: "PAGE1", pageCode: "SP", pixelId: "PX1",
  landingUrl: "https://pages.example/lp/x", lpCode: "LP1", date: "261203", seq: 1, dailyBudgetUsd: 15, spendCapUsd: 180,
  creatives: [
    { crCode: "CR00147", videoId: "V1", hookCode: "H07", angleCode: "HER", conceptId: "CPT0012", message: "m", title: "t" },
    { crCode: "CR00152", videoId: "V2", hookCode: "H03", angleCode: "ING", conceptId: "CPT0012", message: "m", title: "t", thumbnailHash: "hash1" },
    { crCode: "CR00160", videoId: "V3", hookCode: "H01", angleCode: "PRB", conceptId: "CPT0015", message: "m", title: "t" },
  ],
};
const variants: [string, LaunchRequest][] = [
  ...(Object.keys(TEMPLATES) as TemplateKey[]).map((k): [string, LaunchRequest] => [`template ${k}`, { ...base, template: k }]),
  ["one creative only", { ...base, creatives: [base.creatives[0]!] }],
  ["custom min age and no spend cap", { ...base, minAge: 25, spendCapUsd: undefined }],
];

describe("every creative the builders produce opts out of all three, and no ad set targets a device", () => {
  for (const [label, req] of variants) {
    it(label, () => {
      const plan = buildPlan(req);
      const creatives = plan.filter((p) => p.type === "creative");
      expect(creatives.length).toBe(req.creatives.length);
      for (const c of creatives) {
        const p = c.payload as Record<string, any>;
        expect(p.degrees_of_freedom_spec.creative_features_spec.standard_enhancements).toEqual({ enroll_status: "OPT_OUT" });
        expect(p.degrees_of_freedom_spec.creative_features_spec.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
        expect(p.contextual_multi_ads).toEqual({ enroll_status: "OPT_OUT" });
        expect(Object.values(p.degrees_of_freedom_spec.creative_features_spec)).toEqual(CREATIVE_FEATURES_OFF.map(() => ({ enroll_status: "OPT_OUT" })));
        expect(creativeOptOutProblems(p)).toEqual([]);
      }
      for (const s of plan.filter((p) => p.type === "adset")) expect(targetingDeviceProblems((s.payload as any).targeting)).toEqual([]);
      // the same plan as change items (what the engine really applies)
      for (const i of launchItems(req).filter((x) => x.op === "create" && (x.objectType === "creative" || x.objectType === "adset"))) expect(() => assertV27Payload(i.objectType, i.after.payload)).not.toThrow();
    });
  }
});

describe("the guards refuse what v27.0 would turn on by itself", () => {
  const good = buildPlan(base).find((p) => p.type === "creative")!.payload as Record<string, any>;
  const without = (drop: "standard_enhancements" | "product_extensions" | "contextual_multi_ads") => {
    const c = JSON.parse(JSON.stringify(good));
    if (drop === "contextual_multi_ads") delete c.contextual_multi_ads;
    else delete c.degrees_of_freedom_spec.creative_features_spec[drop];
    return c;
  };
  for (const drop of ["standard_enhancements", "product_extensions", "contextual_multi_ads"] as const) {
    it(`a creative with no «${drop}» is refused`, () => {
      expect(creativeOptOutProblems(without(drop))).toHaveLength(1);
      expect(() => assertV27Payload("creative", without(drop))).toThrow(drop);
    });
  }
  it("an OPT_IN is not an opt-out", () => {
    const c = JSON.parse(JSON.stringify(good));
    c.degrees_of_freedom_spec.creative_features_spec.product_extensions = { enroll_status: "OPT_IN" };
    expect(creativeOptOutProblems(c)).toHaveLength(1);
  });
  for (const key of FORBIDDEN_TARGETING_KEYS) {
    it(`an ad set targeting «${key}» is refused, even nested`, () => {
      const t = { geo_locations: { countries: ["SY"] }, [key]: ["x"] };
      expect(targetingDeviceProblems(t)).toHaveLength(1);
      expect(targetingDeviceProblems({ flexible: { inner: t } })).toHaveLength(1);
      expect(() => assertV27Payload("adset", { targeting: t })).toThrow(key);
    });
  }
  it("the last gate: applyItem refuses a creative from any path before sending, in dry-run too, and never calls Meta", async () => {
    const bad = JSON.parse(JSON.stringify(good));
    delete bad.degrees_of_freedom_spec.creative_features_spec.product_extensions;
    const item = { op: "create", objectType: "creative", objectId: "x", before: {}, after: { endpoint: "act_1/adcreatives", payload: bad, ref: "creative_x", name: "x" } } as unknown as ChangeItemDraft;
    await expect(applyItem(item, "dry_run", null)).rejects.toThrow("product_extensions");
    let calls = 0;
    const client = { post: async () => { calls++; return { id: "1" }; }, get: async () => ({}) } as never;
    await expect(applyItem(item, "live", client)).rejects.toThrow("product_extensions");
    expect(calls).toBe(0);
  });
  it("a read-back with Meta-added device targeting or an opted-in product showcase fails the check", () => {
    const s = verifyAdSet("s", { optimization_goal: "OFFSITE_CONVERSIONS", destination_type: "WEBSITE", promoted_object: { pixel_id: "PX1", custom_event_type: "PURCHASE" }, targeting: { geo_locations: { countries: ["SY"] }, age_min: 18, targeting_automation: { advantage_audience: 0 }, device_platforms: ["mobile"] }, is_dynamic_creative: false, bid_strategy: "LOWEST_COST_WITHOUT_CAP" }, { countries: ["SY"], minAge: 18, pixelId: "PX1" });
    expect(s.map((m) => m.field)).toEqual(["targeting.device"]);
    const c = verifyCreative("cr", { url_tags: (good as any).url_tags, object_story_spec: { page_id: "PAGE1", video_data: { video_id: "V1" } }, degrees_of_freedom_spec: { creative_features_spec: { product_extensions: { enroll_status: "OPT_IN" } } } }, { pageId: "PAGE1", videoId: "V1" });
    expect(c.map((m) => m.field)).toEqual(["creative_features_spec.product_extensions"]);
  });
});

describe("one door: no other file in the code writes creatives or ad sets, and nothing uses lookalike, device targeting or catalog batch", () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
  for (const d of ["src", "worker", "scripts"]) { try { walk(d); } catch { /* folder missing */ } }
  const mine = (f: string) => !f.startsWith("src/lego");
  it("the endpoints `/adcreatives` and `/adsets` are written in templates.ts only (the other two only read: src/meta/read.ts and the mock fixtures)", () => {
    const hits = files.filter(mine).filter((f) => /\/adcreatives|`[^`]*\/adsets`/.test(readFileSync(f, "utf8"))).sort();
    expect(hits).toEqual(["src/adapters/fixtures.ts", "src/core/templates.ts", "src/meta/read.ts"]);
  });
  it("no code writes a lookalike audience, a device/OS field or a catalog batch", () => {
    const bad = /lookalike_spec|"lookalike"|user_device|user_os|device_platforms|wireless_carrier|product_catalog|catalog_batch|items_batch|\/items_batch/;
    const allowed = new Set(["src/core/meta-v27-guards.ts", "src/core/verify.ts"]);
    const hits = files.filter(mine).filter((f) => !allowed.has(f)).filter((f) => bad.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
