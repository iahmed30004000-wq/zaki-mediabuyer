import { CLAUDE, SITE, type JobChain } from "../job-chains";

/**
 * #38 — جولة طلبات الشام (11:30 يومياً). The original steps: read the orders of the area that are ready on the route line in the orders system · pick orders and send them to a named person to confirm and open the shipment · record
 * how many went · a «missing» step: the picking rule and where they are sent. The orders door the site reads has no «ready on the route line» view, so that read stays with Claude; the picking rule and the receiver are NOT defined
 * anywhere (and no name is written in this public repo): both are blank words the owner types in the step, and the job stops with «ناقص: …» until he does.
 */
export const shamOrdersRound: JobChain = {
  key: "sham-orders-round",
  fromHash: "9b1c36b52f000ad41d61f1375bf5de98f6e15f41abbe85ee2fbfcd4e1427d37c",
  steps: [
    { id: "s1", piece: "read", slots: { sys: "orders", what: "طلبات المنطقة الجاهزة على خط المسير" }, doer: CLAUDE, desc: "اقرا من شاشة الطلبات اللي جاهز على خط المسير للمنطقة. أرقام الطلبات والحالة بس — بلا اسم ولا هاتف ولا عنوان." },
    { id: "s2", piece: "filter", gap: "معيار اختيار الطلبات اللي بتنبعت (الشرط على حقل من القائمة)", doer: SITE },
    { id: "s3", piece: "msg", gap: "لمين بتنبعت الطلبات وعلى أي تطبيق", doer: SITE },
    { id: "s4", piece: "notify", slots: { how: "برنّة" }, doer: SITE, desc: "كم طلب انبعت بهالجولة." },
  ],
  undefined: ["معيار اختيار الطلبات اللي بتنبعت", "لمين بتنبعت الطلبات وعلى أي تطبيق", "باب بالـOMS بيعرض «الجاهزة على خط المسير» (الباب الحالي ما بيعرضها، فالقراءة عند Claude)"],
};
