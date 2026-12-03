import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #45 — رادار منافسين فيسبوك (20:33 يومياً). The original steps: read the competitors' ads and prices on Facebook · compare with our current offer and pick up what is new · report the most notable new thing, with NO price change
 * without the owner's approval · a «missing» step: the list of competitor pages and the other products. The list of pages is a blank stop before anything is read (nobody gave it); the reading in the ads library and the comparing are
 * Claude's (the site has no door to the library); the report is the site's notice. The job only reports: it changes no price and no ad, and a price change would need its own approval. No competitor name and no figure is written here.
 */
export const facebookCompetitorRadar: JobChain = {
  key: "facebook-competitor-radar",
  fromHash: "5a9d8cbf8df9b1a03f2f60045574037d910556553b9bd46c44b2d46a290dfe73",
  steps: [
    { id: "s4", piece: "read", gap: "قائمة صفحات المنافسين (ورابط كل صفحة)", doer: SITE },
    { id: "s1", piece: "search", slots: { sys: "adlibrary", what: "إعلانات وأسعار المنافسين" }, doer: CLAUDE, desc: "من الصفحات المحددة بس. بحث وقراءة، بلا تفاعل." },
    { id: "s2", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "قارن بعرضنا الحالي ولقّط الجديد عن آخر مرة. الرقم من المرجع، مش من راسك." },
    { id: "s3", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "أبرز الجديد. ما في تغيير سعر ولا إعلان بلا موافقة أحمد." },
  ],
  undefined: ["قائمة صفحات المنافسين", "باقي المنتجات اللي بنراقب منافسيها (اليوم منتج واحد بس بالوصف الأصلي)"],
};
