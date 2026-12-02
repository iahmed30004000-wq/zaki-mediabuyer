/**
 * «عارض» OR «منفّذ», AND THE TRY-RUN THAT OPENS THE DOOR (T4 · D145) — pure.
 *
 *   عارض (viewer)   the site follows and records; the agent (Claude · Muse) runs the job and reports with `log_run` — exactly as it always did. Every job starts here.
 *   منفّذ (executor) the site itself runs the steps it can (a read, a count, a compare) at the scheduled time and on «شغّل هلق», and drops the steps that need Claude, Muse or a person into the handoff queue; the run waits for them and goes on.
 *
 * A job may become an executor only after a «جرّب» that PASSED, for this same version of its steps (a change to the steps asks for a new one). A try-run does the REAL READS and shows every write — a publish, a message, an ad paused or
 * scaled, a handoff — as «هاد اللي كان رح ينعمل» without doing it; it is not a run: it is not in the runs table or in any counter.
 * Nothing here reads a database or a clock.
 */
export const JOB_MODES = ["viewer", "executor"] as const;
export type JobMode = (typeof JOB_MODES)[number];
export const MODE_AR: Record<JobMode, string> = { viewer: "عارض", executor: "منفّذ" };
export const MODE_HINT: Record<JobMode, string> = {
  viewer: "الموقع بيتابع وبيسجّل بس. Claude أو ميوز بينفّذوا وبيبلّغوا (متل الأول).",
  executor: "الموقع بينفّذ الخطوات اللي بيقدر عليها بنفسه، وبيسلّم خطوات Claude وميوز والناس إلهم وبيكمّل لما يرجعوا.",
};

export const modeOf = (raw: unknown): JobMode => (raw === "executor" ? "executor" : "viewer");
export const isJobMode = (v: unknown): v is JobMode => v === "viewer" || v === "executor";

/** What a job's clock does with its mode: an executor job that would have waited for its agent to wake itself is woken by the site; every other wake stays as it was. */
export const effectiveWake = (wake: string, mode: unknown): string => (modeOf(mode) === "executor" && wake === "self" ? "site" : wake);

export interface TryFacts {
  /** the last try passed */
  tryOk: boolean | null;
  /** the version of the steps it tried */
  tryVersion: number | null;
  /** the version of the steps now */
  version: number;
}

export const NEEDS_TRY = "جرّبها مرة بنجاح قبل";
export const TRY_OLD = "المهمة تغيّرت من آخر تجربة — جرّبها من جديد";
export const TRY_FAILED = "آخر تجربة ما نجحت — صلّح اللي وقف وجرّبها كمان مرة";

export type SwitchCheck = { ok: true } | { ok: false; why: string };

/** May this job be switched to this mode? Back to «عارض» is always allowed; to «منفّذ» only after a passed try-run of the same version. */
export function canSwitchTo(to: JobMode, f: TryFacts): SwitchCheck {
  if (to === "viewer") return { ok: true };
  if (f.tryOk === null || f.tryVersion === null) return { ok: false, why: NEEDS_TRY };
  if (f.tryVersion !== f.version) return { ok: false, why: TRY_OLD };
  if (!f.tryOk) return { ok: false, why: TRY_FAILED };
  return { ok: true };
}

// ───────────────────────────── the try report ─────────────────────────────

/**
 * What happened to one step in a try-run:
 *   read      a read the site really did (ok)           failed   it did the read and it failed        missing  a key is not saved («ناقص مفتاح …»)
 *   would     a write it did NOT do: «هاد اللي كان رح ينعمل»                                            queue    a step for Claude, Muse or a person: «كان رح يروح لـ…», nothing was sent
 *   approval  it would stop for the owner's yes             after    not reached: it needs what a step before it hands over
 */
export type TryKind = "read" | "failed" | "missing" | "would" | "queue" | "approval" | "after";

export interface TryStep {
  id: string;
  label: string;
  kind: TryKind;
  /** one line, in the owner's words */
  note: string;
  /** who carries it out */
  doer: string;
}

export const TRY_WORD: Record<TryKind, string> = { read: "نجحت", failed: "فشلت", missing: "ناقص مفتاح", would: "كان رح ينعمل", queue: "كان رح يروح لـ", approval: "كان رح يوقف لموافقتك", after: "بعد اللي قبلها" };

/** The try passed when no step failed and no key is missing, and there was at least one step to try. */
export function tryPassed(steps: readonly TryStep[]): boolean {
  return steps.length > 0 && !steps.some((s) => s.kind === "failed" || s.kind === "missing");
}

/** The one line over the report. */
export function trySummary(steps: readonly TryStep[]): string {
  if (!steps.length) return "ما في خطوات تتجرّب";
  const n = (k: TryKind) => steps.filter((s) => s.kind === k).length;
  const parts = [n("read") ? `${n("read")} قراءة نجحت` : "", n("failed") ? `${n("failed")} فشلت` : "", n("missing") ? `${n("missing")} ناقص مفتاحها` : "", n("would") ? `${n("would")} كتابة ما انعملت` : "", n("queue") ? `${n("queue")} لوكيل أو شخص` : "", n("approval") ? `${n("approval")} بدها موافقتك` : ""].filter(Boolean);
  return `${tryPassed(steps) ? "نجحت التجربة" : "ما نجحت التجربة"}: ${parts.join(" · ") || "كلها بعد خطوة بدها حدا"}`;
}

/** What is stored: only words (no customer's data ever reaches a note — the adapters' short results are already checked). */
export function normalizeReport(raw: unknown): TryStep[] {
  if (!Array.isArray(raw)) return [];
  const kinds = Object.keys(TRY_WORD);
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({ id: String(r.id ?? "").slice(0, 60), label: String(r.label ?? "").slice(0, 160), kind: (kinds.includes(String(r.kind)) ? r.kind : "after") as TryKind, note: String(r.note ?? "").slice(0, 300), doer: String(r.doer ?? "").slice(0, 60) }));
}
