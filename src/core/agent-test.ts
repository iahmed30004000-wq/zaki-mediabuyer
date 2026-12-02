/**
 * «جرّب الاتصال» for an agent (T4 · D139) — pure. The site cannot call Muse (it pulls its own work), and it never holds the token itself (only the hash), so the honest test is a READ of what
 * the site already knows: is the agent in the team, is there a key that was not stopped, was the key ever used, has the agent ever written a run — and what to do next, in plain words.
 * Nothing is sent anywhere and nothing is written.
 */
export interface AgentTestFacts {
  name: string;
  /** the agent is in the team directory */
  inDirectory: boolean;
  /** keys tied to this agent that are not stopped */
  keys: number;
  /** the newest time any of its keys was used, or the agent was heard from */
  lastHeard: Date | null;
  /** how many runs it has ever written itself */
  loggedRuns: number;
  /** the newest run it wrote */
  lastRunAt: Date | null;
  /** how many tasks wait on it */
  jobs: number;
}

export type AgentTestState = "not_in_team" | "no_key" | "never_heard" | "heard_no_runs" | "connected";
export interface AgentTestResult {
  state: AgentTestState;
  ok: boolean;
  /** what is true now */
  say: string;
  /** the next step; null when there is nothing to do */
  next: string | null;
}

const AGO = (d: Date, now: Date): string => {
  const min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "هلق";
  if (min < 60) return `من ${min} دقيقة`;
  const h = Math.round(min / 60);
  if (h < 48) return `من ${h} ساعة`;
  return `من ${Math.round(h / 24)} يوم`;
};

export function agentTest(f: AgentTestFacts, now: Date): AgentTestResult {
  const jobs = f.jobs ? ` (${f.jobs === 1 ? "مهمة وحدة" : `${f.jobs} مهمة`} ناطرته)` : "";
  if (!f.inDirectory) return { state: "not_in_team", ok: false, say: `${f.name} مش مضاف لفريقك`, next: "ضيفه من «الإعدادات ← الفريق» وبعدين اعمل له مفتاح." };
  if (f.keys === 0) return { state: "no_key", ok: false, say: `${f.name} ما إله مفتاح${jobs}`, next: "دوس «اعمل مفتاح»، وانسخه مرة وحدة وحطه عند الوكيل." };
  if (!f.lastHeard && f.loggedRuns === 0) return { state: "never_heard", ok: false, say: `المفتاح موجود بس ${f.name} ما حكى مع الموقع ولا مرة${jobs}`, next: "حط المفتاح عند الوكيل واطلب منه ينفّذ مهمة وحدة، وبعدين جرّب هون من جديد." };
  if (f.loggedRuns === 0) return { state: "heard_no_runs", ok: false, say: `${f.name} حكى مع الموقع ${AGO(f.lastHeard!, now)} بس ما سجّل ولا تشغيلة`, next: "لازم ينادي أداة تسجيل التشغيل بأول المهمة وبآخرها — الأمثلة بالبطاقة." };
  const last = f.lastRunAt ? `، آخر تشغيلة ${AGO(f.lastRunAt, now)}` : "";
  return { state: "connected", ok: true, say: `${f.name} مربوط${last}`, next: null };
}

/** The address the agent calls and what it sends — placeholders only, never a real key. */
export const MUSE_TOKEN_PLACEHOLDER = "mbm_حط_المفتاح_هون";

export interface MuseExamples {
  url: string;
  /** the settings an MCP client takes */
  mcp: string;
  start: string;
  end: string;
}

/** The copy-paste examples: the connector settings, and the same two calls as plain HTTP (the start and the end of a task). `origin` is the site's own address. */
export function museExamples(origin: string): MuseExamples {
  const url = `${origin.replace(/\/+$/, "")}/mcp`;
  const call = (args: Record<string, unknown>, id: number) =>
    `curl -sS -X POST "${url}" \\\n  -H "Authorization: Bearer ${MUSE_TOKEN_PLACEHOLDER}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "log_run", arguments: args } })}'`;
  return {
    url,
    mcp: `العنوان: ${url}\nالترويسة: Authorization = Bearer ${MUSE_TOKEN_PLACEHOLDER}`,
    start: call({ job: "JOB_KEY", ref: "JOB_KEY-2026-12-02T10:00", status: "running", scheduled_for: "2026-12-02T10:00:00+03:00" }, 1),
    end: call({ job: "JOB_KEY", ref: "JOB_KEY-2026-12-02T10:00", status: "ok", summary: "سطر: شو صار" }, 2),
  };
}
