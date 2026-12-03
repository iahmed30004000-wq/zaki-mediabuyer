import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #39 — قوائم الاسترجاع (14:15 و17:15 يومياً). The original steps: read how many orders are in the «new» queue of the orders system · compare with a floor · fill the recovery lists of the two people in charge · in the first round
 * of the day put the postponed orders that fall due within two days back in the queue · report how many were added to each list · a «missing» step: the recovery criterion. The count is read by the SITE from the orders door (a
 * real read, a number only); the floor and the criterion are NOT defined anywhere in a way the site can use (the floor is a figure from the old step; no figure or name is written in this public repo): both are blank words the
 * owner types, and the job stops with «ناقص: …» until he does. Filling lists and returning orders are writes inside the orders system: they stay with Claude, never with the site.
 */
export const recoveryLists: JobChain = {
  key: "recovery-lists",
  fromHash: "993dbe056344017b32184409d53e280eaf6cd7791d9d1daece0df9c825fbd6d6",
  objects: [{ system: "orders", capability: "read", label: "عدد الطلبات بطابور الجديد", ref: "queue:new" }],
  steps: [
    { id: "s1", piece: "read", slots: { sys: "orders", what: "عدد الطلبات بطابور الجديد" }, doer: SITE },
    { id: "s2", piece: "filter", gap: "الحد الأدنى لطابور الجديد (الشرط على حقل orders، مثلاً orders < رقم) — تحته بنعبّي القوائم", doer: SITE },
    { id: "s2b", piece: "read", slots: { sys: "orders", what: "الطلبات المرشّحة للاسترجاع" }, doer: CLAUDE, desc: "اقرا من شاشة الطلبات القائمة المرشّحة. أرقام الطلبات والحالة بس — بلا اسم ولا هاتف ولا عنوان." },
    { id: "s6", piece: "filter", gap: "معيار طلبات الاسترجاع (الشرط على حقل من القائمة)", doer: SITE },
    { id: "s3", piece: "act", slots: { what: "تعبئة قوائم الاسترجاع للمسؤولين", sys: "orders" }, doer: CLAUDE, desc: "عبّي القوائم من الطلبات اللي مرّت بالمعيار، وزّعها على المسؤولين عن الاسترجاع. أرقام الطلبات بس." },
    { id: "s4", piece: "act", slots: { what: "رجوع المؤجل المستحق للطابور", sys: "orders" }, doer: CLAUDE, desc: "بالجولة الأولى من اليوم بس: رجّع المؤجل المستحق خلال يومين للطابور." },
    { id: "s5", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "كم طلب انضاف لكل قائمة." },
  ],
  undefined: ["الحد الأدنى لطابور الجديد (تحته بنعبّي القوائم)", "معيار طلبات الاسترجاع", "باب بالـOMS لتعبئة القوائم ولإرجاع المؤجل (لحد ما يجي: Claude من شاشة الـOMS)"],
};
