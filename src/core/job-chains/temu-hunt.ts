import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #27 — صيد تيمو (15:00 يومياً). The original steps: search Temu for candidate products · log the candidates with their link and price · a «missing» step: the categories, the candidate criterion and where to log. The owner's
 * description names the log sheet and the hunt topic, so the place is known; what nobody defined are the categories to hunt in and the criterion of a candidate. Both are blank stops with their own sentence (before the search, and
 * before the log), never invented. Searching Temu is Claude's (the site has no door to it); logging the rows goes to the sheet, and the publish in the topic waits for the owner's approval and goes only to the place he types.
 */
export const temuHunt: JobChain = {
  key: "temu-hunt",
  fromHash: "0e7b47a720a51fdf0836e0cf9c3c9c00a18f08b321ded4be327506ee8197c5d2",
  steps: [
    { id: "cats", piece: "filter", gap: "الفئات اللي بنصيد منها بتيمو (قائمة الفئات)", doer: SITE },
    { id: "s1", piece: "search", slots: { sys: "web", what: "منتجات مرشحة بتيمو" }, doer: CLAUDE, desc: "دوّر بالفئات المحددة بس. بحث وقراءة، بلا شراء ولا حساب." },
    { id: "s3", piece: "filter", gap: "معيار الترشيح (شو بيخلّي المنتج مرشح)", doer: SITE },
    { id: "s2", piece: "rows", slots: { sys: "sheets", what: "سجل صيد المنتجات" }, doer: CLAUDE, desc: "سجّل كل مرشح بالرابط والسعر. أضف صفوف جديدة بس." },
    { id: "s2b", piece: "approve", slots: { text: "نشر المرشحين بموضوع صيد المنتجات" }, otherwise: "وقّف" },
    { id: "s2c", piece: "post", gap: "الموضوع اللي بتنزل فيه المرشحين (أي نظام وأي موضوع)", doer: SITE },
  ],
  undefined: ["الفئات اللي بنصيد منها بتيمو", "معيار الترشيح", "الموضوع اللي بتنزل فيه المرشحين", "رابط شيت سجل صيد المنتجات بأغراض نظام «Google Sheets»"],
};
