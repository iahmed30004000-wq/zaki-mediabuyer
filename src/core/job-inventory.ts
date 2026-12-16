/**
 * WHO REALLY CARRIES OUT EACH STEP, JOB BY JOB (T4 · D146) — pure. The same plan a real run uses (`planWorkflow`) read as an inventory: for every step, who executes it (the site · Claude · Muse · another agent · a person · the owner's yes), whether
 * the site does it itself or only shows it (a step that is words for an agent is «معروضة بس»: the site cannot run it), and what is missing for the site to run it (a key, a permission, an adapter). One line per job says where it stands.
 * Nothing here reads a database or the network.
 */
import type { PlanStep } from "./step-exec";
import { isMissingText } from "./connected";

export type DoerClass = "site" | "claude" | "muse" | "agent" | "person" | "owner";
export type HowStep = "site_read" | "site_write" | "site_old" | "queue" | "approval" | "display_only";

export interface InvStep {
  id: string;
  label: string;
  doer: DoerClass;
  /** the name to say */
  doerName: string;
  how: HowStep;
  /** the site itself executes it (a read it does, a write it does with its key and the owner's yes) */
  fromSite: boolean;
  /** what is missing for the site to run it, in the owner's words («ناقص مفتاح …» · «الصلاحية مش خضراء» · «الموقع لسا ما بينفّذها»); null when nothing is */
  missing: string | null;
}

/** The pieces whose adapter only reads (src/server/try-run.ts keeps the same list for the try-run). */
const READERS = new Set(["calc", "compare", "dedupe", "top", "count", "split", "name", "filter", "match", "read", "watch"]);

const classOf = (assignee: string | undefined, mode: PlanStep["mode"], node: PlanStep["node"]): DoerClass => {
  if (mode === "site") return "site";
  if (node.type === "approval" || node.piece === "approve") return "owner";
  const a = assignee ?? node.assignee ?? "claude";
  return a === "claude" ? "claude" : a === "muse" ? "muse" : a === "owner" || node.executor === "person" ? "person" : "agent";
};

export function inventoryOf(plan: readonly PlanStep[], names: (key: string) => string): InvStep[] {
  return plan.map((s): InvStep => {
    const doer = classOf(s.assignee, s.mode, s.node);
    const base = { id: s.node.id, label: s.node.label.slice(0, 160), doer };
    if (s.mode === "site") {
      const write = s.adapter ? !READERS.has(s.adapter) : true;
      return { ...base, doerName: "الموقع", how: s.adapter ? (write ? "site_write" : "site_read") : "site_old", fromSite: true, missing: null };
    }
    const missing = isMissingText(s.reason) || /الصلاحية مش خضراء|الموقع لسا ما بينفّذ/.test(s.reason ?? "") ? s.reason! : null;
    if (doer === "owner" || s.confirm) return { ...base, doerName: "المالك", how: "approval", fromSite: false, missing };
    const who = s.assignee ? names(s.assignee) : doer === "claude" ? "Claude" : "—";
    // a step for an agent or a person is words the site hands over: it displays it and waits for the return
    return { ...base, doerName: who, how: missing && !isMissingText(s.reason) ? "display_only" : "queue", fromSite: false, missing };
  });
}

export type JobExecutes = "site" | "mixed" | "agent" | "no_steps";

export interface InvJob {
  key: string;
  number: number | null;
  name: string;
  enabled: boolean;
  mode: "viewer" | "confirm" | "executor";
  /** who the job is for */
  assignee: string;
  /** a draft: every step is «ناقص» */
  draft: boolean;
  executes: JobExecutes;
  steps: InvStep[];
  /** the one line that says where the job stands */
  line: string;
}

export function jobLine(executes: JobExecutes, steps: readonly InvStep[], mode: "viewer" | "confirm" | "executor", draft: boolean): string {
  if (draft) return "مسوّدة: خطواتها «ناقص» — ما حدا عرّفها";
  if (executes === "no_steps") return "ما إلها خطوات — بتنعرض بس، والوكيل بينفّذها من تعليماته ويسجّل تشغيلاته";
  const site = steps.filter((s) => s.fromSite).length;
  const miss = steps.filter((s) => s.missing).length;
  const where = executes === "site" ? "كلها بينفّذها الموقع" : executes === "mixed" ? `${site} من ${steps.length} بينفّذها الموقع والباقي لوكيل أو شخص` : "الوكيل بينفّذها والموقع بيعرضها ويسجّل";
  const tail = miss ? ` · ناقص: ${miss === 1 ? "شي وحد" : `${miss} أشياء`} يمنع الموقع` : "";
  return `${where}${tail}${mode === "viewer" ? " — الوضع «عارض»" : mode === "confirm" ? " — الوضع «منفّذ بزر تأكيد»" : " — الوضع «منفّذ»"}`;
}

export function executesOf(steps: readonly InvStep[]): JobExecutes {
  if (!steps.length) return "no_steps";
  const site = steps.filter((s) => s.fromSite).length;
  return site === steps.length ? "site" : site === 0 ? "agent" : "mixed";
}
