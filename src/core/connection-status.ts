/**
 * IS A CONNECTION REALLY CONNECTED (audit fix A2, D118) — pure. A value being saved is not a connection: a row whose last test or last sync failed is
 * «مفصول», with the reason. Only a newly saved value wipes an older failure (it was about the old key).
 */
import { statusWords } from "./connections";
import { omsErrorSentence } from "./oms-error";

export interface ConnEvent {
  ok: boolean;
  at: Date;
  /** the sentence for the owner when it did not go well (or went through only in part) */
  reason?: string | null;
  /** it went through, but something it asked for was refused */
  partial?: boolean;
}

export type ConnState = "missing" | "failed" | "partial" | "ok" | "untested";

export interface ConnStatus {
  state: ConnState;
  reason: string | null;
  at: string | null;
}

/** The worker jobs that really call the system of a row. */
export const ROW_JOBS: Record<string, readonly string[]> = {
  meta: ["meta.sync"],
  drive: ["creative.intake", "drive.library"],
  oms: ["oms.sync"],
  replies: ["replies.sync"],
  workspace: ["workspace.sync"],
  mashhad: ["video.pull"],
};

/** What the owner reads for a failure a job stored. Old rows still say «Coolify»: every key is pasted in the site now. */
export function jobReason(row: string, error: string | null | undefined, title: string): string {
  if (row === "oms") return omsErrorSentence(error);
  const t = (error ?? "").trim();
  const status = /answered (\d{3})/.exec(t)?.[1];
  if (status) return statusWords(Number(status), title);
  if (/[؀-ۿ]/.test(t)) return withoutCoolify(t).slice(0, 300);
  return "آخر سحب فشل — اضغط «اختبر الربط» لتعرف السبب";
}

/** A sentence stored before D118 may send the owner to the server panel: point him at the site instead. */
export const withoutCoolify = (s: string): string => s.replace(/\s*(?:ضيف(?:ه|هم)\s+)?بـ\s*Coolify[.]?/g, " (بالإعدادات ← الربط)").trim();

export function connStatus(linked: boolean, events: readonly (ConnEvent | null | undefined)[], savedAt: Date | null = null): ConnStatus {
  if (!linked) return { state: "missing", reason: null, at: null };
  const live = events.filter((e): e is ConnEvent => !!e && (!savedAt || e.at.getTime() > savedAt.getTime())).sort((a, b) => b.at.getTime() - a.at.getTime());
  const of = (state: ConnState, e: ConnEvent): ConnStatus => ({ state, reason: e.reason ?? null, at: e.at.toISOString() });
  const failed = live.find((e) => !e.ok && !e.partial);
  if (failed) return of("failed", failed);
  const partial = live.find((e) => e.partial);
  if (partial) return of("partial", partial);
  return live[0] ? of("ok", live[0]) : { state: "untested", reason: null, at: null };
}
