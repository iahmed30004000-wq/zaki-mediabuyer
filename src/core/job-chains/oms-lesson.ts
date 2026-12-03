import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #43 — درس الـOMS (16:40 يومياً). The original steps: pick one topic of the orders-system work that was not explained before · write a short step-by-step explanation for the team · publish the episode · a «missing» step: the list
 * of topics, the reference of the orders-system screens, and where to publish. NONE of the three is defined anywhere, so each is a stop with its own sentence (the topics list and the screens reference are blank reads, the place
 * is a blank post); the writing is Claude's (a model's work); the publishing is yellow, so it waits behind the owner's approval and then goes only to the place he types.
 */
export const omsLesson: JobChain = {
  key: "oms-lesson",
  fromHash: "13d601c1784f4a1addf097e9e42bc1f263a389443ebc31948099d13f765ba654",
  steps: [
    { id: "s1", piece: "read", gap: "قائمة مواضيع الـOMS (وين مكتوبة، واقرا منها اللي ما انشرح قبل)", doer: SITE },
    { id: "s4", piece: "read", gap: "مرجع شاشات الـOMS (وين مكتوب)", doer: SITE },
    { id: "s2", piece: "write", slots: { kind: "تقرير قصير" }, doer: CLAUDE, desc: "اختار موضوع واحد ما انشرح قبل من القائمة، واكتب شرح قصير بخطوات للفريق من مرجع الشاشات. بلا بيانات زبون ولا أسماء." },
    { id: "s2b", piece: "approve", slots: { text: "نشر الحلقة للفريق" }, otherwise: "وقّف" },
    { id: "s3", piece: "post", gap: "مكان نشر الحلقة (أي نظام وأي قناة)", doer: SITE },
  ],
  undefined: ["قائمة مواضيع الـOMS", "مرجع شاشات الـOMS", "مكان نشر الحلقة"],
};
