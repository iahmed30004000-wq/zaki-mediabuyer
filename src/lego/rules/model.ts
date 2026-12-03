/**
 * LANE P3-rules — the model the rules screen and the goals strip read: the mockup's `Rule` / `Seg` / `Goal` (src/lego/types.ts) with what the SITE adds to each (the slot a chip fills, the raw value, the goal's key, its real reading).
 * Every added field is OPTIONAL on the mockup's shape, so the lead's types stay the contract: a `RuleX` is a `Rule`, a `GoalRow` is a `Goal`. Pure: no React, no server.
 */
import type { SlotSpec } from "@/core/pieces";
import type { Goal, LegoGoals, LegoRules, Rule, RuleShape, Seg } from "../types";

/** A chip of a rule sentence: the mockup's `Seg` plus the site's slot (which word of the sentence), its spec (how it is edited) and its raw value (what the server stores; `v` is what is shown). */
export interface SegX extends Seg {
  slot: string;
  spec: SlotSpec;
  /** the stored value; null = the word is still empty («…») */
  raw: string | null;
}

/** A rule as the screen reads it. */
export interface RuleX extends Rule {
  seg: Array<string | SegX>;
  /** the id the server knows it by (same as `id`) */
  key: string | null;
  /** the stored words of the sentence, exactly as the server has them */
  segs: { slot: string; value: string }[];
  /** the stored «وإذا انكسرت» (null = not set) */
  thenRaw: string | null;
  /** the sentence as plain Arabic (what an agent reads; the delete toast and the aria labels) */
  text: string;
}

/** The people / agents a rule can name («ممنوع على …»), from the site's directory. */
export interface RuleActor {
  key: string;
  name: string;
  kind: "person" | "agent";
}

/** The rules screen's data (`mapRules`) with what the screen needs besides the rules. */
export interface LegoRulesX extends LegoRules {
  rules: RuleX[];
  /** the people / agents offered in «على مين؟» (left out when there are none) */
  actors?: RuleActor[];
}

// ───────────────────────────── goals ─────────────────────────────

export type GoalStX = "done" | "ahead" | "pace" | "behind" | "unknown";

/** The arithmetic of a goal as the site's `readGoal` gives it (src/core/goals.ts), in the shape of the mockup's `gcalc` (types.ts `GoalCalc`) — with «not known» as null (never 0). */
export interface GoalCalcX {
  /** days in the period */
  P: number;
  T: number;
  el: number;
  got: number | null;
  exp: number | null;
  /** 0..100 */
  pct: number;
  /** 0..100: where the pace line is */
  epct: number;
  st: GoalStX;
  /** the line under the bar, already worded («—» when nothing is known) */
  line: string;
}

/** A goal as the strip reads it: the mockup's `Goal` + the site's key and words. */
export interface GoalRow extends Goal {
  /** the server's key (the URL of PATCH / DELETE) */
  key?: string;
  /** the goal's own name («طلبات مؤكدة») */
  name?: string;
  /** the number it counts: a key of the site's numbers or of a counter (src/core/numbers.ts) */
  counts?: string;
  /** `day` · `week` · `month` */
  period?: string;
  /** the product code it is limited to, or `all` */
  scope?: string;
  /** `notify` · `plan` · `task` */
  ifBehind?: string;
  ifBehindTask?: string | null;
  enabled?: boolean;
  /** the real reading; absent (a hand-made sample) → the strip uses the mockup's formula */
  calc?: GoalCalcX;
  /** where the number comes from, as the badge says it */
  source?: string;
}

/** What the strip needs to edit a goal (owner only): the words each chip offers. */
export interface GoalEditing {
  /** every number a goal can count: `[key, plain Arabic label]` */
  counts: [string, string][];
  /** the tasks «شغّل مهمة» can start: `[key, name]` */
  tasks: [string, string][];
  /** the products a goal can be limited to: `[code, label]` */
  products: [string, string][];
  /** the countries a goal can be for (T11 · D181): `[code, plain Arabic name]`; each is offered as «كل <البلد>» */
  countries?: [string, string][];
}

export interface LegoGoalsX extends LegoGoals {
  goals: GoalRow[];
  /** the viewer may add / change / delete goals */
  canEdit?: boolean;
  edit?: GoalEditing;
}

// ───────────────────────────── the mockup's words ─────────────────────────────

/** `GPER` (data.js:236): the period words and their days. */
export const GPER: Record<string, number> = { يومي: 1, أسبوعي: 7, شهري: 30 };

/** `RS[k].n` · `.ic` · `.ex` (data.js:203–211): the title, the icon and the example line of each shape. The site has no Arabic title per shape, so they are the mockup's own; an example is kept only if the site's sentence can really say it (the mockup's «خلال 30 يوم» is the site's «خلال شهر»). */
export const RULE_NAMES: Record<string, { n: string; ic: string; ex: string }> = {
  ban: {
    n: "ممنوع شي معيّن",
    ic: "prohibit",
    ex: "ممنوع المحتوى اللي بلده الهند",
  },
  banact: {
    n: "ممنوع على منفّذ",
    ic: "hand-palm",
    ex: "ممنوع على أي منفّذ تسجيل الخروج من أي موقع",
  },
  once: {
    n: "ممنوع التكرار",
    ic: "copy-simple",
    ex: "ممنوع يتكرر نفس المنتج خلال شهر",
  },
  halt: {
    n: "وقّف كل شي إذا",
    ic: "warning-octagon",
    ex: "وقّف كل شي إذا طلع تحذير نشاط غير عادي بأي موقع",
  },
  must: {
    n: "لازم يكون",
    ic: "check-circle",
    ex: "لازم كل رسالة يكون فيها رابط فيديو",
  },
  mix: {
    n: "نسبة على الأقل",
    ic: "chart-pie-slice",
    ex: "لازم 50% على الأقل من المصادر تكون عربية",
  },
  time: {
    n: "بوقت محدد بس",
    ic: "clock",
    ex: "أي قطعة بدها موافقتي بس بين 14:00 و23:00",
  },
  appr: {
    n: "لازم بموافقتي",
    ic: "seal-check",
    ex: "حملة جديدة لازم بموافقتي",
  },
  limit: { n: "حد رقمي", ic: "gauge", ex: "إذا تكلفة الطلب أكتر من 5" },
};
/** The icon of a shape the table above does not know (never happens for the nine shapes of A.7). */
export const RULE_FALLBACK = { n: "قاعدة", ic: "shield-check", ex: "" };

/** `RS[k].then` (data.js:203–211): what «وإذا انكسرت» starts as for a new rule of each shape — all of them words the site knows (`BREAK_ACTIONS`); the mockup's «كمّل من المصادر العربية» is the site's «كمّل من غيره». */
export const RULE_THEN: Record<string, string> = {
  ban: "ارفضه وكمّل",
  banact: "وقّف وارجع لـClaude",
  once: "ارفضه وكمّل",
  halt: "وقّف وارجع لـClaude",
  must: "ارفضه وكمّل",
  mix: "كمّل من غيره",
  time: "أجّله للوقت المسموح",
  appr: "اسألني",
  limit: "نبّهني بس",
};

/** `VAL` (data.js:198): the words a chip can take once the word before it is chosen — «اللي» + «بلده» → «الهند · أي بلد مش عربي · الصين». They are suggestions (the value of «ممنوع» is free text on the site). */
export const RULE_VAL: Record<string, string[]> = {
  بلده: ["الهند", "أي بلد مش عربي", "الصين"],
  لغته: ["مش عربية", "إنجليزي", "هندي"],
  فئته: ["عطور ومكياج", "أدوية بوصفة", "إلكترونيات"],
  عمره: ["أقدم من 30 يوم", "أقدم من 90 يوم"],
  فيه: ["اسم أو رقم زبون", "ادعاء علاج", "سعر مش من عروض الـOMS", "رابط خارجي"],
};

/** The percents a «نسبة» chip offers (data.js:209 `C('50%',['30%','50%','70%','90%'],1)`). */
export const PERCENTS = ["30", "50", "70", "90"];

/** «—» is how an unknown number is written (never 0, never a guess). */
export const DASH = "—";

/** `fmt` (app.js:140), kept for whole numbers, with one decimal for the small ones (a cost of 3.4 is not 3). */
export const fmtN = (n: number): string =>
  new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1,
  }).format(n);

/** The mockup's own formula (app.js:141 `gcalc`), used ONLY for a goal that carries no real reading (a hand-made sample): the site's goals always bring `calc` from `readGoal`. */
export function gcalcSample(g: Goal): GoalCalcX {
  const P = GPER[g.per] || 7;
  const T = +g.target || 0;
  const el = Math.min(Math.max(g.el, 0.1), P);
  if (g.got === null)
    return {
      P,
      T,
      el,
      got: null,
      exp: null,
      pct: 0,
      epct: 0,
      st: "unknown",
      line: DASH,
    };
  const got = g.got;
  const exp = (T * el) / P;
  const left = Math.max(P - el, 0.1);
  const st: GoalStX = got >= T ? "done" : got >= exp * 1.03 ? "ahead" : got >= exp * 0.95 ? "pace" : "behind";
  const need = Math.max(0, (T - got) / left);
  const line = st === "done" ? "خلص الهدف قبل وقته" : P === 1 ? `باقي ${fmtN(T - got)} لآخر اليوم` : `لازم ${fmtN(need)} ${"باليوم"}، وإحنا على ${fmtN(got / el)}`;
  return {
    P,
    T,
    el,
    got,
    exp,
    pct: T ? Math.min(100, (got / T) * 100) : 0,
    epct: T ? Math.min(100, (exp / T) * 100) : 0,
    st,
    line,
  };
}

/** `GST` (app.js:143): the class and the word of each state. */
export const GOAL_ST: Record<GoalStX, [string, string]> = {
  done: ["s-ok", "وصلنا"],
  ahead: ["s-ok", "سابقين"],
  pace: ["s-work", "ماشيين صح"],
  behind: ["s-bad", "متأخرين"],
  unknown: ["", "مش معروف"],
};

/** The mockup's chip words for the goal (data.js:237–239 `GUNIT` · `GON` · `GIF`) are replaced by the site's own lists (see `GoalEditing`); the title of each pick sheet is the mockup's (app.js:407). */
export const GOAL_CHIP_TITLE = {
  per: "كل قديش؟",
  target: "قديش الرقم؟",
  unit: "شو بنعدّ؟",
  on: "على شو؟",
  ifb: "وإذا تأخرنا؟",
} as const;

export type RuleShapeMapX = Record<string, RuleShape>;
