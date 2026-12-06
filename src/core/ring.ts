/**
 * THE RED RING THAT DOES NOT LET GO (D226) — pure. A red decision must not be missed, so its phone notification (1) stays on the screen, (2) vibrates long with a tone,
 * and (3) if the owner has not opened it, rings again every X minutes, up to Y times, and stops the moment he opens it. X, Y, the tone and the vibration are the owner's
 * setting `notify.ring`; nothing of them is fixed in the code (the defaults are the starting values of that setting, like every other setting's). Asleep stays as it was: what the
 * plan holds is not rung again either (src/core/notify-plan.ts).
 */

export type RingTone = "default" | "none";
export const RING_TONES: readonly RingTone[] = ["default", "none"];

export interface RingSettings {
  /** minutes between one ring and the next while the notice is not opened */
  everyMin: number;
  /** how many times it rings AGAIN after the first (0 = never again) */
  times: number;
  /** the phone's own notification sound, or none */
  tone: RingTone;
  /** the vibration pattern in milliseconds (vibrate, pause, vibrate …); empty = none */
  vibrate: number[];
}

/** The starting values of the setting (what the owner sees until he writes his own). */
export const DEFAULT_RING: RingSettings = { everyMin: 2, times: 5, tone: "default", vibrate: [800, 300, 800, 300, 800] };

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;
};

/** The setting as saved, checked: a broken piece is the starting value of that piece, never a crash. */
export function normalizeRing(raw: unknown): RingSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const vib = Array.isArray(r.vibrate) ? r.vibrate.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).slice(0, 20).map((x) => Math.min(5000, Math.max(0, Math.round(x)))) : DEFAULT_RING.vibrate;
  return {
    everyMin: clamp(r.everyMin, 1, 120, DEFAULT_RING.everyMin),
    times: clamp(r.times, 0, 30, DEFAULT_RING.times),
    tone: RING_TONES.includes(r.tone as RingTone) ? (r.tone as RingTone) : DEFAULT_RING.tone,
    vibrate: vib,
  };
}

/** «800,300,800» ↔ [800,300,800] for the text box on the settings page. A piece that is not a number is dropped. */
export const vibrateText = (v: readonly number[]): string => v.join(",");
export const vibrateFrom = (text: string): number[] => text.split(/[,\s،]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0);

/** The pieces of a ring that go in the message: the notification's own fields (the phone reads them) and the app's. */
export function ringFields(s: RingSettings): { vibrate: number[]; renotify: true; silent: boolean; tone: RingTone } {
  return { vibrate: s.vibrate, renotify: true, silent: s.tone === "none", tone: s.tone };
}

export interface RingRow {
  ring: boolean;
  urgency: string;
  sentAt: Date | null;
  readAt: Date | null;
  createdAt: Date;
  ringsSent: number;
  lastRingAt: Date | null;
}

/** Is this notice due to ring again now? Only a red one that rang, is not opened, still has rings left, and whose X minutes have passed since the last ring. */
export function ringDue(r: RingRow, s: RingSettings, now: Date, freshMs: number): boolean {
  if (!r.ring || r.urgency !== "red" || !r.sentAt || r.readAt) return false;
  if (r.ringsSent >= s.times) return false;
  if (now.getTime() - r.createdAt.getTime() > freshMs) return false;
  const last = r.lastRingAt ?? r.sentAt;
  return now.getTime() - last.getTime() >= s.everyMin * 60_000;
}
