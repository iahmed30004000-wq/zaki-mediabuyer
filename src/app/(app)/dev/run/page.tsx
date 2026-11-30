import { notFound } from "next/navigation";
import { PieceChainView } from "@/components/tasks/piece-chain-view";
import { DryList } from "@/components/tasks/try-chain";
import type { PieceState } from "@/components/ui/piece";
import type { DryStep } from "@/core/piece-run";
import { starterCatalog } from "@/core/pieces";
import { can } from "@/core/roles";
import type { WfGraph } from "@/core/workflow";
import { currentCaller, requirePage } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "عيّنة التشغيل" };

const N = (id: string, piece: string, label: string, slots: Record<string, string>, who?: [string, string]) => ({ id, type: "step" as const, label, permission: "green" as const, piece, slots, ...(who ? { executor: who[0] as "agent", assignee: who[1] } : {}) });

/** EXAMPLE of a run that is going: invented pieces, states and results — for looking at the live chain and the dry run on a phone. */
const GRAPH = {
  nodes: [
    { id: "start", type: "trigger" as const, label: "كل يوم 9:30", permission: "green" as const },
    N("a", "read", "اقرا من الشيت", { sys: "sheets", obj: "ورقة العيّنة" }, ["agent", "claude"]),
    N("b", "calc", "احسب الطلبات", { metric: "ordersIn" }, ["system", "site"]),
    N("b2", "compare", "قارن مع مبارح", { with: "مبارح" }, ["system", "site"]),
    N("c", "write", "اكتب رسالة", { kind: "رسالة" }, ["agent", "gem"]),
    N("d", "notify", "نبّهني برنّة", { how: "برنّة" }, ["system", "site"]),
  ],
  edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "b2" }, { from: "b2", to: "c" }, { from: "c", to: "d" }],
} as unknown as WfGraph;

const STATES: Record<string, PieceState> = { a: "done", b: "done", b2: "done", c: "running", d: "resting" };
const RESULTS = { a: "قرينا 42 صف", b: "الطلبات الداخلة اليوم: 118", b2: "118 مقابل 100 مبارح (+18٪)" };

const DRY: DryStep[] = [
  { id: "start", line: "كل يوم 9:30", who: null, how: "trigger", from: null, link: null, rules: [], missing: [] },
  { id: "a", line: "اقرا من الشيت: ورقة العيّنة", who: "Claude", how: "handoff", from: "الشيت", link: "cut", rules: [], missing: ["Claude مقطوع عن الشيت — كمّلها بإيدك أو أعد الوصل"] },
  { id: "b", line: "احسب الطلبات الداخلة", who: "الموقع", how: "site", from: null, link: null, rules: [], missing: [] },
  { id: "b2", line: "قارن مع مبارح", who: "الموقع", how: "site", from: null, link: null, rules: [], missing: [] },
  { id: "b3", line: "اختار أقوى 5 حسب التقييم", who: "الموقع", how: "site", from: null, link: null, rules: [], missing: [] },
  { id: "c", line: "اكتب رسالة", who: "Gem", how: "handoff", from: null, link: null, rules: ["ممنوع الرسائل اللي فيها كلمة ممنوعة"], missing: [] },
  { id: "d", line: "نبّهني برنّة", who: "الموقع", how: "site", from: null, link: null, rules: [], missing: [] },
];

export default async function RunSamplePage() {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-warn p-3 text-base font-semibold text-warn">عيّنة للشكل فقط — القطع والنتائج هون مخترعة.</p>
      <PieceChainView graph={GRAPH} jobKey="sample" catalog={starterCatalog()} states={STATES} results={RESULTS} triggerLabel="كل يوم 9:30" />
      <h2 className="font-display text-lg font-extrabold">جرّبها</h2>
      <DryList out={{ steps: DRY, ready: false }} />
    </div>
  );
}
