/**
 * THE «إرسال أحداث الشراء لميتا» SWITCH (T6 · D150), pure. The owner decided (17/11, R-11) that the OMS is the only sender of purchase events to Meta: two senders on one
 * pixel double-count. So this site sends nothing unless the owner turns this switch on himself, from «الإعدادات ← الربط ← ميتا», after confirming exactly that.
 *
 *   • Off is the default and the safe state. A site that never saved anything sends nothing.
 *   • «شغّال» exists only as a saved setting carrying who confirmed it and when. A row that says «on» without them is off.
 *   • Resolution (the same order as every other value on the screen): what the owner saved wins (an explicit «مطفي» beats a server value that says 1); only when he never
 *     saved anything does the old server value `CAPI_SEND=1` still count (it is the fallback). Anything else is off.
 *   • Turning it off is one press and needs nothing. Turning it on needs the confirmation, a Meta key and a dataset.
 */
export interface SavedCapiSend {
  on: boolean;
  /** when the owner confirmed «شغّال» (ISO) — null when it is off */
  confirmedAt: string | null;
  /** the user who confirmed it — null when it is off */
  by: string | null;
}

export const CAPI_SEND_SETTING = "capi.send";
export const CAPI_OFF: SavedCapiSend = { on: false, confirmedAt: null, by: null };

/** What a stored value means: null = never saved; an «on» that lacks who and when is off. */
export function parseSavedCapiSend(v: unknown): SavedCapiSend | null {
  if (v === null || v === undefined || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.on !== true) return CAPI_OFF;
  if (typeof o.confirmedAt !== "string" || Number.isNaN(Date.parse(o.confirmedAt)) || typeof o.by !== "string" || !o.by) return CAPI_OFF;
  return { on: true, confirmedAt: o.confirmedAt, by: o.by };
}

export type CapiSource = "app" | "env" | "none";

/** Is sending on, and where that comes from. `saved` null = the owner never saved it. */
export function resolveCapiSend(saved: SavedCapiSend | null, envValue: string | undefined): { on: boolean; source: CapiSource } {
  if (saved) return { on: saved.on, source: "app" };
  if (envValue === "1") return { on: true, source: "env" };
  return { on: false, source: "none" };
}

export interface CapiSwitchRequest {
  on?: unknown;
  /** the owner ticked «فهمت: الموقع رح يبعت أحداث الشراء لميتا، والـOMS لازم ما يبعتها بنفس الوقت» */
  understood?: unknown;
}

export type CapiSwitchChecked = { ok: true; next: SavedCapiSend } | { ok: false; error: string };

export function checkCapiSwitch(req: CapiSwitchRequest, ctx: { hasToken: boolean; hasDataset: boolean; by: string; now: Date }): CapiSwitchChecked {
  if (req.on === false) return { ok: true, next: CAPI_OFF };
  if (req.on !== true) return { ok: false, error: "اختار شغّال أو مطفي" };
  if (req.understood !== true) return { ok: false, error: "لازم تأكّد إنك فهمت: الموقع رح يبعت أحداث الشراء لميتا، والـOMS ما بيصير يبعتها بنفس الوقت" };
  if (!ctx.hasToken) return { ok: false, error: "الصق مفتاح ميتا بنفس البطاقة قبل ما تشغّل الإرسال" };
  if (!ctx.hasDataset) return { ok: false, error: "اكتب معرّف مجموعة بيانات الأحداث (أو اسحب الحساب من ميتا) قبل ما تشغّل الإرسال" };
  return { ok: true, next: { on: true, confirmedAt: ctx.now.toISOString(), by: ctx.by } };
}

// ── the in-process state (the web app and the worker each refresh it from the database) ──
type G = typeof globalThis & { __mbCapiSend?: SavedCapiSend | null };
const g = globalThis as G;
/** What this process currently believes: null until the database has answered. */
export const currentSavedCapiSend = (): SavedCapiSend | null => g.__mbCapiSend ?? null;
export const setCurrentSavedCapiSend = (v: SavedCapiSend | null): void => {
  g.__mbCapiSend = v;
};
