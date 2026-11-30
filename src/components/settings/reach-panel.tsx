import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { REACH_WAYS } from "@/core/pieces";
import { db } from "@/server/db";

interface Row {
  id: string;
  actor: string;
  system: string;
  state: string;
  way: string | null;
  note: string | null;
  checkedAt: Date | null;
  updatedBy: string | null;
}

const STATE: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { ok: { label: "ok — بيوصل", tone: "ok" }, limited: { label: "limited — بحدود", tone: "warn" }, cut: { label: "cut — مقطوع", tone: "danger" } };

const when = (d: Date | null) => (d ? new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d) : "—");

const COLUMNS: Column<Row>[] = [
  { key: "actor", header: "الوكيل", cell: (r) => <b className="font-semibold">{r.actor}</b> },
  { key: "system", header: "النظام", cell: (r) => r.system },
  { key: "state", header: "الحالة", cell: (r) => <Pill tone={STATE[r.state]?.tone ?? "warn"}>{STATE[r.state]?.label ?? r.state}</Pill> },
  { key: "way", header: "طريقة الوصول", hideOnMobile: true, cell: (r) => REACH_WAYS.find((w) => w.key === r.way)?.name ?? "—" },
  { key: "note", header: "ملاحظة", cell: (r) => r.note ?? "—" },
  { key: "checked", header: "آخر فحص", hideOnMobile: true, cell: (r) => (r.checkedAt ? `${when(r.checkedAt)}${r.updatedBy ? ` · ${r.updatedBy}` : ""}` : "—") },
];

/**
 * «وصلات الوكلاء» (docs/lego/SPEC.md · L6), the advanced face of what the office shows as a red plug: for every agent and every system it reported on, the state (ok · limited · cut), the way its work reaches it
 * (tools · push · browser), its note and when it was last checked and by whom. Read only — the table is kept true by the agents themselves (`report_reach`) and by the planner (`push_directory`), never by guess.
 */
export async function ReachPanel() {
  const [reach, actors, systems] = await Promise.all([db.actorReach.findMany({ orderBy: [{ actorKey: "asc" }, { system: "asc" }] }), db.actor.findMany({ select: { key: true, name: true } }), db.systemRow.findMany({ select: { key: true, name: true } })]);
  const actorName = new Map(actors.map((a) => [a.key, a.name]));
  const systemName = new Map(systems.map((s) => [s.key, s.name]));
  const rows: Row[] = reach.map((r) => ({ id: r.id, actor: actorName.get(r.actorKey) ?? r.actorKey, system: systemName.get(r.system) ?? r.system, state: r.state, way: r.way, note: r.note, checkedAt: r.checkedAt, updatedBy: r.updatedBy }));
  const cut = rows.filter((r) => r.state === "cut").length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">كل وكيل بيقول لحاله وين بيوصل (`report_reach`)، والمخطّط بيحمّلها بـ `push_directory`. هاي القائمة بتظهر على المكتب كقابس أحمر عند المقطوع، وبتحدّد مين بياخد القطعة. {cut ? `${cut} وصلة مقطوعة هلق.` : ""}</p>
      <DataTable label="وصلات الوكلاء" columns={COLUMNS} rows={rows} rowKey={(r) => r.id} empty={<EmptyState title="ما في وصلات مسجّلة" hint="لما وكيل يقول وين بيوصل (أو المخطّط يحمّلها) بتظهر هون." />} />
    </div>
  );
}
