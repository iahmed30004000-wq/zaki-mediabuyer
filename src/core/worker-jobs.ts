/**
 * The site's own jobs that run by the clock with no task row behind them (worker/index.ts), each with the owner's on/off switch. Pure.
 * The switch is the setting `worker.jobs_off`: the keys that are OFF. Empty (the default, and anything unreadable) = every job runs exactly as it always did.
 * A key that is not in this list can never be switched off from here (the backup, the Meta pull, the rules and the safety jobs have no switch).
 */
export interface WorkerJob {
  /** the job's name in the run log (`JobRun.job`) */
  key: string;
  title: string;
  line: string;
}

export const WORKER_JOBS: readonly WorkerJob[] = [
  { key: "messages.night", title: "تقرير ليل حملات الرسائل", line: "كل ليلة قبل منتصف الليل" },
  { key: "team.evening", title: "رسالة المساء للبنات", line: "كل مساء، بعد الساعة ١٠:٣٠" },
  { key: "team.evening.supervisor", title: "رسالة المساء للمشرفة", line: "كل مساء، مع رسالة البنات" },
  { key: "cards.morning", title: "بطاقة الصبح بالرئيسية", line: "مرة باليوم، بعد ٩:٣٠ الصبح" },
  { key: "cards.evening", title: "بطاقة المساء بالرئيسية", line: "مرة باليوم، بعد ١٠:١٥ بالليل" },
  { key: "cards.production", title: "بطاقة الإنتاج", line: "مرة باليوم، بعد ٩:٣٠ الصبح، لمّا تسمّي مهمة إلها" },
  { key: "bank.table", title: "جدول البنك", line: "كل ٣ ساعات" },
  { key: "bank.finals", title: "قراءة فولدرات البنك بالدرايف", line: "كل ١٠ دقايق (الرقم من القواعد ← بنك الفيديوهات)" },
  { key: "bank.states", title: "تحديث حالات البنك بالإعلانات", line: "كل فترة من القواعد ← بنك الفيديوهات (٣٠ دقيقة لو ما كتبت)" },
  { key: "video.pull", title: "تسجيل الفيديوهات الجاهزة", line: "لكل منفّذ بوقته اللي كتبته" },
  { key: "work.log", title: "سجل شغل المنفّذين اليومي", line: "لكل منفّذ، بعد تسجيل فيديوهاته" },
];

export const WORKER_JOB_KEYS: readonly string[] = WORKER_JOBS.map((j) => j.key);

/** what the run log says for a job the owner switched off */
export const OFF_NOTE = "مطفية من المالك";

/** The stored value → the keys that are off. Anything that is not a list of known keys counts as «nothing is off». */
export function parseJobsOff(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((k): k is string => typeof k === "string" && WORKER_JOB_KEYS.includes(k)))];
}

/** the next list after the owner turns one job on or off */
export function withJob(off: readonly string[], key: string, on: boolean): string[] {
  const rest = parseJobsOff(off).filter((k) => k !== key);
  return on ? rest : [...rest, key];
}
