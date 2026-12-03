import { CLAUDE, MUSE, SITE, type JobChain } from "../job-chains";

/**
 * #36 — صيد أفكار المنتجات + تصميم المنتج اليومي (14:35). The original steps: three Muse batches of research (the day's source, 10 ideas, scored out of 10 at the end) · Claude's hunt on X · pick the strongest idea · research the product
 * (ingredients, ratios, how it is made, the organic version) · publish in the hunt topic and log in the sheet · a Friday «week harvest» step that the owner switched OFF (it stays off). Searching and researching are model work, so they
 * stay handoffs (Muse for the batches, Claude for X, the pick and the research); only reading and searching, never posting, commenting or messaging. Publishing is yellow: it waits behind the owner's approval and goes only to the place he
 * types; logging the idea in the sheet comes after the approval too and needs the sheet's link among the sheet objects. The rules of the numbering, the languages and the one-video-per-idea stay in the steps' notes (they are for the doers).
 */
export const productIdeas: JobChain = {
  key: "product-ideas",
  fromHash: "c25e0e261ec279a5779aa59da5e4600b4d35995caa6574a8b3b773f6f3168fd2",
  steps: [
    { id: "muse-1", piece: "search", slots: { sys: "web", what: "أفكار منتجات من مصدر اليوم" }, doer: MUSE, desc: "الدفعة الأولى: بحث وقراءة بس، بلا نشر ولا تعليق ولا رسالة." },
    { id: "muse-2", piece: "search", slots: { sys: "web", what: "أفكار منتجات من مصدر اليوم" }, doer: MUSE, desc: "الدفعة التانية: كمّل من وين وقفت الأولى. بحث وقراءة بس." },
    { id: "muse-3", piece: "search", slots: { sys: "web", what: "أفكار منتجات من مصدر اليوم" }, doer: MUSE, desc: "الدفعة التالتة: كمّل من وين وقفت، لحد ما يكمل العدد المطلوب. بلا تكرار، نص عربي ونص باقي الدول، بلا هندي، وفيديو واحد على الأقل لكل فكرة." },
    { id: "muse-3b", piece: "score", slots: { scale: "من 10" }, doer: MUSE, desc: "قيّم الأفكار كلها، وكل تقييم بسبب بسطر." },
    { id: "claude-x", piece: "search", slots: { sys: "x", what: "أفكار منتجات على موضوع اليوم" }, doer: CLAUDE, desc: "صيد X: على موضوع اليوم، وكلمات جديدة لموضوع بكرا. بحث بس." },
    { id: "dedupe", piece: "dedupe", slots: { against: "الشيت" }, doer: CLAUDE, desc: "ارمي أي فكرة انسجّلت قبل. الترقيم جديد من أول وجديد." },
    { id: "pick", piece: "top", slots: { n: "1", by: "التقييم" }, doer: CLAUDE, desc: "اختار أقوى فكرة من اللي طلعت اليوم." },
    { id: "rnd", piece: "deep", slots: { topic: "المنتج المختار: المكوّنات والنسب وطريقة التصنيع والنسخة الأورجانك" }, doer: CLAUDE, desc: "مع المصدر لكل معلومة." },
    { id: "post-ok", piece: "approve", slots: { text: "نشر فكرة اليوم وتسجيلها بالشيت" }, otherwise: "وقّف" },
    { id: "post", piece: "post", gap: "الموضوع اللي بتنزل فيه الفكرة (أي نظام وأي موضوع)", doer: SITE },
    { id: "post-sheet", piece: "rows", slots: { sys: "sheets", what: "شيت صيد المنتجات" }, doer: CLAUDE },
    { id: "friday", piece: "sum", slots: { size: "تقرير كامل" }, doer: CLAUDE, disabled: true, desc: "الجمعة: حصاد الأسبوع زي ما هو. المالك مطفّيها، وبتضل مطفّاية." },
  ],
  objects: [],
  undefined: ["الموضوع اللي بتنزل فيه الفكرة (أي نظام وأي موضوع)", "رابط شيت صيد المنتجات بأغراض نظام «Google Sheets»"],
};
