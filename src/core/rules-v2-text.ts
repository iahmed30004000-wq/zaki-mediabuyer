/** S4 — the rules in the owner's words and what is still empty, apart from the schema (`zod`): the rules page takes this file. `rules-v2.ts` says them again. */
import type { CampaignRules } from "./rules-v2";

const n = (v: number | null, unit = "") => (v === null ? "؟" : `${v}${unit}`);
const pct = (v: number | null) => (v === null ? "؟" : `${Math.round(v * 100)}%`);

/** The 14 rules in the owner's words, with his current numbers (a «؟» where a number is still missing). */
export function describeRules(r: CampaignRules): string[] {
  const be = Object.entries(r.breakeven);
  return [
    `ما في تغيير خارج جولة الليل (${r.nightRound})، إلا الأمان: حساب وصل صرفه اليومي لسقفه بتتوقف حملاته، وقفزة الصرف بتخفّض ميزانياته 30%. الباقي بالنهار تنبيهات بس.`,
    `الحكم على آخر ${r.judgeDays} أيام كاملة (مش اليوم)، على الطلبات الحقيقية (هواتف فريدة). تكلفة الطلب الحقيقي = تكلفة البكسل × ${r.realCostFactor}.${r.ignoreFirstDay ? " أول يوم لأي مجموعة بينتجاهل." : ""}`,
    `الهدف لكل المنتجات: أقل من ${n(r.targetCost, "$")} للطلب الحقيقي. بين الهدف ونقطة التعادل: بنبقي ونشخّص السبب (CPM · CTR · LPV لكل نقرة · تحويل الصفحة · حصة الاختبار). فوق التعادل: بنوقف وبنصنّف السبب — مجموعة وحدة = مشكلة إبداع، كل مجموعات المنتج = مشكلة منتج.${be.length ? ` نقطة التعادل: ${be.map(([p, v]) => `${p} ${v}$`).join(" · ")}.` : " نقطة التعادل لكل منتج: لسا ما انكتبت."}`,
    `أي مجموعة فوق التعادل ${r.adsetPauseDays} أيام ← توقيف، بلا استثناء.`,
    `الإعلان الواحد (مجموعته ≥ ${r.ad.minAdsetHours} ساعة، ومش آخر إعلان): صرف ≥ ${n(r.ad.spendZeroSales, "$")} بصفر مبيعات، أو ≥ ${n(r.ad.spendOneSale, "$")} بمبيعة وحدة، أو ${r.ad.daysAboveBreakeven} أيام فوق التعادل ← توقيف. أقل من ${pct(r.ad.untestedShare)} من صرف المجموعة = «لم يُختبر».`,
    `المجموعة الجديدة: بلا تغيير ${r.newAdsetFreezeHours} ساعة.`,
    `التكبير: ≤ ${n(r.scale.maxCost, "$")} لـ ${r.scale.days} أيام ← +${pct(r.scale.stepPct)} كل ${r.scale.everyHours} ساعة، وحد +${pct(r.scale.maxWeekPct)} بالأسبوع.${r.scale.stockBlocks ? " المخزون بيمنع التكبير." : " المخزون ما بيمنع التكبير."} سقف المنتجات الشغّالة ${n(r.scale.capRunning, "$")} باليوم (بدون اختبارات المنتجات الجديدة). إذا ${r.scale.proposeCapRaiseDays} أيام ورا بعض تكلفة الحساب ≤ الهدف والصرف وصل السقف ← بنقترح عليك رفع السقف.`,
    `مجموعة كبّرناها وصارت فوق التعادل ← ${r.revert.backToOldBudget ? "ترجع لميزانيتها القديمة" : "ما بترجع لميزانيتها"}؛ وبعد ${r.revert.pauseAfterHours} ساعة لسا فوق التعادل ← توقيف.`,
    `المخزون: 🔴 أقل من ${r.stock.redDays} أيام · 🟠 ${r.stock.redDays}–${r.stock.orangeDays} · 🟡 ${r.stock.orangeDays}–${r.stock.yellowDays} ← تنبيه لـ ${r.stock.audience.join("، ")}. المرتجع: أكتر من ${pct(r.returns.stopShare)} من أول ${r.returns.windowShipments} شحنة (بعد ${r.returns.minShipments} شحنات على الأقل) ← توقيف المنتج.`,
    `الفيديوهات: رابح تعبان (تكرار > ${r.videos.fatigueFrequency}، أو CTR/Hook نزل ≥ ${pct(r.videos.fatigueDropPct)}، أو أكتر من ${n(r.videos.fatigueCostMax, "$")} لـ ${r.videos.fatigueCostDays} أيام) ← طلب هوكات من هيرمز. رابح جديد (≤ ${n(r.scale.maxCost, "$")} على ${r.scale.days} أيام أو أكتر) ← طلب ${r.videos.winnerScenarios} سيناريوهات. بنك المنتج ≤ ${r.videos.bankMin} فيديو ← دفعة ${r.videos.batch} من ليث (${r.videos.batchRefs} مراجع + ${r.videos.batchWinners} من الرابحين). كل طلب بينتبع: طلب ← عند هيرمز/ليث ← جاهز ← مرفوع ← بالتيست ← النتيجة.`,
    `الميزانيات: المنتجات الشغّالة مع اختبارات إبداعها ≤ ${n(r.budgets.runningCap, "$")} باليوم. اختبارات المنتجات الجديدة ميزانيتها لحالها: ${n(r.budgets.newProductTests, "$")} باليوم. إذا النتائج نزلت (الحساب فوق التعادل يومين) المجموع مع الاختبارات ≤ ${n(r.budgets.fallbackTotal, "$")}.`,
    `دفعات الفيديو بتنطلب من ليث.`,
    `اختبار منتج جديد: ${n(r.newProductTest.perDay, "$")} باليوم${r.newProductTest.ignoreDay1 ? "، أول يوم بيتجاهل" : ""}، اليوم الثاني لحاله < ${n(r.newProductTest.day2Max, "$")} ← بيكمّل، اليوم الثالث < ${n(r.newProductTest.day3Max, "$")} ← رابح، لحد ${n(r.newProductTest.maxSpend, "$")}.`,
    `Claude بينفّذ جوّا القواعد وبينبّه بس. المالك بيقرر: رفع السقف، التصنيع، وأي شي برّا القواعد.`,
  ];
}

/** The numbers still empty — the ones the checks need. Arabic labels, for the rules page and for Claude. */
export function missingRules(r: CampaignRules): { key: string; label: string }[] {
  const need: [string, string, unknown][] = [
    ["targetCost", "الهدف: تكلفة الطلب الحقيقي", r.targetCost],
    ["ad.spendZeroSales", "الإعلان: صرف بصفر مبيعات", r.ad.spendZeroSales],
    ["ad.spendOneSale", "الإعلان: صرف بمبيعة وحدة", r.ad.spendOneSale],
    ["scale.maxCost", "التكبير: تكلفة ≤", r.scale.maxCost],
    ["videos.fatigueCostMax", "الفيديو التعبان: تكلفة أكتر من", r.videos.fatigueCostMax],
    ["scale.capRunning", "سقف المنتجات الشغّالة", r.scale.capRunning],
    ["budgets.newProductTests", "ميزانية اختبارات المنتجات الجديدة", r.budgets.newProductTests],
    ["budgets.testPerProduct", "اختبار المنتج الواحد باليوم", r.budgets.testPerProduct],
    ["newProductTest.perDay", "اختبار منتج جديد: يومياً", r.newProductTest.perDay],
  ];
  const out = need.filter(([, , v]) => v === null).map(([key, label]) => ({ key, label }));
  if (!Object.keys(r.breakeven).length) out.unshift({ key: "breakeven", label: "نقطة التعادل لكل منتج" });
  return out;
}

/** «all products» in the break-even list (D339). It is read by the campaigns table to colour a row whose product has no line (`breakevenShownOf`); the night round and the scale run keep reading only the product's own line (`breakevenOf`), so nothing is stopped or raised by it. */
export const BREAKEVEN_ALL = "*";

/** The break-even of a product, or null when the owner has not typed it. Matches by code, ignoring case and the spaces around it. A product with no line of its own has none (no «all products» here: this is what the rounds act on). */
export function breakevenOf(r: CampaignRules, product: string | null | undefined): number | null {
  const want = (product ?? "").trim().toLowerCase();
  if (!want) return null;
  const hit = Object.entries(r.breakeven).find(([k]) => k.trim().toLowerCase() === want);
  return hit ? hit[1] : null;
}

/** What the campaigns table shows: the product's own line, else the owner's «all products» line (also for a campaign whose product the site could not tell). Display only. */
export function breakevenShownOf(r: CampaignRules, product: string | null | undefined): number | null {
  const own = breakevenOf(r, product);
  if (own !== null) return own;
  const all = Object.entries(r.breakeven).find(([k]) => k.trim() === BREAKEVEN_ALL);
  return all ? all[1] : null;
}
