import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #48 — فيديوهات للبنك (22:50 يومياً). The original steps: read the new videos of the two video makers from their Drive folders · check duplicates by fingerprint and check the intake (the bottle's name) · name them, register
 * them in the log and update the bank counter · report how many came in, how many were refused and why · a «missing» step: it could become an n8n flow, but the flow is not built. The site watches the folder itself (a real read,
 * names and kinds only) and drops what it already saw; looking at a video and naming/registering it stay with Claude (the site's own intake already does the fingerprint and the rename for files in its inbox, D-creative-intake;
 * nothing here duplicates it). The folder is a blank link until the owner adds it among the Drive objects, and the job stops with «ناقص: …» until he does. No name of a maker is written in this public repo.
 */
export const videosToBank: JobChain = {
  key: "videos-to-bank",
  fromHash: "0e5119d6b61a2d07ccf9e8c5507254729bd1cb362a5a4ad84f45eee0e28d0bba",
  steps: [
    { id: "s1", piece: "watch", slots: { sys: "drive", what: "مجلدات الفيديوهات الجديدة" }, doer: SITE },
    { id: "s2", piece: "dedupe", slots: { against: "السجل" }, doer: SITE },
    { id: "s2b", piece: "see", slots: { what: "اسم العبوة وشكلها" }, doer: CLAUDE, desc: "للفيديوهات الجديدة بس: افحص الاستلام (اسم العبوة وشكلها) ورفّض اللي ما بيطابق، مع السبب." },
    { id: "s3", piece: "act", slots: { what: "تسمية الفيديوهات وتسجيلها بالسجل وتحديث عدّاد البنك", sys: "drive" }, doer: CLAUDE, desc: "سمّيها بالنمط المعتمد وسجّلها بالسجل وحدّث عدّاد البنك. ولا تعدّل ملف موجود." },
    { id: "s4", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "كم فيديو دخل وكم انرفض وليش." },
  ],
  undefined: ["رابط مجلدات الفيديوهات بأغراض نظام «Google Drive» (مجلد كل صانع)", "أتمتة n8n لهالمهمة (الفلو مش مبني — اختياري)"],
};
