import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #37 — جولة الليل للحملات (00:35 يومياً). The original steps: the rules gate first · read the last full days per ad set and ad · compare the real cost of an order with the rules · stop what is over the stop line · leave what is
 * between the lines · scale what is under the scale line, 48 hours apart, with a daily cap · stop an ad that burned its limit without sales · the product test rule · compare the stock days and warn · move the ads to the new pages
 * step by step · report in the ads topic · wait for the owner's approval of raising the cap, manufacturing or anything outside the rules.
 * Every number of it (the lines, the factor, the percent, the caps, the stock bands) lives in «مرجع القواعد» (the owner's campaign rules); NONE is written here, and a number the rules do not hold keeps its step silent. The site already
 * has its own night engine (`night.round`: the rules turn into change sets, dry-run by default) — this chain only says who does what: reading and judging are Claude's, every change on Meta is a PROPOSAL that goes through the
 * change set (simulate · approve · execute · verify), never by the model touching Meta. A stop is a safety (automatic by the rules); raising the spend, moving the ads to new pages, manufacturing and anything outside the rules wait
 * behind the owner's approval; the report to the team waits behind its own approval and goes only where he types.
 */
export const nightAdsRound: JobChain = {
  key: "night-ads-round",
  fromHash: "cbcf94d0935a6133773b4567eafe0ee269c6e97a64b2228d8be01a2215864e5f",
  steps: [
    { id: "s1", piece: "read", slots: { sys: "mediabuyer", what: "قواعد الحملات الحالية" }, doer: CLAUDE, desc: "بوابة القواعد أول: اقرا القواعد الحالية قبل أي إجراء. رقم ما هو مكتوب بالقواعد بتسكت خطوته، ولا تخمّن." },
    { id: "s2", piece: "read", slots: { sys: "mediabuyer", what: "أرقام المجموعات والإعلانات لآخر أيام كاملة" }, doer: CLAUDE, desc: "أيام كاملة بس (مش اليوم)، ولكل مجموعة وإعلان. أول يوم لأي مجموعة بيتجاهل." },
    { id: "s3", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "تكلفة الطلب الحقيقية = تكلفة البكسل × العامل اللي بالقواعد، لآخر أيام كاملة. الحساب بكود الموقع، مش بالتخمين." },
    { id: "s4", piece: "act", slots: { sys: "adsmanager", what: "إيقاف اللي تكلفة طلبه الحقيقية فوق حد الإيقاف بالقواعد" }, doer: CLAUDE, desc: "اقتراح بس بمجموعة تغييرات الموقع (ما بتلمس ميتا). اللي بين الحدّين بيضل متل ما هو." },
    { id: "s7", piece: "act", slots: { sys: "adsmanager", what: "إيقاف الإعلان اللي صرف حدّه بلا مبيعات حسب القواعد" }, doer: CLAUDE, desc: "فقط لو مجموعته عدّى عمرها الأدنى بالقواعد ومش آخر إعلان فيها. اقتراح بس بمجموعة التغييرات." },
    { id: "s8", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "قاعدة اختبار المنتج: قارن نتيجته بالـOMS مع القواعد. الرابح بيوقف لحد التصنيع، والتصنيع بدّه موافقة." },
    { id: "s9", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "المخزون بأيامه مقابل درجات التنبيه اللي بالقواعد. نبّه بالألوان." },
    { id: "s9b", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "تنبيه المخزون حسب الدرجة." },
    { id: "s12", piece: "approve", slots: { text: "رفع السقف أو التصنيع أو أي شي برّا القواعد" }, otherwise: "وقّف" },
    { id: "s6", piece: "act", slots: { sys: "adsmanager", what: "تكبير اللي تكلفة طلبه تحت حد التكبير بالقواعد" }, doer: CLAUDE, desc: "بالنسبة والفاصل والسقف اللي بالقواعد بس، ما عدا المنتجات المستثناة بها. اقتراح بس بمجموعة التغييرات." },
    { id: "s10", piece: "act", slots: { sys: "adsmanager", what: "نقل الإعلانات للصفحات الجديدة بالتدريج وإطفاء Multi-advertiser" }, doer: CLAUDE, desc: "بالتدريج، وكإنشاء جديد بحالة «متوقف» وبيتفعّل بعد التحقق. اقتراح بس." },
    { id: "s11a", piece: "approve", slots: { text: "نشر تقرير جولة الليل للفريق" }, otherwise: "وقّف" },
    { id: "s11", piece: "post", gap: "موضوع الإعلانات اللي بينزل فيه التقرير (أي نظام وأي موضوع)", doer: SITE },
  ],
  undefined: ["موضوع الإعلانات اللي بينزل فيه التقرير", "كل أرقام الجولة (الحدود والعامل والنسب والسقوف ودرجات المخزون) لازم تكون مكتوبة بـ«مرجع القواعد»، وأي رقم ناقص بتسكت خطوته"],
};
