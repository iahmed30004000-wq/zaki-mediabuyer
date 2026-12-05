/**
 * WHAT THE SITE'S OWN PROCESS SAYS ABOUT ITSELF (D194): how late its event loop is, how much memory it holds, how long the database takes to answer a one-line question. When a page, a stylesheet and
 * the bell all take seconds together, the cause is the process or the machine, not the page — and these four numbers tell which. Pure: the numbers are measured in src/server/runtime-watch.ts.
 */
export interface RuntimeSample {
  at: string;
  /** how late the event loop ran its turns (99th percentile and the worst) in the last window, in ms */
  loopP99Ms: number;
  loopMaxMs: number;
  rssMb: number;
  heapMb: number;
  /** the time of `SELECT 1` through the pool, in ms; null when it failed */
  dbPingMs: number | null;
}

export const LIMITS = { loopP99Ms: 300, loopMaxMs: 2000, rssMb: 1500, dbPingMs: 1000 } as const;

/** The sentences that say what is wrong with a sample (empty = all well). Owner-facing words; the numbers beside them are for whoever reads the log. */
export function runtimeProblems(s: RuntimeSample): string[] {
  const out: string[] = [];
  if (s.loopP99Ms > LIMITS.loopP99Ms || s.loopMaxMs > LIMITS.loopMaxMs) out.push(`المعالج مشغول: الموقع بيتأخر ${Math.round(s.loopP99Ms)}ms بالعادة وصل ${Math.round(s.loopMaxMs)}ms`);
  if (s.rssMb > LIMITS.rssMb) out.push(`الموقع بياخد ذاكرة كتير (${Math.round(s.rssMb)}MB)`);
  if (s.dbPingMs === null) out.push("قاعدة البيانات ما جاوبت على سؤال بسيط");
  else if (s.dbPingMs > LIMITS.dbPingMs) out.push(`قاعدة البيانات بطيئة: سؤال بسيط أخد ${Math.round(s.dbPingMs)}ms`);
  return out;
}

/** One log line (JSON, no data of anyone): what the sample measured, for the container's log. */
export const runtimeLine = (s: RuntimeSample): string => `[runtime] ${JSON.stringify(s)}`;

/**
 * D201: a SUSTAINED strain — not one slow second but ten minutes of it — is told to the owner once. The loop's worst delay above 1 s, or the process holding more than 800 MB, in EVERY sample of the last ten minutes. The
 * watch keeps the samples (one every 30 s); this is the rule over them. `raised` is the state between calls: once told, it is not told again until a sample comes back clean.
 */
export const SUSTAINED = { loopMaxMs: 1000, rssMb: 800, minutes: 10, everyMs: 30_000 } as const;

export interface SustainedState {
  /** the last samples that were over a limit, oldest first, in a row (a clean sample empties it) */
  strained: RuntimeSample[];
  raised: boolean;
}

export const calmState = (): SustainedState => ({ strained: [], raised: false });

const strains = (s: RuntimeSample): boolean => s.loopMaxMs > SUSTAINED.loopMaxMs || s.rssMb > SUSTAINED.rssMb;

/** Takes the next sample; returns the new state and, only the moment the strain has lasted ten minutes, the sentence to tell the owner. */
export function watchSustained(state: SustainedState, sample: RuntimeSample): { state: SustainedState; tell: string | null } {
  if (!strains(sample)) return { state: calmState(), tell: null };
  const need = Math.ceil((SUSTAINED.minutes * 60_000) / SUSTAINED.everyMs);
  const strained = [...state.strained, sample].slice(-need);
  if (strained.length < need || state.raised) return { state: { strained, raised: state.raised }, tell: null };
  const worst = Math.round(Math.max(...strained.map((x) => x.loopMaxMs)));
  const mem = Math.round(Math.max(...strained.map((x) => x.rssMb)));
  return { state: { strained, raised: true }, tell: `الموقع تقيل من ${SUSTAINED.minutes} دقايق: أبطأ لحظة ${worst}ms والذاكرة ${mem}MB. إذا استمر، بلّغ Claude يفحص.` };
}
