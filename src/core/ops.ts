/**
 * THE OPERATIONS NUMBERS (docs/rebuild/06-dashboards.md §4): the funnel an order walks, and the flag beside a team member. Pure. Nothing here has
 * a number of its own: the limits that decide a flag are the owner's (`ops.rules`), and until he writes them there is no flag at all.
 */

export interface FunnelInput {
  ordersIn: number | null;
  confirmed: number | null;
  /** from the shipments check's own numbers (`metrics.landed`); null hides the step */
  landed: number | null;
  shippedOrders: number | null;
  delivered: number | null;
}

export interface FunnelStep {
  key: "in" | "confirmed" | "landed" | "shipped" | "delivered";
  label: string;
  value: number | null;
  /** the share of the step before it (one decimal), or null when either is unknown or the one before is zero */
  pctOfPrev: number | null;
}

const ROUND1 = (n: number) => Math.round(n * 10) / 10;

/** دخل ← مؤكد ← نزل على الشحن ← انشحن ← تسلّم. The «landed» step is left out when it is not known (no guess). Each carries its share of the step before. */
export function funnel(i: FunnelInput): FunnelStep[] {
  const raw: Omit<FunnelStep, "pctOfPrev">[] = [
    { key: "in", label: "دخل", value: i.ordersIn },
    { key: "confirmed", label: "مؤكد", value: i.confirmed },
    ...(i.landed !== null ? [{ key: "landed" as const, label: "نزل على الشحن", value: i.landed }] : []),
    { key: "shipped", label: "انشحن", value: i.shippedOrders },
    { key: "delivered", label: "تسلّم", value: i.delivered },
  ];
  return raw.map((s, n) => {
    const prev = n ? raw[n - 1]!.value : null;
    return { ...s, pctOfPrev: s.value !== null && prev !== null && prev > 0 ? ROUND1((s.value / prev) * 100) : null };
  });
}

/** The owner's limits for the flags. All empty by default: no limit written = no flag. */
export interface OpsRules {
  /** more than this stuck over 48 hours = «عالق كتير» */
  stuckMax: number | null;
  /** how far above the team's median «ما ردّ» rate counts as high (a share, e.g. 0.1 = 10 points) */
  noAnswerMargin: number | null;
  /** fewer than this many days of numbers = «جديد» */
  newDays: number | null;
  /** step 10-C: the team's numbers are «قديمة» when the last fill is older than this many minutes; null (he cleared it) = never said so. Not written yet = `DEFAULT_TEAM_STALE_MIN` */
  teamStaleMin: number | null;
  /** step 10-C: the key of the task that fills the team's numbers (he types it; empty = the page asks him to say which) */
  teamFillTask: string;
}
/** What «قديمة» means until the owner writes his own number (minutes). A starting point he changes in the settings, not a limit of the business. */
export const DEFAULT_TEAM_STALE_MIN = 120;
export const EMPTY_OPS_RULES: OpsRules = { stuckMax: null, noAnswerMargin: null, newDays: null, teamStaleMin: DEFAULT_TEAM_STALE_MIN, teamFillTask: "" };

export function readOpsRules(v: unknown): OpsRules {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
  return {
    stuckMax: n(o.stuckMax),
    noAnswerMargin: n(o.noAnswerMargin),
    newDays: n(o.newDays),
    // not written at all → the starting point; written as empty → none
    teamStaleMin: "teamStaleMin" in o ? (o.teamStaleMin === null ? null : (n(o.teamStaleMin) ?? 0) >= 1 ? n(o.teamStaleMin) : DEFAULT_TEAM_STALE_MIN) : DEFAULT_TEAM_STALE_MIN,
    teamFillTask: typeof o.teamFillTask === "string" ? o.teamFillTask.trim().slice(0, 60) : "",
  };
}

/** The share of what the person pulled («مسكات») that was confirmed in the same days. Nothing pulled (or nothing known) is «—», never zero. */
export function teamRate(p: { confirmed: number | null; claims: number | null }): number | null {
  return p.claims && p.confirmed !== null ? p.confirmed / p.claims : null;
}

/** «مؤكد X من ممسوك Y»: the base of the rate, said with its own numbers (for the «ليش؟»). */
export const teamRateWhy = (p: { confirmed: number | null; claims: number | null }): string | null => (teamRate(p) === null ? null : `مؤكد ${p.confirmed} من ممسوك ${p.claims}`);

export interface TeamFreshness {
  /** «آخر تعبئة 14:05» (today), «آخر تعبئة أمس 22:10», «آخر تعبئة 12/12 09:30»; «لسا ما انعبّت أرقام» when the window holds none */
  line: string;
  /** older than the owner's limit, for a window that reaches today */
  stale: boolean;
}

const HM = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
const DAY = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * When the team's rows were last filled, said every time, and whether that is older than the owner's limit. Only a window that reaches today can be «قديمة»: a closed window is as old as it is. No fill in the window → no claim of age.
 */
export function teamFreshness(filledAt: string | null, now: Date, limitMin: number | null, reachesToday: boolean): TeamFreshness {
  // nothing ever filled, for a window that reaches today, is the oldest the numbers can be: the warning shows (and a closed window claims no age)
  if (!filledAt) return { line: "لسا ما انعبّت أرقام لهالأيام", stale: reachesToday && limitMin !== null };
  const at = new Date(filledAt);
  const today = DAY(now);
  const day = DAY(at);
  const yesterday = DAY(new Date(now.getTime() - 86_400_000));
  const when = day === today ? HM(at) : day === yesterday ? `أمس ${HM(at)}` : `${day.slice(8)}/${day.slice(5, 7)} ${HM(at)}`;
  const ageMin = (now.getTime() - at.getTime()) / 60_000;
  return { line: `آخر تعبئة ${when}`, stale: reachesToday && limitMin !== null && ageMin > limitMin };
}

export type FlagKey = "new" | "stuck" | "noanswer" | "fine";
export interface PersonFlag {
  key: FlagKey;
  label: string;
  tone: "ok" | "warn" | "danger" | "info";
}

const FLAGS: Record<FlagKey, PersonFlag> = {
  new: { key: "new", label: "جديد", tone: "info" },
  stuck: { key: "stuck", label: "عالق كتير", tone: "danger" },
  noanswer: { key: "noanswer", label: "ما ردّ عالي", tone: "warn" },
  fine: { key: "fine", label: "منيح", tone: "ok" },
};

export interface PersonInput {
  claims: number | null;
  noAnswer: number | null;
  stuck48h: number | null;
  /** how many days of numbers the person has */
  daysOfData: number;
}

/** The share of the claims that did not answer, or null when it cannot be said. */
export const noAnswerRate = (p: Pick<PersonInput, "claims" | "noAnswer">): number | null => (p.claims && p.noAnswer !== null ? p.noAnswer / p.claims : null);

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * The flag beside a person: «جديد» (fewer days of numbers than the owner said) → «عالق كتير» (stuck over his limit) → «ما ردّ عالي» (the «ما ردّ»
 * rate above the team's median by his margin) → «منيح» (checked, nothing). No limit written (all three empty) = no flag; a limit that is missing is skipped.
 */
export function personFlag(p: PersonInput, teamMedianNoAnswer: number | null, rules: Pick<OpsRules, "stuckMax" | "noAnswerMargin" | "newDays">): PersonFlag | null {
  if (rules.stuckMax === null && rules.noAnswerMargin === null && rules.newDays === null) return null;
  if (rules.newDays !== null && p.daysOfData < rules.newDays) return FLAGS.new;
  if (rules.stuckMax !== null && p.stuck48h !== null && p.stuck48h > rules.stuckMax) return FLAGS.stuck;
  const rate = noAnswerRate(p);
  if (rules.noAnswerMargin !== null && rate !== null && teamMedianNoAnswer !== null && rate > teamMedianNoAnswer + rules.noAnswerMargin) return FLAGS.noanswer;
  return FLAGS.fine;
}
