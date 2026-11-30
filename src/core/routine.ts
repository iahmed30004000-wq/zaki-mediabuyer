/**
 * «منفّذ Claude» (audit A16, D127) — pure. The site asks a Claude Code routine (a «scheduled task» with an API trigger) to do one run. What this holds was
 * read from the official reference (platform.claude.com/docs/en/api/claude-code/routines-fire and code.claude.com/docs/en/routines, 30/11/2026):
 * POST …/v1/claude_code/routines/trig_…/fire with the routine's own token, `anthropic-version` (required) and the beta header; the only body field is `text`
 * (at most 65 536 characters, handed to the routine wrapped as untrusted data); 200 carries the session's address; 400 · 401 · 403 · 404 are refusals;
 * 429 carries Retry-After (30 fires an hour for a routine); 500 and 503 may be tried again. There is NO idempotency key, so the site never sends twice
 * for one run, and never again after an answer it did not get.
 */
export const ROUTINE_VERSION = "2023-06-01";
export const ROUTINE_BETA = "experimental-cc-routine-2026-04-01";
/** the documented limit of one routine */
export const PER_HOUR = 30;
/** tries for one run, the first included */
export const MAX_ATTEMPTS = 4;
export const TEXT_MAX = 65_536;

const FIRE_URL = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]{6,80}\/fire$/;
/** The token is only ever sent to this one address: anything else is not asked at all. */
export const isFireUrl = (url: string): boolean => FIRE_URL.test(url);

/** What the routine is told: identifiers only. It reads the task itself through the site's connector. */
export function fireText(f: { jobKey: string; runRef: string; handoffId: string; slot: string | null; trigger: "schedule" | "manual" | "event" }): string {
  return [`task=${f.jobKey}`, `run=${f.runRef}`, `handoff=${f.handoffId}`, `scheduled_for=${f.slot ?? "none"}`, `trigger=${f.trigger}`].join("\n").slice(0, TEXT_MAX);
}

export type FireAnswer =
  | { kind: "sent"; sessionUrl: string | null }
  /** may be sent again, at `afterS` seconds */
  | { kind: "retry"; status: number; afterS: number; note: string }
  /** refused: sending again changes nothing */
  | { kind: "failed"; status: number; note: string }
  /** nobody knows if it started: never sent again */
  | { kind: "unknown"; note: string };

const REFUSED: Record<number, string> = {
  400: "منفّذ Claude رفض الطلب (يمكن المنفّذ موقوف عند Claude)",
  401: "منفّذ Claude رفض التوكن — ولّد توكن جديد والصقه",
  403: "حساب Claude ما إله صلاحية يشغّل منفّذ من برّا",
  404: "منفّذ Claude مش موجود — اتأكد من العنوان",
};

/** `status` null = no answer arrived (a timeout or a dropped line). */
export function readAnswer(status: number | null, body: unknown, retryAfter: string | null, attempts: number): FireAnswer {
  if (status === null) return { kind: "unknown", note: "ما وصل رد من Claude — ما منعيد عشان ما تشتغل المهمة مرتين" };
  if (status >= 200 && status < 300) {
    const url = (body as { claude_code_session_url?: unknown } | null)?.claude_code_session_url;
    return { kind: "sent", sessionUrl: typeof url === "string" && url.startsWith("https://claude.ai/") ? url.slice(0, 300) : null };
  }
  // 1 · 2 · 4 minutes between tries
  const backoff = 60 * 2 ** Math.max(0, attempts - 1);
  if (status === 429) {
    const n = Number(retryAfter);
    const afterS = Number.isFinite(n) && n > 0 ? Math.min(n, 3_600) : backoff;
    return attempts >= MAX_ATTEMPTS ? { kind: "failed", status, note: "وصلنا حد تشغيل المنفّذ عند Claude" } : { kind: "retry", status, afterS, note: "وصلنا حد التشغيل عند Claude — بنعيد بعد شوي" };
  }
  if (status >= 500) return attempts >= MAX_ATTEMPTS ? { kind: "failed", status, note: `Claude ما ردّ منيح (${status}) بعد ${attempts} محاولات` } : { kind: "retry", status, afterS: backoff, note: `Claude ما ردّ منيح (${status}) — بنعيد` };
  return { kind: "failed", status, note: REFUSED[status] ?? `منفّذ Claude ردّ بشي مش متوقع (${status})` };
}

/** May one more be sent now? `lastHour` and `today` count the ones already sent. `dailyCap` is the owner's own number (null: he set none). */
export function underLimits(x: { lastHour: number; today: number; dailyCap: number | null }): { ok: true } | { ok: false; note: string } {
  if (x.dailyCap !== null && x.today >= x.dailyCap) return { ok: false, note: `وصلنا حدّك لليوم (${x.dailyCap} تشغيل)` };
  if (x.lastHour >= PER_HOUR) return { ok: false, note: `وصلنا حد الساعة (${PER_HOUR} تشغيل) — بنعيد بعد شوي` };
  return { ok: true };
}

/** The owner's daily cap as typed: a whole number above zero, else none. */
export function readCap(raw: string | null | undefined): number | null {
  const t = raw?.trim() ?? "";
  return /^[1-9]\d{0,3}$/.test(t) ? Number(t) : null;
}
