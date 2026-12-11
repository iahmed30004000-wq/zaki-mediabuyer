import { notFound } from "next/navigation";
import { InboxCard } from "@/components/inbox/inbox-card";
import { LiveRefresh } from "@/components/tasks/live";
import { ReportView } from "@/components/tasks/report-view";
import { ResultCards } from "@/components/tasks/result-cards";
import { TaskChain } from "@/components/tasks/task-chain";
import type { PieceState } from "@/components/ui/piece";
import { ReassignControl, RunButtons } from "@/components/tasks/run-buttons";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink } from "@/components/ui/button-link";
import { JobNumber } from "@/components/ui/job-number";
import { RunSteps } from "@/components/ui/run-steps";
import { pieceDef } from "@/core/pieces";
import { SectionTitle } from "@/components/ui/section-title";
import { StateWord } from "@/components/ui/state-word";
import { timeOf } from "@/core/day";
import { fromApproval } from "@/core/inbox";
import { can } from "@/core/roles";
import { loadRunPage } from "@/lib/tasks-view";
import { currentCaller, requirePage } from "@/server/auth";
import { loadDirectory } from "@/server/directory";
import { loadPieceCatalog } from "@/server/lego";

export const dynamic = "force-dynamic";
export const metadata = { title: "تشغيل" };

/**
 * المهام ← مهمة ← تشغيل: the big rope — a lamp for every step as the run stored it, with the number, the title, the note, «من 00:35 لـ 00:37 (دقيقتين)» and the error in plain words. The decision that
 * waits on a step is drawn inside that step. When the agent only logged the end, a line says so above the rope (the steps are then drawn without a halo: they were inferred, not seen).
 * The buttons are the ones of the state. The report, the numbers and the links come below.
 */
export default async function TaskRunPage({ params: paramsP }: { params: Promise<{ key: string; id: string }> }) {
  await requirePage("work.view");
  const params = await paramsP;
  const key = decodeURIComponent(params.key);
  const id = decodeURIComponent(params.id);
  const [me, directory] = await Promise.all([currentCaller(), loadDirectory().catch(() => [])]);
  // the least role when nobody is known: the result and the decisions are read by role, as on the results screen
  const data = await loadRunPage(key, id, me?.role ?? "MEMBER");
  if (!data) notFound();
  const { job, run } = data;
  const canControl = !!me && !me.demo && can(me.role, "work.control");
  const approvals = new Map(data.approvals.map((a) => [a.nodeId, a]));
  const rows = data.steps.map((s) => {
    const a = s.approvalId ? approvals.get(s.id) : null;
    const icon = pieceDef(job.graph.nodes.find((n) => n.id === s.id)?.piece)?.icon ?? null;
    return {
      id: s.id,
      icon,
      lamp: s.lamp,
      ...(s.inferred ? { inferred: true } : {}),
      ...(s.unconfirmed ? { unconfirmed: true } : {}),
      ...(s.noProof ? { noProof: true } : {}),
      proof: s.proof,
      n: s.n,
      title: s.title,
      note: s.note,
      time: s.time,
      error: s.error,
      action: a ? <InboxCard item={fromApproval({ ...a, analysis: a.analysis as { text?: string } | null })} compact /> : undefined,
    };
  });
  // LEGO · L9: a run of pieces lights up as one chain — each piece with its state and the one line it left; the rope below keeps the decisions in place
  const hasPieces = job.graph.nodes.some((n) => !!n.piece) && data.steps.every((s) => !s.removed);
  const catalog = hasPieces ? await loadPieceCatalog() : null;
  const LAMP: Partial<Record<string, PieceState>> = { done: "done", run: "running", wait: "waiting", fail: "stopped", missed: "stopped" };
  const states: Record<string, PieceState> = {};
  const results: Record<string, string> = {};
  for (const s of data.steps) {
    const p = LAMP[s.lamp];
    if (p) states[s.id] = p;
    const line = s.error ?? s.note;
    if (line && (p === "done" || p === "stopped")) results[s.id] = line;
  }
  const agents = directory.filter((d) => d.active).map((d) => ({ key: d.key, label: d.name }));
  const canHand = canControl && (run.status === "queued" || run.status === "waiting" || run.status === "running");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {data.live ? <LiveRefresh runId={run.id} /> : null}
      <BackLink href={`/tasks/${encodeURIComponent(job.key)}`}>{job.name}</BackLink>

      <header className="space-y-3 rounded-2xl border border-border bg-surface-1 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <JobNumber n={job.number} />
          <h2 className="min-w-0 flex-1 font-display text-lg font-extrabold text-fg">{job.name}</h2>
          <StateWord state={data.state} who={data.who} />
        </div>
        <p className="text-base text-fg-muted">
          {data.who} · من <time dir="ltr">{timeOf(run.startedAt)}</time>
          {data.duration ? ` (${data.duration})` : ""}
        </p>
      </header>

      {catalog ? <TaskChain graph={job.graph} jobKey={job.key} catalog={catalog} states={states} results={results} owner={false} triggerLabel={job.scheduleText ?? job.schedule ?? ""} /> : null}

      <section className="space-y-3 rounded-2xl border border-border bg-surface-1 p-4" data-tour="rope">
        {data.inferred ? <p className="rounded-xl bg-surface-2 px-3 py-2 text-base text-fg">{data.who} سجّل النهاية بس، بلا تفاصيل الخطوات.</p> : null}
        <p className="text-base font-semibold text-fg">{data.sentence}</p>
        {rows.length ? <RunSteps steps={rows} label={data.sentence} /> : <p className="text-base text-fg-muted">هالمهمة ما إلها خطوات مرسومة.</p>}
        <RunButtons jobKey={job.key} runId={run.id} actions={data.actions.filter((a) => a.key !== "open")} canControl={canControl} />
        {canHand ? <ReassignControl jobKey={job.key} runId={run.id} options={agents} /> : null}
      </section>

      {data.resultHidden || (data.live && !run.report && !run.metrics && !run.artifacts.length && !run.summary && !data.cards.length) ? null : (
        <section className="space-y-3">
          <SectionTitle>النتيجة</SectionTitle>
          {run.summary ? <p className="text-base font-semibold leading-7 text-fg">{run.summary}</p> : null}
          {/* D239: a result that came as cards is cards, not one paragraph; the full report waits behind one tap (08 §6) */}
          {data.cards.length ? <ResultCards cards={data.cards} /> : null}
          {data.cards.length && run.report ? (
            <details className="rounded-xl border border-border bg-surface-1 px-4 py-3">
              <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">التقرير الكامل</summary>
              <div className="mt-3">
                <ReportView text={run.report} metrics={null} artifacts={[]} />
              </div>
            </details>
          ) : null}
          {/* a run that has not ended has not been posted yet: the page does not claim it was not (D238) */}
          <ReportView text={data.cards.length ? null : run.report} metrics={run.metrics} artifacts={run.artifacts} telegramUrl={data.live ? undefined : data.telegramUrl} />
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {data.resultHidden ? null : (
          <ButtonLink href={`/print/report/${encodeURIComponent(`run:${run.id}`)}`} variant="secondary" size="sm" target="_blank">
            نسخة للطباعة
          </ButtonLink>
        )}
        <ButtonLink href={`/tasks/${encodeURIComponent(job.key)}`} variant="ghost" size="sm">
          صفحة المهمة
        </ButtonLink>
      </div>
    </div>
  );
}
