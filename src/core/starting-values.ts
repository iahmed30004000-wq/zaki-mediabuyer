/**
 * THE OWNER'S STARTING NUMBERS OF THE JUDGEMENT (D372) — the starting VALUE of three settings, nothing more. His rule: «ولا رقم حكم بالكود»: no screen, no reader and no judge writes a limit; they read the setting, and the setting starts here until he changes it on the rules page.
 * This file is the ONLY place the ratchet (`judgementLimits`) lets such a number be written as a number. Nothing imports it except the settings' defaults (and the tests, which read the same values the site starts with).
 */

/** the starting values are shared by every reader of a setting that was never stored: frozen, so no caller can change the default for the whole process */
function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object") {
    for (const x of Object.values(v as Record<string, unknown>)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

/** `ads.results`: success under 3$ · fail over 4$ · «مظلوم» under 10% of its ad set's spend · the last 3 days · the least spend before a video with no sale fails (null = the fail limit itself) */
export const STARTING_AD_RESULTS = deepFreeze({ successBelow: 3, failAbove: 4, unfairShareBelowPct: 10, recentDays: 3, failNoOrderSpend: null }) as Record<string, unknown>;

/** `bank.flow`: the sales a video needs to be a success */
export const STARTING_BANK_FLOW = deepFreeze({ successMinSales: 200 }) as Record<string, unknown>;

/** `video.verdict`: the two rules the owner dictated (16/12) and the one he suggested (off); every number editable, every rule starts as «عارض» */
export const STARTING_VIDEO_VERDICT = deepFreeze({"rules": [{"id": "failed-group-small-share", "name": "مجموعة فاشلة: حصته قليلة = مظلوم", "enabled": true, "when": [{"field": "groupState", "op": "eq", "value": "failed"}, {"field": "sharePct", "op": "lt", "value": 10}], "result": "wronged", "stop": false, "mode": "show"}, {"id": "failed-group-spent-no-sale", "name": "مجموعة فاشلة: أخد صرف وما باع = فاشل", "enabled": true, "when": [{"field": "groupState", "op": "eq", "value": "failed"}, {"field": "spend", "op": "gte", "value": 4}, {"field": "orders", "op": "eq", "value": 0}], "result": "failed", "stop": true, "mode": "show"}, {"id": "success-group-small-share", "name": "مجموعة ناجحة: حصته قليلة بعد أيام الفرصة = مظلوم وبيوقف", "enabled": true, "when": [{"field": "groupState", "op": "eq", "value": "success"}, {"field": "sharePct", "op": "lt", "value": 10}, {"field": "days", "op": "gte", "value": 7}], "result": "wronged", "stop": true, "mode": "show"}, {"id": "success-group-sells-at-limit", "name": "مجموعة ناجحة: بيبيع بالحد = ناجح وبيضل", "enabled": true, "when": [{"field": "groupState", "op": "eq", "value": "success"}, {"field": "orders", "op": "gte", "value": 1}, {"field": "cpo", "op": "lte", "value": 3}], "result": "success", "stop": false, "mode": "show"}, {"id": "success-group-cost-over-limit", "name": "مقترح: مجموعة ناجحة وتكلفة طلبه فوق الحد بعد 3 أيام = فاشل وبيوقف", "enabled": false, "when": [{"field": "groupState", "op": "eq", "value": "success"}, {"field": "days", "op": "gte", "value": 3}, {"field": "cpo", "op": "gt", "value": 4}], "result": "failed", "stop": true, "mode": "show"}], "keepMin": 2}) as Record<string, unknown>;
