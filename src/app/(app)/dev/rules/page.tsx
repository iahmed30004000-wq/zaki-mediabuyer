import { notFound } from "next/navigation";
import { SentenceRules } from "@/components/settings/sentence-rules";
import { starterCatalog } from "@/core/pieces";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import type { RuleView } from "@/server/sentence-rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "عيّنة القواعد" };

const R = (id: string, kind: string, segs: [string, string][], over: Partial<RuleView> = {}): RuleView => ({ id, key: null, kind, segs: segs.map(([slot, value]) => ({ slot, value })), then: null, scope: "all", enabled: true, order: 0, source: "ui", ...over });

/** EXAMPLES for looking at the shapes — these rules are invented, not the owner's. */
const SAMPLE: RuleView[] = [
  R("r1", "ban", [["kind", "الرسائل والمنشورات"], ["field", "فيه"], ["value", "كلمة ممنوعة"]], { then: "ارفضه وكمّل" }),
  R("r2", "once", [["what", "نفس الفيديو"], ["period", "أسبوع"]], { then: "نبّهني بس" }),
  R("r3", "must", [["target", "كل رسالة"], ["how", "يخلص مع"], ["value", "شكراً"]]),
  R("r4", "time", [["what", "الرسائل للفريق"], ["window", "10:00-22:00"]], { then: "أجّله للوقت المسموح", scope: "sample-task" }),
  R("r5", "appr", [["what", "أي حذف نهائي"]], { enabled: false }),
  R("r6", "halt", [["what", "فشلت 3 قطع ورا بعض"]], { then: "وقّف وارجع لـClaude" }),
];

/** The sentence rules over an invented sample, for looking at them on a phone. The owner only; the rules here change nothing. */
export default async function RulesSamplePage() {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-warn p-3 text-base font-semibold text-warn">عيّنة للشكل فقط — القواعد هون مخترعة وما بتتحفظ.</p>
      <SentenceRules initial={SAMPLE} catalog={starterCatalog()} tasks={[{ key: "sample-task", name: "مهمة عيّنة" }]} canEdit />
    </div>
  );
}
