/**
 * THE LOG OF A CAMPAIGN, AN AD SET OR A VIDEO (D356, the owner's design 17/12) — pure. Every raise, return, stop and start on it, with the time (the Amman clock) and who made it and why. The caller read the changes that really happened (executed, live);
 * this puts them in order and in words. A change that did not happen (a trial, a refusal, an approval not yet sent) is not in the log.
 */
export type LogOp = "pause" | "resume" | "set_budget";
export type LogSource = "user" | "rule" | "agent" | "kill_switch" | "telegram" | "other";
export interface LogChange {
  at: Date;
  op: LogOp;
  /** the object's name (the campaign, the ad set or the ad it was made on) */
  target: string;
  why: string;
  source: LogSource;
  /** the person's name, or the rule's key */
  by: string | null;
  before: number | null;
  after: number | null;
}
export type LogKind = "raised" | "lowered" | "stopped" | "started";
export interface LogEvent {
  at: Date;
  kind: LogKind;
  text: string;
}

export const LOG_SOURCE_AR: Record<LogSource, string> = { user: "بإيد شخص", rule: "قاعدة بالموقع", agent: "وكيل", kill_switch: "الإيقاف الكامل", telegram: "من تيليجرام", other: "النظام" };

export function logOf(changes: readonly LogChange[]): LogEvent[] {
  return changes
    .map((c): LogEvent => {
      const who = `${LOG_SOURCE_AR[c.source]}${c.by ? ` (${c.by})` : ""}`;
      if (c.op === "pause") return { at: c.at, kind: "stopped", text: `وقف «${c.target}» — ${who}: ${c.why}` };
      if (c.op === "resume") return { at: c.at, kind: "started", text: `شغّل «${c.target}» — ${who}: ${c.why}` };
      const up = c.before !== null && c.after !== null ? c.after > c.before : true;
      const amounts = c.before !== null && c.after !== null ? `: ${c.before}$ ← ${c.after}$` : "";
      return { at: c.at, kind: up ? "raised" : "lowered", text: `${up ? "كبّر" : "نزّل"} ميزانية «${c.target}»${amounts} — ${who}` };
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}
