/**
 * WHO IS AWAKE («مين صاحي»), pure (v7 · step 3-A, D245). An agent is one of four things to the site, and the site only ever says what it saw:
 *
 *   running   a run of his is going now
 *   awake     he spoke within the last quarter of an hour
 *   asleep    he did not, and it is inside the hours the owner marked as his sleep (the laptop's doer — nobody finishes a video then)
 *   silent    he did not speak, and nothing says why
 *
 * The hours are the owner's number (S2) and ship EMPTY: with no hours there is no «asleep», which is how it was. They are clock times on the Amman clock and may cross midnight («23:00 ← 07:00»).
 *
 * The same facts judge a SLOT (`waitWhy`): a slot whose doer has not been heard from since the slot came is not «فاتت» — nobody was awake to take it. It waits («مستنية الوكيل»), and
 * only a slot the doer was awake for, and still did not take, is missed. A cut connection to the routine waits the same way («مستنية الاتصال»).
 */

/** An agent that spoke within this many minutes is «صاحي»; later it is «ساكت» (or «نايم», inside his marked hours). */
export const AWAKE_WITHIN_MIN = 15;

export type Presence = "running" | "awake" | "silent" | "asleep";

/** «HH:MM» both, on the Amman clock; `to` may be earlier than `from` (it crosses midnight). */
export interface AsleepHours {
  from: string;
  to: string;
}
/** the agent's key → his hours; an agent with no entry is never «asleep» */
export type AsleepSetting = Record<string, AsleepHours>;
export const DEFAULT_ASLEEP: AsleepSetting = {};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isHM = (v: unknown): v is string => typeof v === "string" && HM.test(v);

/** The setting as stored, read safely: anything that is not a pair of clock times is dropped (a bad row never makes an agent «asleep»). */
export function asleepOf(raw: unknown): AsleepSetting {
  const out: AsleepSetting = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const h = v as Partial<AsleepHours> | null;
    if (k && k !== "__proto__" && h && isHM(h.from) && isHM(h.to) && h.from !== h.to) out[k] = { from: h.from, to: h.to };
  }
  return out;
}

/** «HH:MM» on the Amman clock. */
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false });
export function ammanClock(now: Date): string {
  const p = Object.fromEntries(CLOCK.formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/** Is `now` inside his marked hours [from, to)? The window may cross midnight. */
export function inAsleepHours(h: AsleepHours | null | undefined, now: Date): boolean {
  if (!h) return false;
  const t = ammanClock(now);
  return h.from < h.to ? t >= h.from && t < h.to : t >= h.from || t < h.to;
}

export interface PresenceFacts {
  /** a run of his is going now */
  going: boolean;
  lastSeenAt: Date | null;
  hours?: AsleepHours | null;
  now: Date;
}

/** The state of one agent. Hearing from him always wins: an agent marked as asleep who speaks is awake. */
export function presenceOf(f: PresenceFacts): Presence {
  if (f.going) return "running";
  if (f.lastSeenAt && f.now.getTime() - f.lastSeenAt.getTime() <= AWAKE_WITHIN_MIN * 60_000) return "awake";
  return inAsleepHours(f.hours, f.now) ? "asleep" : "silent";
}

/** Why a slot's request cannot be taken yet. */
export type WaitWhy = "agent" | "asleep" | "connection" | "laptop" | "queue";

export const WAIT_WORDS: Record<WaitWhy, string> = { agent: "مستنية الوكيل", asleep: "مستنية الوكيل", connection: "مستنية الاتصال", laptop: "مستنية اللابتوب", queue: "بالدور" };

export interface WaitFacts {
  slot: Date;
  now: Date;
  /** the doer is a pull-agent the site can hear from (a site-run task, an engine or a recipe never waits for an agent) */
  agent: boolean;
  lastSeenAt: Date | null;
  hours?: AsleepHours | null;
  /** the connection to the routine is refused (src/server/routine.ts) */
  cut: boolean;
  /** v7 · step 4-A: the task needs the laptop's browser and its own doer is not the laptop's: `agent` facts are then the LAPTOP doer's (none: nobody has it), and the wait reads «مستنية اللابتوب» */
  laptop?: boolean;
  /** v7 · step 4-B: its doer is holding as many runs as he can take at once (and the task bends): the slot waits its turn, «بالدور» — it is not late */
  busy?: boolean;
}

/**
 * Is this slot waiting for its doer, and why? `null` = the doer was awake and able, so «فاتت» keeps its one meaning (the doer could, and the window closed).
 * A cut connection comes first (nobody is woken at all); then an agent not heard from since the slot came — «asleep» when it is inside his marked hours, else just «agent».
 */
export function waitWhy(f: WaitFacts): WaitWhy | null {
  // the routine is never woken for a task that needs the laptop, so a cut connection is not what it waits on
  if (f.cut && !f.laptop) return "connection";
  if (f.busy && !f.laptop) return "queue";
  if (!f.agent) return null;
  if (f.lastSeenAt && f.lastSeenAt.getTime() >= f.slot.getTime()) return null;
  if (f.laptop) return "laptop";
  return inAsleepHours(f.hours, f.now) ? "asleep" : "agent";
}

/** «مستنية الوكيل · لحد 07:00» — what the slot says it waits on, with its end when the end is known (the doer's hours, else the next slot). */
export function waitLine(why: WaitWhy, until?: { clock?: string | null; nextSlot?: string | null }): string {
  const end = until?.clock && why !== "queue" ? ` · الوكيل نايم لحد ${until.clock}` : until?.nextSlot ? ` · لحد موعدها الجاي ${until.nextSlot}` : "";
  return `${WAIT_WORDS[why]}${end}`;
}

/** What a run says while it waits: «مستنية الوكيل · لحد …». The words are fixed, so a screen can tell a waiting run from its summary. */
export const waitingSummary = (summary: string | null | undefined): WaitWhy | null => {
  const t = summary ?? "";
  if (t.startsWith(WAIT_WORDS.connection)) return "connection";
  if (t.startsWith(WAIT_WORDS.laptop)) return "laptop";
  // «بالدور» alone or with its end («بالدور · لحد …», «بالدور — المنفّذ مشغول»); the engine's own «بالدور عند المحرّك» is another line
  if (/^بالدور(?:\s*[—·]|$)/.test(t)) return "queue";
  return t.startsWith(WAIT_WORDS.agent) ? "agent" : null;
};
