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
