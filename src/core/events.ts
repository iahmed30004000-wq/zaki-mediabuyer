/**
 * THE EVENTS OF THE ENGINE, as the owner is told about them — pure (docs/rebuild-v6/01-model.md §10, docs/rebuild-v6/05-notify.md §4).
 * Every event becomes ONE `Notification` row with a key that makes it unique (the same event twice is one): the key of a run's event carries the
 * run's id. The row is written here; SENDING it is the dispatcher's (P7) — until then nothing about the delivery changes.
 *
 * The title starts with the thing itself and is 45 characters at most; the second line says why and what happens when he taps. No customer's
 * detail ever gets in: only the name of the job, a time and a count.
 */
import { waitingText } from "./handoff";
import { OWNER_WAIT_WORD } from "./owner-wait";
import { LAPTOP_WORD, laptopNoticeKey } from "./laptop-marker";

export const RUN_EVENTS = ["run.missed", "run.lost", "run.stuck", "run.owner_wait", "run.failed", "run.done"] as const;
/** The events the engine knows by name; the others (stock · report · backup · worker · sync · approval · agent) are wired by the phases that own them. */
export const EVENT_KINDS = [...RUN_EVENTS, "approval.new", "stock.red", "stock.orange", "report.morning", "agent.silent", "backup.failed", "worker.down", "sync.failed"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export type RunEventKind = (typeof RUN_EVENTS)[number];

/** Which word of `Workflow.notifyOn` switches an event on: «انقطعت» counts as a failure. */
export const NOTIFY_FLAG: Record<RunEventKind, "missed" | "stuck" | "failed" | "done"> = {
  "run.missed": "missed",
  "run.lost": "failed",
  "run.stuck": "stuck",
  /** T6 · D157: a run that waits on the owner is switched on and off with the job's «واقفة» — it is the same wish, said in the hourly digest */
  "run.owner_wait": "stuck",
  "run.failed": "failed",
  "run.done": "done",
};

export interface EventRow {
  urgency: "red" | "orange" | "yellow";
  title: string;
  body: string;
  href: string;
  /** unique per event: «run.missed:<run id>» */
  key: string;
}

export const TITLE_MAX = 45;
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…`);
/** «<name> <verb>» in at most 45 characters: the name gives way, the verb never does. */
export const titleOf = (name: string, verb: string): string => `${cut(name.trim(), TITLE_MAX - verb.length - 1)} ${verb}`;

const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

export interface RunEventFacts {
  kind: RunEventKind;
  runId: string;
  jobKey: string;
  jobName: string;
  /** the slot the run answers, if it has one */
  scheduledFor?: Date | null;
  /** minutes of silence (lost) or of waiting (stuck) */
  minutes?: number;
  /** who carries it out, in words: «Claude الرئيسي» */
  who?: string | null;
  /** a line from the run (the summary or the error of the step that failed), already free of customer data */
  detail?: string | null;
  queued?: boolean;
  /** v7 · 1-B: the run «failed» only because a step needs the owner's computer: one quiet notice a day, not a failure */
  laptop?: boolean;
}

/** Does the job want this event? `done` is only for jobs that ask for it; the others are on unless the owner took them off. */
export const wantsEvent = (kind: RunEventKind, notifyOn: readonly string[] | null | undefined): boolean => (notifyOn ?? ["missed", "stuck", "failed"]).includes(NOTIFY_FLAG[kind]);

/**
 * What makes a run's event «the same one» (T6 · D155). A run is told once per kind — and a «واقفة» is told once per SLOT of the job as well: two runs of the same
 * slot (the agent logged it again under another `ref`) both reach the same waiting minute in one pass, and the owner must not read the same sentence twice.
 * «فشلت» is not told once per slot: a retry that fails again is news.
 */
export const ONCE_PER_SLOT: readonly RunEventKind[] = ["run.stuck"];

export interface RunAlertGuard {
  kind: RunEventKind;
  runId: string;
  jobKey: string;
  /** the minute of the slot (ISO, to the minute), only for a kind told once per slot and a run that has a slot; else null */
  slot: string | null;
}

export function runAlertGuard(f: Pick<RunEventFacts, "kind" | "runId" | "jobKey" | "scheduledFor">): RunAlertGuard {
  const slot = ONCE_PER_SLOT.includes(f.kind) && f.scheduledFor ? f.scheduledFor.toISOString().slice(0, 16) : null;
  return { kind: f.kind, runId: f.runId, jobKey: f.jobKey, slot };
}

/** The row of a run's event. */
export function runEventRow(f: RunEventFacts): EventRow {
  const href = `/tasks/${f.jobKey}`;
  const key = `${f.kind}:${f.runId}`;
  const slot = f.scheduledFor ? ` ${clock(f.scheduledFor)}` : "";
  switch (f.kind) {
    case "run.missed":
      return { urgency: "orange", title: titleOf(f.jobName, `فاتت${slot}`), body: cut(`ما وصل أي تسجيل بعد موعدها${f.who ? ` — ${f.who} ما بدأ` : ""}. اضغط تشوف التشغيل وتقرر.`, 200), href, key };
    case "run.lost":
      return { urgency: "orange", title: titleOf(f.jobName, "انقطعت"), body: cut(`آخر خبر ${f.who ? `من ${f.who} ` : ""}${waitingText(f.minutes ?? 0)}. اضغط تشوف وين وقفت.`, 200), href, key };
    case "run.stuck":
      return {
        urgency: "orange",
        title: titleOf(f.jobName, f.queued ? "ما حدا استلمها" : "واقفة"),
        body: cut(f.queued ? `مطلوبة ${waitingText(f.minutes ?? 0)} ${f.who ? `من ${f.who} ` : ""}ولسا ما حدا بدأها. اضغط تسلّمها لغيره.` : `بانتظار حدا ${waitingText(f.minutes ?? 0)}. اضغط تشوف شو بدها.`, 200),
        href,
        key,
      };
    case "run.owner_wait":
      // T6 · D157: not a fault — the owner has to press; it only ever goes out inside the hourly digest (src/core/alert-digest.ts)
      return { urgency: "yellow", title: titleOf(f.jobName, OWNER_WAIT_WORD), body: cut(`${OWNER_WAIT_WORD} ${waitingText(f.minutes ?? 0)}. اضغط تشوف شو بدها.`, 200), href, key };
    case "run.failed":
      if (f.laptop) return { urgency: "yellow", title: titleOf(f.jobName, LAPTOP_WORD), body: cut("خطوة بدها كمبيوترك (المتصفح أو واتساب). ما انعملت ولا انبعت شي. شغّلها من جهازك لما تقدر.", 200), href, key: laptopNoticeKey(f.scheduledFor ?? new Date()) };
      return { urgency: "orange", title: titleOf(f.jobName, "فشلت"), body: cut(`${f.detail ? `${f.detail}. ` : ""}اضغط تشوف الخطوة اللي وقفت وتعيدها.`, 200), href, key };
    case "run.done":
      return { urgency: "yellow", title: titleOf(f.jobName, "خلصت"), body: cut(f.detail ?? "خلصت بلا مشاكل.", 200), href, key };
  }
}
