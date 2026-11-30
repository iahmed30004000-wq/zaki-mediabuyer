/**
 * DEV-ONLY (the parity harness, `/dev/parity/*`). The mockup's own rules and goals (data.js `seedRules` · `seedGoals`) in the SHAPES the site's screens read (`RuleView` · `GoalView`),
 * so the real adapters (`mapRules` · `mapGoals`) and the real screens draw them. Nothing here is imported by a production route (tests/parity-harness.test.ts).
 */
import type { GoalView } from "@/server/goals";
import type { RuleView } from "@/server/sentence-rules";

const rule = (n: number, kind: string, segs: Record<string, string>, then: string | null, scope = "all"): RuleView => ({
  id: `r${n}`,
  key: null,
  kind,
  segs: Object.entries(segs).map(([slot, value]) => ({ slot, value })),
  then,
  scope,
  enabled: true,
  order: n,
  source: "owner",
});

/** data.js:215 `seedRules`, in order. */
export const FIXTURE_RULES: RuleView[] = [
  rule(1, "ban", { kind: "المحتوى", field: "بلده", value: "الهند" }, "ارفضه وكمّل"),
  rule(2, "mix", { percent: "50", what: "المصادر", value: "عربية" }, "كمّل من المصادر العربية", "t1"),
  rule(3, "must", { target: "الأفكار", how: "يكون فيها", value: "رابط فيديو" }, "ارفضه وكمّل", "t1"),
  rule(4, "once", { what: "نفس الفكرة", period: "30 يوم" }, "ارفضه وكمّل"),
  rule(5, "time", { what: "أي قطعة بدها موافقتي", window: "14:00-23:00" }, "أجّله للوقت المسموح"),
  rule(6, "time", { what: "تغييرات الحملات", window: "بجولة الليل" }, "نبّهني بس"),
  rule(7, "appr", { what: "حملة جديدة" }, "اسألني"),
  rule(8, "limit", { cond: "تكلفة الطلب أكتر من 5$" }, "وقّف وارجع لـClaude", "t3"),
  rule(9, "ban", { kind: "الرسائل والمنشورات", field: "فيه", value: "اسم أو رقم زبون" }, "وقّف وارجع لـClaude"),
  rule(10, "ban", { kind: "الرسائل والمنشورات", field: "فيه", value: "ادعاء علاج" }, "بدّل الصياغة"),
  rule(11, "must", { target: "الرسائل والمنشورات", how: "يكون فيها", value: "المنشن بسطر لحاله بالآخر" }, "صلّحه لحالك"),
  rule(12, "ban", { kind: "الرسائل والمنشورات", field: "فيه", value: "سعر مش من عروض الـOMS" }, "وقّف وارجع لـClaude"),
  rule(13, "banact", { who: "أي منفّذ", act: "تسجيل الخروج من أي موقع" }, "وقّف وارجع لـClaude"),
  rule(14, "banact", { who: "أي منفّذ", act: "الموافقة بدال أحمد" }, "وقّف وارجع لـClaude"),
  rule(15, "banact", { who: "أي منفّذ", act: "النشر من حساب غير حسابه" }, "وقّف وارجع لـClaude"),
  rule(16, "halt", { what: "طلع تحذير نشاط غير عادي بأي موقع" }, "وقّف وارجع لـClaude"),
  rule(17, "ban", { kind: "المحتوى", field: "فئته", value: "عطور ومكياج" }, "ارفضه وكمّل"),
  rule(18, "must", { target: "كل تشغيل", how: "يخلص مع", value: "تحريك الكرت والتعليق" }, "صلّحه لحالك"),
];

/** The names of the tasks the rules are scoped to (data.js `seedTasks`: id and name only). */
export const FIXTURE_JOBS: { key: string; name: string }[] = [
  { key: "t1", name: "صيد الأفكار وتصميم المنتج" },
  { key: "t2", name: "تعبئة قوائم الاسترجاع" },
  { key: "t3", name: "جولة الليل للحملات" },
  { key: "t4", name: "جمع الفيديوهات للبنك" },
  { key: "t5", name: "دورة طلبات أبو طلال" },
  { key: "t6", name: "تقرير آخر اليوم" },
  { key: "t7", name: "واتساب: جولة الظهر" },
];

/** The frozen moment's bounds: a week that started 2.1 days ago and a month 29.1 days ago (see ./time.ts). */
const bounds = (from: string, to: string, days: number) => ({ from, to, days });

/** data.js:240 `seedGoals`: the reading is what the mockup's own `gcalc` computed (got · expected · need per day · rate per day). */
export const FIXTURE_GOALS: GoalView[] = [
  {
    id: "g1",
    key: "g1",
    name: "لايك",
    counts: "likes",
    unit: "لايك",
    target: 5000,
    period: "week",
    scope: "صفحة صحة بلس",
    ifBehind: "plan",
    ifBehindTask: null,
    enabled: true,
    order: 1,
    reading: { reached: 1180, expected: 1500, left: 3820, neededPerDay: 779.5918367346939, perDay: 561.9047619047619, daysLeft: 4.9, fraction: 0.236, state: "behind", bounds: bounds("2026-11-08", "2026-11-14", 7) },
    source: "site",
    plan: null,
  },
  {
    id: "g2",
    key: "g2",
    name: "دولار مبيعات",
    counts: "sales",
    unit: "دولار مبيعات",
    target: 5000,
    period: "week",
    scope: "all",
    ifBehind: "notify",
    ifBehindTask: null,
    enabled: true,
    order: 2,
    reading: { reached: 1640, expected: 1500, left: 3360, neededPerDay: 685.7142857142857, perDay: 780.952380952381, daysLeft: 4.9, fraction: 0.328, state: "ahead", bounds: bounds("2026-11-08", "2026-11-14", 7) },
    source: "site",
    plan: null,
  },
  {
    id: "g3",
    key: "g3",
    name: "طلب مؤكد",
    counts: "confirmed",
    unit: "طلب مؤكد",
    target: 1200,
    period: "month",
    scope: "all",
    ifBehind: "plan",
    ifBehindTask: null,
    enabled: true,
    order: 3,
    reading: { reached: 1104, expected: 1164, left: 96, neededPerDay: 106.66666666666684, perDay: 37.93814432989691, daysLeft: 0.9, fraction: 0.92, state: "behind", bounds: bounds("2026-10-12", "2026-11-10", 30) },
    source: "site",
    plan: null,
  },
];

/** What each rule shows as «مسكت N اليوم»: the mockup writes `hash(id + sentence) % 5` (app.js:277), so the numbers are read from its own page and fixed here (0 = «ما انكسرت اليوم»). */
export const FIXTURE_CATCHES_TODAY: Record<string, number> = Object.fromEntries([4, 1, 4, 2, 0, 0, 3, 4, 2, 0, 4, 3, 4, 1, 3, 0, 1, 1].map((n, i) => [`r${i + 1}`, n]));
