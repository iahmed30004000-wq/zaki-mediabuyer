import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #41 — متابعة صفحات ذكي (14:40 يومياً). The original steps: read the landing-page orders per product from the orders system · compare the real order cost per page · report which page is weak and why · a «missing» step: the
 * threshold of a «weak page» and where the report is written. Both are NOT defined anywhere: the threshold is a blank word the owner types in the step (it stops with «ناقص: …» until he does), and the report goes to the owner's notices
 * until he says where else.
 */
export const zakiPagesFollowup: JobChain = {
  key: "zaki-pages-followup",
  fromHash: "165645e30820bfe67b3a641413e0f00d813660aaee88f6378507ad67a983c560",
  objects: [{ system: "orders", capability: "read", label: "طلبات صفحات الهبوط اليوم لكل منتج", ref: "pages:today" }],
  steps: [
    { id: "s1", piece: "read", slots: { sys: "orders", what: "طلبات صفحات الهبوط اليوم لكل منتج" }, doer: SITE },
    { id: "s2", piece: "compare", slots: { with: "مرجع القواعد" }, doer: SITE },
    { id: "s3", piece: "filter", gap: "حد «الصفحة الضعيفة» (الشرط على حقل costPerOrder، مثلاً costPerOrder > رقم)", doer: SITE },
    { id: "s3b", piece: "sum", slots: { size: "سطرين" }, doer: CLAUDE, desc: "لكل صفحة ضعيفة: ليش هيك (كم طلب، كم مؤكد، كم كلّفت). من الأرقام اللي قدامك بس." },
    { id: "s4", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "التقرير بيوصل كإشعار للمالك لحد ما يحدّد مكان تاني." },
  ],
  undefined: ["حد «الصفحة الضعيفة» (رقم تكلفة الطلب اللي فوقه الصفحة ضعيفة)", "وين بينكتب التقرير غير إشعار المالك (ورك سبيس؟ شيت؟ تيليجرام؟)"],
};
