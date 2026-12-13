/**
 * DEV-ONLY (the parity harness, `/dev/parity/tasks-views`). One working day (13:20 Amman) of ten tasks as the site stores them — jobs with a schedule and the runs that answered it — handed to the REAL adapter (`mapTasks`), so the views
 * (timeline · doer · board · list) are drawn from exactly what the production page draws them from: finished, going, waiting for the owner, stopped with a request for Claude open, missed, still to come, switched off, with no moment today.
 */
import { draftGraph, pieceStep } from "@/core/job-draft";
import type { Doer } from "@/core/pieces";
import type { ViewJob, ViewRun } from "@/core/tasks-view";
import type { NodeStates, WfGraph } from "@/core/workflow";
import { mapTasks, type TasksAdapterInput } from "../adapter-tasks";
import type { TasksMapped } from "../tasks/types";
import { builderInput } from "./builder";

/** 13:20 in Amman (UTC+3), a Monday. */
export const VIEWS_NOW = "2026-11-30T10:20:00.000Z";
const claude: Doer = { key: "claude", kind: "agent" };
const site: Doer = { key: "site", kind: "site" };
const muse: Doer = { key: "muse", kind: "agent" };
/** `h:mm` Amman today → ISO */
const at = (h: number, m = 0): string => new Date(Date.UTC(2026, 10, 30, h - 3, m)).toISOString();

const graph = (label: string, steps: ReturnType<typeof pieceStep>[]): WfGraph => draftGraph(steps, { executor: "agent", triggerLabel: label }) as WfGraph;
const read = (d: Doer) => pieceStep("read", { slots: { sys: "adsmanager", what: "الصرف والطلبات" }, doer: d });
const calc = (d: Doer) => pieceStep("calc", { slots: { metric: "costPerOrder" }, doer: d });
const post = (d: Doer) => pieceStep("post", { slots: { sys: "workspace", what: "📊 الإعلانات" }, doer: d });
const ask = () => pieceStep("approve", { slots: { text: "ميزانية الأسبوع" } });

interface Spec {
  key: string;
  name: string;
  schedule: string | null;
  text: string;
  kind?: ViewJob["kind"];
  enabled?: boolean;
  assignee?: string;
  steps: ReturnType<typeof pieceStep>[];
}
const SPECS: Spec[] = [
  { key: "night", name: "جولة الليل للحملات", schedule: "35 0 * * *", text: "كل يوم، 00:35", steps: [read(claude), calc(site), post(site)] },
  { key: "morning", name: "تقرير الصبح", schedule: "0 8 * * *", text: "كل يوم، 08:00", steps: [read(claude), calc(site), post(site)] },
  { key: "stock", name: "فحص المخزون", schedule: "0 6-22/4 * * *", text: "كل 4 ساعات", steps: [read(site), calc(site)] },
  { key: "orders", name: "مراجعة طلبات اليوم", schedule: "30 11,15,19 * * *", text: "3 مرات باليوم", steps: [read(muse), calc(site), post(site)] },
  { key: "report", name: "تقرير الإعلانات", schedule: "0 13 * * *", text: "كل يوم، 13:00", steps: [read(claude), calc(site), post(site)] },
  { key: "refund", name: "متابعة المرتجعات", schedule: "0 9 * * *", text: "كل يوم، 09:00", assignee: "claude", steps: [read(claude), calc(claude), post(site)] },
  { key: "budget", name: "موافقة ميزانية الأسبوع", schedule: "0 12 * * *", text: "كل يوم، 12:00", steps: [read(claude), ask(), post(site)] },
  { key: "sheet", name: "تنظيف الشيت", schedule: "0 10 * * *", text: "كل يوم، 10:00", enabled: false, steps: [read(site), post(site)] },
  { key: "weekly", name: "ملخص الأسبوع", schedule: "0 18 * * 5", text: "كل جمعة، 18:00", steps: [read(muse), calc(site), post(muse)] },
  { key: "team", name: "حدّث أرقام الفريق", schedule: null, kind: "manual", text: "بكبسة مني", steps: [read(site), post(site)] },
];

const jobOf = (s: Spec, i: number): ViewJob => ({ key: s.key, number: i + 1, name: s.name, domain: "ads", kind: s.kind ?? "recurring", schedule: s.schedule, scheduleText: s.text, runsAt: null, endsAt: null, enabled: s.enabled ?? true, graceMin: 15, assigneeKey: s.assignee ?? "claude", graph: graph(s.text, s.steps) });

type How = "done" | "running" | "failed" | "approval";
function runOf(job: ViewJob, slot: [number, number], how: How, summary: string | null = null): ViewRun {
  const ids = job.graph.nodes.filter((n) => n.type !== "trigger").map((n) => n.id);
  const when = at(slot[0], slot[1]);
  const mark = (i: number): "done" | "running" | "failed" | "approval" | "waiting" => {
    if (how === "done") return "done";
    const cut = how === "approval" ? ids.findIndex((id) => job.graph.nodes.find((n) => n.id === id)?.piece === "approve") : 1;
    return i < cut ? "done" : i === cut ? how : "waiting";
  };
  const states: NodeStates = Object.fromEntries(ids.map((id, i) => [id, { status: mark(i), at: when }]));
  return {
    id: `run-${job.key}-${slot[0]}`,
    jobKey: job.key,
    status: how === "done" ? "ok" : how === "running" ? "running" : how === "failed" ? "failed" : "waiting",
    trigger: "schedule",
    scheduledFor: when,
    startedAt: when,
    heartbeatAt: how === "running" ? at(13, 18) : null,
    finishedAt: how === "done" || how === "failed" ? at(slot[0], slot[1] + 3) : null,
    endReason: null,
    summary,
    doneBy: null,
    nodeStates: states,
    assignee: how === "failed" ? "claude" : null,
  };
}

export function viewsInput(): TasksAdapterInput {
  const base = builderInput();
  const jobs = SPECS.map(jobOf);
  const j = (k: string) => jobs.find((x) => x.key === k)!;
  const runs: ViewRun[] = [
    runOf(j("morning"), [8, 0], "done", "الصرف 412$، 61 طلب، التكلفة 6.7$ للطلب"),
    runOf(j("stock"), [6, 0], "done", "كل الأصناف فوق الحد"),
    // v7 · 1-A: «فاتت» is the clock's own row — the 10:00 moment of the stock check is one it wrote
    { ...runOf(j("stock"), [10, 0], "done"), id: "run-stock-missed", status: "missed", endReason: "missed", summary: "فاتت: ما وصل أي تسجيل", finishedAt: at(10, 15), nodeStates: {} },
    runOf(j("orders"), [11, 30], "done", "58 طلب انراجعوا"),
    runOf(j("report"), [13, 0], "running"),
    runOf(j("refund"), [9, 0], "failed", "وقفت عند قراءة المرتجعات"),
    runOf(j("budget"), [12, 0], "approval"),
  ];
  return { ...base, jobs, runs, at: new Date(VIEWS_NOW) };
}

/** What the views draw: the real adapter's output for the day above. */
export const fixtureTasksViews = (): TasksMapped => mapTasks(viewsInput());
