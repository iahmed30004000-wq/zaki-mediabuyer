import { ammanKey } from "./dates";
/**
 * THE RECORD OF A BANK VIDEO (D353, the owner's order 17/12) — pure. Every video has a record: when it came to the bank, when it was first uploaded to Meta, in which ad sets it ran (from when to when), and every stop, start and budget change on those ads and ad sets, with
 * the time, who did it and why. The caller read the facts (src/server/bank-history.ts); this puts them in order and in words. Nothing is invented: an event the data does not hold is simply not in the record.
 */
export interface HistoryAd {
  adSetId: string;
  adSetName: string;
  /** the ad's own first day (its start, else its creation) */
  from: Date;
  /** the last day Meta has numbers for it, or null */
  lastDay: Date | null;
  /** it delivers now */
  live: boolean;
}
export interface HistoryChange {
  at: Date;
  /** who made it by name (the person, or the rule's key), when the data says */
  by?: string | null;
  op: "pause" | "resume" | "set_budget";
  /** the ad set's or ad's name */
  target: string;
  /** the sentence of the change (the reason, in the owner's words) */
  why: string;
  source: "user" | "rule" | "agent" | "kill_switch" | "telegram" | "other";
  before?: number | null;
  after?: number | null;
}
export interface HistoryFacts {
  cameAt: Date;
  maker: string | null;
  ads: HistoryAd[];
  changes: HistoryChange[];
  /** the verdict the bank flow gave it and when, if any */
  verdict: { status: string; word: string; at: Date } | null;
}

export type HistoryKind = "came" | "uploaded" | "ran" | "stopped" | "started" | "budget" | "verdict";
export interface HistoryEvent {
  at: Date;
  kind: HistoryKind;
  /** one sentence in the owner's words */
  text: string;
}

const SOURCE_AR: Record<HistoryChange["source"], string> = { user: "بإيد شخص", rule: "قاعدة بالموقع", agent: "وكيل", kill_switch: "الإيقاف الكامل", telegram: "من تيليجرام", other: "النظام" };
const dayOf = (d: Date) => ammanKey(d);

export function historyOf(f: HistoryFacts): HistoryEvent[] {
  const out: HistoryEvent[] = [{ at: f.cameAt, kind: "came", text: `نزل بالبنك${f.maker ? ` (عمله ${f.maker})` : ""}` }];
  const first = [...f.ads].sort((a, b) => a.from.getTime() - b.from.getTime())[0];
  if (first) out.push({ at: first.from, kind: "uploaded", text: `انرفع لميتا أول مرة بمجموعة «${first.adSetName}»` });
  // one «ran» line per ad set: from the first ad's day to the last day it had numbers (or «لسا شغّال»)
  const bySet = new Map<string, HistoryAd[]>();
  for (const a of f.ads) (bySet.get(a.adSetId) ?? bySet.set(a.adSetId, []).get(a.adSetId)!).push(a);
  for (const ads of bySet.values()) {
    const from = ads.reduce((m, a) => (a.from < m ? a.from : m), ads[0]!.from);
    const live = ads.some((a) => a.live);
    const last = ads.reduce<Date | null>((m, a) => (a.lastDay && (!m || a.lastDay > m) ? a.lastDay : m), null);
    out.push({ at: from, kind: "ran", text: `اشتغل بمجموعة «${ads[0]!.adSetName}» من ${dayOf(from)} ${live ? "ولسا شغّال" : last ? `لحد ${dayOf(last)}` : "(بلا أرقام صرف)"}` });
  }
  for (const c of f.changes) {
    const who = `${SOURCE_AR[c.source]}${c.by ? ` (${c.by})` : ""}`;
    if (c.op === "pause") out.push({ at: c.at, kind: "stopped", text: `وقف «${c.target}» — ${who}: ${c.why}` });
    else if (c.op === "resume") out.push({ at: c.at, kind: "started", text: `شغّل «${c.target}» — ${who}: ${c.why}` });
    else out.push({ at: c.at, kind: "budget", text: `ميزانية «${c.target}»${c.before != null && c.after != null ? `: ${c.before}$ ← ${c.after}$` : ""} — ${who}` });
  }
  if (f.verdict) out.push({ at: f.verdict.at, kind: "verdict", text: `حكم عليه البنك: ${f.verdict.word}` });
  // the same moment: the order the story is told in
  const rank: Record<HistoryKind, number> = { came: 0, uploaded: 1, ran: 2, started: 3, budget: 4, stopped: 5, verdict: 6 };
  return out.sort((a, b) => a.at.getTime() - b.at.getTime() || rank[a.kind] - rank[b.kind]);
}
