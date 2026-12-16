/**
 * «جرّب» — THE TRY-RUN OF A JOB (T4 · D145). It walks the job's steps in running order with the SAME plan a real run would use, and for each step:
 *   · a READ the site does by itself (read orders, a sheet or an allowed address; count, compare, filter…) is really done, with the key saved on the site — it passes, fails, or says «ناقص مفتاح …»;
 *   · every WRITE (a publish, a message, a notice, a row, a file, an ad paused or scaled, a call to n8n) is only SHOWN: «هاد اللي كان رح ينعمل» — it is never called;
 *   · a step for Claude, Muse or a person is shown as «كان رح ينزل بطابور …» — nothing is queued;
 *   · a step that needs the owner's yes is shown as stopping there.
 * It is not a run: no run row, no counter, no notice, no log line. What is kept is the report on the job itself (`tryReport`) — and that it passed, for which version of the steps (`tryOk`, `tryVersion`): the one thing that lets the job become an executor.
 * Nothing outbound is possible by construction: only the adapters of `TRY_READ` are ever called, and the network they use is the one handed in (`deps`).
 */
import type { Prisma } from "@prisma/client";
import { planWorkflow, type PlanStep } from "@/core/step-exec";
import { missingKeyStop, shortResult } from "@/core/piece-run";
import { isMissingText } from "@/core/connected";
import { GraphSchema } from "@/core/workflow";
import { modeOf, tryPassed, trySummary, type TryStep } from "@/core/job-mode";
import type { Bag } from "@/core/run-bag";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadJob } from "./job-map";
import { ADAPTERS, adapterMissing, adapterSupports, type AdapterDef } from "./piece-adapters";
import { ExecRefused, loadDoerContext, realDeps, type ExecDeps } from "./step-exec";
import { UnknownJob } from "./workflows";

/** The adapters that only READ (or work on what an earlier read left): the only ones a try-run ever calls. Everything else the site can do is a write. */
export const TRY_READ: ReadonlySet<string> = new Set(["calc", "compare", "dedupe", "top", "count", "split", "name", "filter", "match", "read", "watch"]);

export interface TryDeps {
  /** the network and clock the real reads use (a test hands in its own: nothing real) */
  exec: Pick<ExecDeps, "fetch" | "resolve" | "cfg" | "now">;
  adapters: Readonly<Record<string, Pick<AdapterDef, "run">>>;
}
export const realTryDeps = (): TryDeps => ({ exec: realDeps(), adapters: ADAPTERS });

export interface TryResult {
  version: number;
  ok: boolean;
  summary: string;
  steps: TryStep[];
  at: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** What a stop says in the report: the site's own sentence («ناقص مفتاح: X — حطّه من الربط ← Y» or «ناقص: Z — اكتبه بالخطوة») word for word; the old words are put in the same form. */
const stopWords = (why: string) => (isMissingText(why) && /^ناقص(?: مفتاح)?:/.test(why) ? why : missingKeyStop(why.replace(/^ناقص مفتاح\s*/, "")));

export async function tryJob(key: string, actor: Actor, d: TryDeps = realTryDeps()): Promise<TryResult> {
  const wf = await loadJob(key);
  if (!wf || wf.archivedAt) throw new UnknownJob((await db.workflow.findMany({ where: { archivedAt: null }, select: { key: true }, orderBy: { key: "asc" } })).map((w) => w.key));
  if (wf.permission === "black") throw new ExecRefused("هالمهمة سودا — ممنوعة على الوكلاء وعلى الموقع", 403);
  const graph = GraphSchema.parse(wf.graph);
  const { doers, names } = await loadDoerContext();
  const plan = planWorkflow(graph, d.exec.cfg, { adapters: adapterSupports, missing: adapterMissing, doers, jobAssignee: wf.assigneeKey, names, ...(modeOf(wf.mode) === "confirm" ? { confirm: { approved: new Set<string>() } } : {}) });
  const now = d.exec.now();
  const steps: TryStep[] = [];
  let bag: Bag = {};
  let prev: string | null = null;
  // a step that hands over stops the real run there; the steps after it are listed, not reached
  let handedOver: string | null = null;

  for (const s of plan as PlanStep[]) {
    const base = { id: s.node.id, label: clip(s.node.label, 160) };
    const who = s.assignee ? names(s.assignee) : s.mode === "site" ? "الموقع" : names(wf.assigneeKey ?? "claude");
    if (handedOver) {
      steps.push({ ...base, kind: "after", note: `بعد ما يرجع «${handedOver}»`, doer: who });
      continue;
    }
    if (s.mode === "handoff") {
      if (isMissingText(s.reason)) {
        steps.push({ ...base, kind: "missing", note: stopWords(s.reason!), doer: "الموقع" });
        continue;
      }
      const approval = s.node.type === "approval" || s.node.piece === "approve" || s.confirm === true;
      steps.push({ ...base, kind: approval ? "approval" : "queue", note: s.confirm ? "جاهزة للتنفيذ: بتوقف هون لحد ما تضغط تأكيد، وبعدها الموقع بينفّذها بنفسو" : approval ? "بتوقف هون لحد ما تقرر (موافقة أو رفض أو تأجيل)" : `كان رح يروح لـ${who}${s.reason ? `: ${clip(s.reason, 140)}` : ""} — ما انبعت شي`, doer: who });
      handedOver = s.node.label;
      continue;
    }
    // the site's own step
    const adapter = s.adapter;
    if (adapter && TRY_READ.has(adapter)) {
      const run = d.adapters[adapter]?.run;
      if (!run) {
        steps.push({ ...base, kind: "failed", note: "الموقع ما بينفّذ هاي القطعة", doer: "الموقع" });
        continue;
      }
      try {
        const r = await run({ workflow: wf.key, workflowId: wf.id, workflowName: wf.name, runRef: `try-${now.getTime()}`, node: s.node as never, prev, bag, now, deps: { fetch: d.exec.fetch, resolve: d.exec.resolve, cfg: d.exec.cfg } });
        if (r.ok) {
          bag = r.bag ?? bag;
          prev = shortResult(r.note) ?? prev;
          steps.push({ ...base, kind: "read", note: clip(shortResult(r.note) ?? "تمّت", 300), doer: "الموقع" });
        } else if (isMissingText(r.error)) {
          steps.push({ ...base, kind: "missing", note: stopWords(r.error), doer: "الموقع" });
        } else {
          steps.push({ ...base, kind: "failed", note: clip(r.error, 300), doer: "الموقع" });
        }
      } catch {
        steps.push({ ...base, kind: "failed", note: "القراءة فشلت من الموقع", doer: "الموقع" });
      }
      continue;
    }
    // a write — shown, never done
    steps.push({ ...base, kind: "would", note: `هاد اللي كان رح ينعمل: ${clip(s.node.label, 200)}`, doer: "الموقع" });
  }

  const ok = tryPassed(steps);
  const result: TryResult = { version: wf.version, ok, summary: trySummary(steps), steps, at: now.toISOString() };
  await db.workflow.update({ where: { id: wf.id }, data: { tryAt: now, tryOk: ok, tryVersion: wf.version, tryReport: steps as unknown as Prisma.InputJsonValue } });
  await audit(actor, "workflow.try", { type: "workflow", id: wf.key }, { after: { ok, version: wf.version, steps: steps.length } });
  return result;
}
