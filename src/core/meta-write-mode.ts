/**
 * THE META WRITE SWITCH «تجريبي / حقيقي» (T5 · D144), pure. The owner flips it from «الإعدادات ← الربط ← ميتا» — never from a server variable.
 *
 *   • The default is TRIAL (`dry_run`): every decision is recorded, nothing reaches Meta. A site that never saved anything is a trial site.
 *   • «حقيقي» exists only as a saved setting that carries who confirmed it and when (`confirmedAt`, `by`). A row that says «live» without them is not live.
 *   • The server environment (`META_WRITE_MODE` / `META_LIVE_VERIFIED`) is NOT read for this any more: it can no longer switch real writes on, whatever it says.
 *
 * The state is kept in this process (the web app and the worker are two processes; each refreshes it from the database — `src/server/write-mode.ts` — every
 * half minute, and a path that writes re-reads it first). Nothing here ever calls Meta.
 */
export type WriteMode = "dry_run" | "live";

/** The saved setting (`meta.write_mode`). */
export interface SavedWriteMode {
  mode: WriteMode;
  /** when the owner confirmed «حقيقي» (ISO) — null for a trial */
  confirmedAt: string | null;
  /** the user who confirmed it — null for a trial */
  by: string | null;
}

export const WRITE_MODE_SETTING = "meta.write_mode";
export const TRIAL: SavedWriteMode = { mode: "dry_run", confirmedAt: null, by: null };

/** What a stored value means. Anything that is not a complete, confirmed «live» is a trial (a broken or hand-made row never opens the door). */
export function parseSavedWriteMode(v: unknown): SavedWriteMode {
  if (!v || typeof v !== "object") return TRIAL;
  const o = v as Record<string, unknown>;
  if (o.mode !== "live") return TRIAL;
  if (typeof o.confirmedAt !== "string" || Number.isNaN(Date.parse(o.confirmedAt)) || typeof o.by !== "string" || !o.by) return TRIAL;
  return { mode: "live", confirmedAt: o.confirmedAt, by: o.by };
}

/** The mode the code acts on. */
export const writeModeOf = (saved: SavedWriteMode): WriteMode => (saved.mode === "live" ? "live" : "dry_run");

export interface SwitchRequest {
  mode?: unknown;
  /** the owner pressed «أيوه، افتحها» in the confirmation window (step 11: the old tick «جرّبت على الحساب التجريبي» is gone — the first change on each account is a trial of its own instead) */
  confirmed?: unknown;
}

export type SwitchChecked = { ok: true; next: SavedWriteMode } | { ok: false; error: string };

/**
 * A request to change the switch. Going back to a trial needs nothing (it is the safe direction). Going «حقيقي» needs the explicit confirmation AND a Meta key, and says so in words.
 * `now` and `by` are given by the server, never by the caller.
 */
export function checkSwitch(req: SwitchRequest, ctx: { hasToken: boolean; by: string; now: Date }): SwitchChecked {
  if (req.mode === "dry_run") return { ok: true, next: TRIAL };
  if (req.mode !== "live") return { ok: false, error: "اختار تجريبي أو حقيقي" };
  if (req.confirmed !== true) return { ok: false, error: "لازم تأكّد فتح الكتابة الحقيقية بالضغط على «أيوه، افتحها»" };
  if (!ctx.hasToken) return { ok: false, error: "ما فيك تفتح الكتابة الحقيقية قبل ما تلصق مفتاح ميتا بنفس البطاقة" };
  return { ok: true, next: { mode: "live", confirmedAt: ctx.now.toISOString(), by: ctx.by } };
}

// ── the in-process state ──

type G = typeof globalThis & { __mbWriteMode?: SavedWriteMode };
const g = globalThis as G;

/** What this process currently believes (a trial until the database says otherwise). One state per process, even if a route bundle loads this file twice. */
export const currentSavedWriteMode = (): SavedWriteMode => g.__mbWriteMode ?? TRIAL;
export const setCurrentSavedWriteMode = (v: SavedWriteMode): void => {
  g.__mbWriteMode = v;
};
