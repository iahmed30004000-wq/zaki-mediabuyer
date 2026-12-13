/**
 * THE PULL OF READY VIDEOS — the half that does not wait for «المشهد»'s door (v7 · step 6, owner decisions 14 and 15, D260) — pure.
 *
 *  · It is not every 15 minutes: it is a REGISTRATION at the end of each doer's window (Muse · Hermes · Claude), three times a day. The three clock times are the owner's (S2): typed on the site, empty until he types them,
 *    and a doer with no time registers nothing. A time that has passed and was not registered today is due (a worker that was down at that minute still registers when it is back, once).
 *  · Every piece (clip · hook · voice · scenario · final video) has ITS OWN number — the number «المشهد» gives it; the site never makes one up. Only the FINAL video enters the site's bank (as «جاهز»): a clip or a hook in the bank
 *    would make the production card count what is not a video. The other pieces are counted by kind, in the run's own stats.
 *  · A registration is incremental: a number already in the bank is never touched again, and one run takes at most `MAX_PER_RUN` new numbers (the rest wait for the next registration), so a bank of thousands is never rescanned.
 *
 * Nothing here reads a clock, a database or the network. What the door says is untrusted: a number or a product code that is not plain is dropped and counted.
 */
import { ammanInstant } from "./dates";

export const PULL_DOERS = ["muse", "hermes", "claude"] as const;
export type PullDoer = (typeof PULL_DOERS)[number];
export const PULL_DOER_AR: Record<PullDoer, string> = { muse: "ميوز", hermes: "هيرمز", claude: "كلود" };

/** What the site registers per run at most — a technical safety cap, not a business number. */
export const MAX_PER_RUN = 300;

export const PIECE_KINDS = ["clip", "hook", "voice", "scenario", "video"] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];
export const PIECE_KIND_AR: Record<PieceKind, string> = { clip: "مقطع", hook: "هوك", voice: "صوت", scenario: "سيناريو", video: "فيديو نهائي" };

export interface PullSettings {
  /** the clock time (Amman, HH:MM) of each doer's registration; absent = that doer registers nothing */
  times: Partial<Record<PullDoer, string>>;
}
export const DEFAULT_PULL: PullSettings = { times: {} };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function pullSettingsOf(raw: unknown): PullSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { times: {} };
  const t = (raw as Record<string, unknown>).times;
  const times: Partial<Record<PullDoer, string>> = {};
  if (t && typeof t === "object" && !Array.isArray(t)) for (const d of PULL_DOERS) {
    const v = (t as Record<string, unknown>)[d];
    if (typeof v === "string" && HHMM.test(v.trim())) times[d] = v.trim();
  }
  return { times };
}

/** The doers whose registration time has passed today (Amman) — the worker skips the ones already registered (their slot row). */
export function dueDoers(s: PullSettings, day: string, now: Date): PullDoer[] {
  return PULL_DOERS.filter((d) => {
    const at = s.times[d] ? ammanInstant(day, s.times[d]!) : null;
    return at !== null && now.getTime() >= at.getTime();
  });
}

/** A piece as «المشهد»'s door says it. */
export interface ReadyPiece {
  number: string;
  kind: PieceKind;
  productCode: string;
}
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9_.\-]{0,59}$/;

export interface RegistrationPlan {
  /** final videos not yet in the bank, at most MAX_PER_RUN, in the order the door gave them */
  register: ReadyPiece[];
  /** every valid final video of this reading (at most MAX_PER_RUN), in or not in the bank: the sheets part adds the ones a sheet does not carry yet */
  finals: ReadyPiece[];
  /** pieces by kind in this reading (every valid one) */
  pieces: Record<PieceKind, number>;
  /** a final video already in the bank */
  known: number;
  /** a final video past the cap: it waits for the next registration */
  waiting: number;
  /** a row with a number or product code that is not plain, a kind that is not one of the five, or a repeated number */
  dropped: number;
}

export function planRegistration(reading: readonly unknown[], knownNumbers: ReadonlySet<string>, cap = MAX_PER_RUN, knownProducts?: ReadonlySet<string>): RegistrationPlan {
  const plan: RegistrationPlan = { register: [], finals: [], pieces: { clip: 0, hook: 0, voice: 0, scenario: 0, video: 0 }, known: 0, waiting: 0, dropped: 0 };
  const seen = new Set<string>();
  for (const r of reading) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : null;
    const number = typeof o?.number === "string" ? o.number.trim() : "";
    const product = typeof o?.productCode === "string" ? o.productCode.trim() : "";
    const kind = PIECE_KINDS.find((k) => k === o?.kind);
    if (!o || !kind || !PLAIN.test(number) || !PLAIN.test(product) || (knownProducts && !knownProducts.has(product)) || seen.has(`${kind}:${number}`)) {
      plan.dropped++;
      continue;
    }
    seen.add(`${kind}:${number}`);
    plan.pieces[kind]++;
    if (kind !== "video") continue;
    if (plan.finals.length < cap) plan.finals.push({ number, kind, productCode: product });
    if (knownNumbers.has(number)) plan.known++;
    else if (plan.register.length < cap) plan.register.push({ number, kind, productCode: product });
    else plan.waiting++;
  }
  return plan;
}
