/**
 * META v27.0 DEFAULTS — the guards (T8 · D160). Pure; nothing here calls Meta.
 *
 * Since v27.0 (released 4/11/2026) Meta changes what an API-created ad gets when the request is silent:
 *   · «Product showcase» (`product_extensions`) may switch itself on when the creative has no setting for it;
 *   · «Reach more people across other mobile devices» switches itself on for a sales ad set that targets specific devices / OS;
 *   · a lookalike request with location fields is refused; catalog batch no longer works (the site uses neither).
 * So every creative the site builds says its three opt-outs OUT LOUD (never by silence), and no ad set targets a device or an OS.
 * `buildPlan` (src/core/templates.ts) asserts both before anything is returned, and `applyItem` (src/meta/write.ts) asserts again on
 * whatever is about to be created, so a creative or ad set that came from any other path cannot slip through.
 * The field PATHS are the ones the code already used for the first two (`degrees_of_freedom_spec.creative_features_spec.<feature>` and the
 * top-level `contextual_multi_ads`); the path of `product_extensions` is the same one — it was already in CREATIVE_FEATURES_OFF. Meta's v27.0 docs were
 * not reachable from the build session, so the field path itself for v27.0 is UNVERIFIED (docs/lego/parity/T7/NOTES.md).
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** The opt-outs every creative carries in `degrees_of_freedom_spec.creative_features_spec` (the 43-name list in templates.ts holds them all; these are the ones v27.0 makes matter). */
export const REQUIRED_FEATURE_OPT_OUTS = ["standard_enhancements", "product_extensions"] as const;
/** …and the one at the top level of the creative. */
export const REQUIRED_TOP_OPT_OUTS = ["contextual_multi_ads"] as const;

/** Targeting keys that pick a device, an OS or a carrier: never on an ad set the site makes (v27.0 turns «other mobile devices» on for these). */
export const FORBIDDEN_TARGETING_KEYS = ["user_device", "excluded_user_device", "user_os", "device_platforms", "wireless_carrier"] as const;

/** What is missing from a creative payload, one sentence each (empty = fine). */
export function creativeOptOutProblems(payload: unknown): string[] {
  const out: string[] = [];
  const p = isObj(payload) ? payload : {};
  const dof = isObj(p.degrees_of_freedom_spec) ? p.degrees_of_freedom_spec : {};
  const feats = isObj(dof.creative_features_spec) ? dof.creative_features_spec : {};
  for (const f of REQUIRED_FEATURE_OPT_OUTS) {
    const v = feats[f];
    if (!isObj(v) || v.enroll_status !== "OPT_OUT") out.push(`الإعلان ما كاتب إطفاء «${f}» بشكل صريح — ميتا (من الإصدار 27) بتشغّله لحالها`);
  }
  for (const f of REQUIRED_TOP_OPT_OUTS) {
    const v = p[f];
    if (!isObj(v) || v.enroll_status !== "OPT_OUT") out.push(`الإعلان ما كاتب إطفاء «${f}» بشكل صريح`);
  }
  return out;
}

/** Device / OS / carrier fields found anywhere in an ad set's targeting (empty = fine). */
export function targetingDeviceProblems(targeting: unknown): string[] {
  const found: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (!isObj(v)) return;
    for (const [k, x] of Object.entries(v)) {
      if ((FORBIDDEN_TARGETING_KEYS as readonly string[]).includes(k)) found.push(path ? `${path}.${k}` : k);
      walk(x, path ? `${path}.${k}` : k);
    }
  };
  walk(targeting, "");
  return found.map((f) => `استهداف جهاز أو نظام تشغيل («${f}») ممنوع — ميتا (من الإصدار 27) بتفعّل «وصول أكتر على أجهزة تانية» لحالها`);
}

/** Throws (with the sentence) when a payload that is about to be created breaks the v27.0 rules. Creative and ad set only; anything else passes. */
export function assertV27Payload(objectType: string, payload: unknown): void {
  const problems = objectType === "creative" ? creativeOptOutProblems(payload) : objectType === "adset" && isObj(payload) ? targetingDeviceProblems(payload.targeting) : [];
  if (problems.length) throw new Error(`${problems.join(" · ")} — ما انبعت شي لميتا`);
}
