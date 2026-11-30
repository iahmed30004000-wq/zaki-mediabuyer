import { notFound } from "next/navigation";
import { Office } from "@/components/tasks/office";
import { buildOffice, type OfficeActor, type OfficeInput } from "@/core/office";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "عيّنة المكتب" };

const NOW = new Date();
const min = (m: number) => new Date(NOW.getTime() - m * 60_000);
const actor = (key: string, name: string, over: Partial<OfficeActor> = {}): OfficeActor => ({ key, name, kind: "agent", team: null, active: true, thinks: true, preset: null, lastSeenAt: min(2), deskOrder: null, ...over });

/** EXAMPLES for looking at the shapes — not one of these is a real person, agent or task. */
function sample(big: boolean): OfficeInput {
  const agents = [actor("a1", "وكيل أ"), actor("a2", "وكيل ب"), actor("a3", "وكيل ج"), actor("a4", "وكيل د", { active: false }), actor("a5", "وكيل هـ", { lastSeenAt: min(180) })];
  const people = [actor("p1", "موظفة 1", { kind: "person", team: "confirm", thinks: false, lastSeenAt: null }), actor("p2", "موظف 2", { kind: "person", team: "confirm", thinks: false, lastSeenAt: null }), actor("p3", "موظف 3", { kind: "person", team: "ads", thinks: false, lastSeenAt: null }), actor("owner", "المالك", { kind: "person", thinks: false, lastSeenAt: null })];
  const more = big
    ? [...Array.from({ length: 6 }, (_, i) => actor(`x${i}`, `وكيل إضافي ${i + 1}`, { lastSeenAt: min(500) })), ...Array.from({ length: 4 }, (_, i) => actor(`y${i}`, `موظف شحن ${i + 1}`, { kind: "person", team: "shipping", thinks: false, lastSeenAt: null }))]
    : [];
  const graph = { nodes: [{ id: "start", type: "trigger" as const, label: "t" }, { id: "s1", type: "step" as const, label: "اقرا الطلبات من نظام الطلبات", piece: "read", assignee: "a1", executor: "agent" as const }, { id: "s2", type: "step" as const, label: "اكتب تقرير قصير", piece: "write", assignee: "a2", executor: "agent" as const }, { id: "s3", type: "approval" as const, label: "استنّى موافقتي على النشر", piece: "approve", assignee: "a3", executor: "agent" as const }], edges: [] };
  return {
    now: NOW,
    actors: [...agents, ...people, ...more],
    systems: { sheets: "الشيت", chat: "المحادثة" },
    reach: [{ actorKey: "a2", system: "sheets", state: "cut", note: "الجلسة انتهت", checkedAt: min(10) }, { actorKey: "a5", system: "chat", state: "cut", note: null, checkedAt: null }, { actorKey: "a1", system: "chat", state: "ok", note: null, checkedAt: min(1) }],
    runs: [{ id: "r1", workflowId: "j1", status: "waiting", startedAt: min(4), nodeStates: { s1: { status: "running", at: "x" }, s2: { status: "running", at: "x" }, s3: { status: "approval", at: "x" } } }],
    jobs: [{ id: "j1", key: "sample-job", name: "مهمة عيّنة", assigneeKey: "a1", graph }],
    approvals: [],
    requests: [],
    taskAssignees: ["p1", "p1", "p3"],
    carried: [{ key: "sample-job", name: "مهمة عيّنة", assigneeKey: "a1" }],
  };
}

/** The office drawn from an invented sample (`?big=1` for more than twelve desks): for looking at it on a phone in every state. The owner only. */
export default async function OfficeSamplePage({ searchParams: sp }: { searchParams: Promise<{ big?: string }> }) {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  const { big } = await sp;
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-warn p-3 text-base font-semibold text-warn">عيّنة للشكل فقط — كل الأسماء والأرقام هون مخترعة، مش من المكتب الحقيقي.</p>
      <Office initial={buildOffice(sample(big === "1"))} canEdit live={false} />
    </div>
  );
}
