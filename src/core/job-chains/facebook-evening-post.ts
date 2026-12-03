import { CLAUDE, OWNER, SITE, type JobChain } from "../job-chains";

/**
 * #44 — نشر فيسبوك المسائي، التسخين (20:15 يومياً). The original steps: pick the evening post for the two pages · wait for the owner's approval of publishing under the pages' names · publish it on both pages (warm-up) · report each
 * post's link · a «missing» step: the content source and whether every publish needs his approval. The source is NOT defined anywhere: it is a blank stop. The approval stays EVERY time (the original step asks for it, and nobody said it
 * is not needed). Publishing on a page is a change on Meta, so it stays «تجريبي»: after the approval it goes only to the pages the owner types (blank until he does), and the links are reported when they exist. No page name is written here.
 */
export const facebookEveningPost: JobChain = {
  key: "facebook-evening-post",
  fromHash: "14fbb205363f9e00994813188a257405281b61ce85fc0d18664d46f589a09f42",
  steps: [
    { id: "s5", piece: "read", gap: "مصدر محتوى منشور المسا (وين المنشورات الجاهزة)", doer: SITE },
    { id: "s1", piece: "write", slots: { kind: "منشور" }, doer: CLAUDE, desc: "اختار منشور المسا لكل صفحة من المصدر، وجهّزه كما هو. ما تعدّل العروض ولا الأسعار." },
    { id: "s2", piece: "approve", slots: { text: "النشر باسم الصفحتين" }, otherwise: "وقّف" },
    { id: "s3", piece: "publish", gap: "أسماء الصفحتين اللي بينشر عليهم", doer: OWNER },
    { id: "s4", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "رابط كل منشور." },
  ],
  undefined: ["مصدر محتوى منشور المسا", "أسماء الصفحتين اللي بينشر عليهم", "هل النشر بدّه موافقة كل مرة (مفروض نعم لحد ما تقول غير هيك)", "نشر الصفحات من الموقع (ميتا بتضل «تجريبي» لحد ما ينعمل باب النشر)"],
};
