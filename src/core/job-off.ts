/**
 * WHY IS THIS JOB OFF, AND WHO TURNED IT OFF? (T4 · D138) — pure. The answer is in the audit log, which has always written who switched a job off (`workflow.update`), who decided
 * «ألغيها / ادمجها» on the decision sheet (`work.decision`), who closed it by leaving it out of the agent's list (`workflow.push_jobs` with `replace`) and when the site closed it by itself
 * (`workflow.finished`). Here those rows become ONE plain sentence for the task's page, so the owner never has to go and dig: «طفّيتها إنت يوم 5/11» or «طفّاها Claude (طلعت من جدولته)».
 * Nothing here reads a database; the server (src/server/job-off.ts) gives it the rows and the names.
 */
import type { JobStanding } from "./alert-digest";
import { DRAFT_WORD, UNLINKED_WORD } from "./alert-digest";

export interface OffJobFacts {
  key: string;
  enabled: boolean;
  finishedAt: Date | null;
  archivedAt: Date | null;
  mergedInto: string | null;
  decision: string | null;
  decidedAt: Date | null;
}

export interface OffAuditRow {
  action: string;
  actorType: string;
  actorId: string | null;
  createdAt: Date;
  before?: unknown;
  after?: unknown;
}

/** Who did it, as the server resolved it. */
export interface OffActor {
  type: "owner" | "manager" | "agent" | "site" | "unknown";
  /** the name to say: «Claude الرئيسي», a manager's name… */
  name?: string;
}

export type OffVia = "switch" | "decision_cancel" | "decision_merge" | "left_out_of_list" | "finished" | "merged" | "archived";
export interface OffStory {
  /** false: nothing to explain — the job is on */
  off: boolean;
  via: OffVia | null;
  by: OffActor | null;
  at: Date | null;
  /** one sentence in the owner's words; null when the job is on */
  text: string | null;
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", day: "numeric", month: "numeric" });
const dayOf = (d: Date) => DAY.format(d);

const WHO: Record<OffActor["type"], string> = { owner: "إنت", manager: "المدير", agent: "الوكيل", site: "الموقع", unknown: "ما انعرف مين" };
const whoText = (a: OffActor | null): string => (!a ? WHO.unknown : a.type === "owner" ? "إنت" : a.name ? a.name : WHO[a.type]);

/** Did this row switch the job off? */
const switchedOff = (r: OffAuditRow): boolean => {
  const b = (r.before as { enabled?: unknown } | null | undefined)?.enabled;
  const a = (r.after as { enabled?: unknown } | null | undefined)?.enabled;
  return r.action === "workflow.update" && b === true && a === false;
};
const decided = (r: OffAuditRow, what: "cancel" | "merge"): boolean => r.action === "work.decision" && (r.after as { decision?: unknown } | null | undefined)?.decision === what;
const leftOut = (r: OffAuditRow, key: string): boolean => {
  const rep = (r.after as { replaced?: unknown } | null | undefined)?.replaced;
  return r.action === "workflow.push_jobs" && Array.isArray(rep) && rep.includes(key);
};
const closedBySite = (r: OffAuditRow): boolean => r.action === "workflow.finished";

/**
 * `rows` are the audit rows about this job (any order); `actorOf` turns a row into who did it. The newest row that explains the state wins. A job that is on has no story. A job that
 * is off with no row to explain it says so honestly («ما في سجل») instead of guessing — an old switch from before the log, say.
 */
export function offStory(job: OffJobFacts, rows: readonly OffAuditRow[], actorOf: (r: OffAuditRow) => OffActor): OffStory {
  const isOff = !job.enabled || !!job.finishedAt || !!job.archivedAt || !!job.mergedInto;
  if (!isOff) return { off: false, via: null, by: null, at: null, text: null };
  const sorted = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const pick = (via: OffVia, r: OffAuditRow): OffStory => {
    const by = actorOf(r);
    const when = dayOf(r.createdAt);
    const text: Record<OffVia, string> = {
      switch: by.type === "owner" ? `طفّيتها إنت يوم ${when}` : `طفّاها ${whoText(by)} يوم ${when}`,
      decision_cancel: by.type === "owner" ? `قرّرت تلغيها يوم ${when}` : `قرّر ${whoText(by)} يلغيها يوم ${when}`,
      decision_merge: by.type === "owner" ? `قرّرت تدمجها بغيرها يوم ${when}` : `قرّر ${whoText(by)} يدمجها بغيرها يوم ${when}`,
      left_out_of_list: `طلعت من جدولة ${whoText(by)} يوم ${when} — ما طفّاها المالك`,
      finished: `خلصت لحالها يوم ${when} (مرة وحدة أو نافذة وانتهت)`,
      merged: "",
      archived: "",
    };
    return { off: true, via, by, at: r.createdAt, text: text[via] };
  };
  for (const r of sorted) {
    if (switchedOff(r)) return pick("switch", r);
    if (decided(r, "cancel")) return pick("decision_cancel", r);
    if (decided(r, "merge")) return pick("decision_merge", r);
    if (leftOut(r, job.key)) return pick("left_out_of_list", r);
    if (closedBySite(r) && job.finishedAt) return pick("finished", r);
  }
  if (job.mergedInto) return { off: true, via: "merged", by: null, at: null, text: "اندمجت بمهمة ثانية — سجلها هناك" };
  if (job.archivedAt) return { off: true, via: "archived", by: null, at: job.archivedAt, text: `انحطت جانب يوم ${dayOf(job.archivedAt)}` };
  // the owner's decision is on the row itself even when the audit has no line for it
  if (job.decision === "cancel" && job.decidedAt) return { off: true, via: "decision_cancel", by: { type: "owner" }, at: job.decidedAt, text: `قرّرت تلغيها يوم ${dayOf(job.decidedAt)}` };
  return { off: true, via: null, by: null, at: null, text: "مطفية — ما في سجل بيقول مين طفّاها" };
}

/** The line the task's page says about the job's state, in order of importance: off (and by whom) · a draft · its agent is not connected. Null when nothing is wrong. */
export function standingLine(off: OffStory, standing: JobStanding): string | null {
  if (off.off) return off.text;
  if (standing === "draft") return `${DRAFT_WORD}: كل خطواتها «ناقص» — ما بنتوقّع منها شي لحد ما تعرّفها`;
  if (standing === "unlinked") return `${UNLINKED_WORD}: ما بنتوقّع منها تسجيل لحد ما ينربط`;
  return null;
}
