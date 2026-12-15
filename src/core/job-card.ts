/**
 * THE JOB CARD (step 17 · the assistant as a doer) — the pure half.
 *
 * The owner asks in his own words. Before anything that CHANGES something runs, the assistant makes a card: what it understood, whether the job only shows
 * something or changes something, and up to three PATHS to carry it out — each one from the fixed list below, which the CODE wrote. The model only picks
 * keys from that list and says why; it never writes a tool name, a target, an amount or a limit onto a card, and every number a path touches is checked
 * by that path's own tool (the ChangeSet simulation, the task checks) exactly as the button on the screen would. Four stages: asked · the chosen path ·
 * running · the result.
 *
 * What this does NOT do (the rule it keeps, sentence by sentence — CLAUDE.md «الموديل بيفسّر بس، وما بيلمس ميتا ولا بيشوف توكن» and spec 11.1 «an agent only ever suggests»):
 *   • the model still touches nothing on Meta: the `meta_change` path ends in a proposal that waits for the owner's yes on the site;
 *   • the model still never sees a token: the card holds words and a path key, nothing else;
 *   • nothing here starts a job by itself: the loop runs only for a person signed in to the site, and the card is a plan, not a trigger.
 */
import { can, type RoleKey } from "./roles";

export type PathKey = "show_numbers" | "team_task" | "meta_change" | "job_draft";
export type Effect = "shows" | "changes";
/** none: once, now · later: once, at a time · repeat: again and again */
export type Repeat = "none" | "later" | "repeat";
export type Stage = "planned" | "proposed" | "done" | "failed";

export interface PathDef {
  key: PathKey;
  label: string;
  effect: Effect;
  /** who carries it out, in the owner's words */
  who: string;
  /** the one tool that carries it out (a read path has none of its own: the read tools answer) */
  tool: "propose_change" | "create_task" | "update_task" | "draft_job" | null;
  /** the tools that belong to the path: a changing tool runs only after a card whose path owns it */
  tools: readonly string[];
  /** when it happens */
  when: string;
  /** about how many tokens one run costs the model, as a rule of thumb the code owns */
  tokens: number;
  /** where the result lands */
  lands: string;
  /** the sentence the card says about the gates it goes through */
  gates: string;
  /** what the person asking must hold: the same as the button needs */
  needs: { all: readonly import("./roles").Capability[]; any?: readonly import("./roles").Capability[] };
}

export const PATHS: Readonly<Record<PathKey, PathDef>> = {
  show_numbers: {
    key: "show_numbers",
    label: "اعرض الأرقام",
    effect: "shows",
    who: "المساعد، من نفس أرقام الشاشات",
    tool: null,
    tools: [],
    when: "هلق",
    tokens: 3000,
    lands: "الجواب هون",
    gates: "بس بيقرا — ما بيغيّر شي",
    needs: { all: [], any: ["ads.view", "ops.view"] },
  },
  team_task: {
    key: "team_task",
    label: "مهمة على لوحة الفريق",
    effect: "changes",
    who: "كود الموقع (المساعد بيطلب وهو بينفّذ)",
    tool: "create_task",
    tools: ["create_task", "update_task"],
    when: "هلق",
    tokens: 2000,
    lands: "«المهام ← الفريق»",
    gates: "بنفس فحوصات زر «مهمة جديدة»: المسؤول من دليل الفريق، وصلاحية إدارة المهام",
    needs: { all: ["tasks.manage"] },
  },
  meta_change: {
    key: "meta_change",
    label: "اقتراح تغيير على الإعلانات",
    effect: "changes",
    who: "كود الموقع، بعد موافقتك (المساعد بيقترح بس)",
    tool: "propose_change",
    tools: ["propose_change"],
    when: "بعد موافقتك من «بانتظارك»",
    tokens: 2500,
    lands: "«بانتظارك»",
    gates: "صلاحية الحساب، وخيار الإيقاف، و«مين بينفّذ»، وتجربة التغيير قبل التنفيذ — وما بينتنفّذ شي إلا بموافقتك",
    needs: { all: ["ads.view", "ads.propose"] },
  },
  job_draft: {
    key: "job_draft",
    label: "مهمة بموعد أو بتكرار",
    effect: "changes",
    who: "الموقع أو وكيل، حسب اللي بتختاره",
    tool: "draft_job",
    tools: ["draft_job"],
    when: "بالموعد اللي بتحطو",
    tokens: 6000,
    lands: "مسودة بـ«مهمة جديدة»، وبعد اعتمادك تحت «المهام»",
    gates: "ما بتنحفظ إلا لما تعتمدها إنت من «مهمة جديدة»",
    needs: { all: ["work.create"] },
  },
};

export const PATH_KEYS = Object.keys(PATHS) as PathKey[];
export const isPathKey = (v: string): v is PathKey => (PATH_KEYS as string[]).includes(v);

/** A job that runs by itself and would cost the model more than this in a day asks the owner first. The owner's S2 stop: this is the safe start, a number he can change later. */
/** how many successful runs of its path's tools one card opens */
export const USES_PER_CARD = 3;

/** the weight of a job, in the owner's words (never a token count) */
export const weightAr = (tokens: number): string => (tokens <= 3000 ? "خفيفة" : tokens <= 6000 ? "متوسطة" : "ثقيلة");

export const SELF_RUN_TOKEN_CAP = 20_000;
/** the owner may move his own number inside these walls only (the site refuses a save outside them) */
export const SELF_RUN_CAP_MIN = 1_000;
/** below what the densest repeating job costs in a day (hourly), so no number the owner can type switches the question off for every job */
export const SELF_RUN_CAP_MAX = 100_000;

/** The saved cap, read safely: anything that is not a whole number inside the walls is the safe start (the one above). */
export function selfRunCapOf(raw: unknown): number {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= SELF_RUN_CAP_MIN && raw <= SELF_RUN_CAP_MAX ? raw : SELF_RUN_TOKEN_CAP;
}

/** A save of the cap: a whole number inside the walls, in words the owner reads. */
export function checkSelfRunCap(raw: unknown): { ok: true; cap: number } | { ok: false; message: string } {
  if (typeof raw !== "number" || !Number.isSafeInteger(raw)) return { ok: false, message: "اكتب رقم صحيح" };
  if (raw < SELF_RUN_CAP_MIN || raw > SELF_RUN_CAP_MAX) return { ok: false, message: `الحد بين ${SELF_RUN_CAP_MIN} و${SELF_RUN_CAP_MAX}` };
  return { ok: true, cap: raw };
}
/** the most a repeating job can run in a day, for the estimate (hourly at the densest) */
const RUNS_PER_DAY: Record<Repeat, number> = { none: 1, later: 1, repeat: 24 };

export const estimateDailyTokens = (path: PathKey, repeat: Repeat): number => PATHS[path].tokens * RUNS_PER_DAY[repeat];

/** A job that would run by itself above the cap must wait for the owner (the card says so; a repeating job is only ever a draft he approves himself). */
export const asksFirst = (path: PathKey, repeat: Repeat, cap: number = SELF_RUN_TOKEN_CAP): boolean => repeat !== "none" && !(estimateDailyTokens(path, repeat) <= selfRunCapOf(cap));

/** May this role carry this path out? The same capabilities the button needs. */
export function pathAllowed(path: PathKey, role: RoleKey): boolean {
  const n = PATHS[path].needs;
  return n.all.every((c) => can(role, c)) && (!n.any || n.any.length === 0 || n.any.some((c) => can(role, c)));
}

export interface PathOption {
  path: PathKey;
  why: string;
}

export interface PlanInput {
  asked: string;
  understood: string;
  effect: Effect;
  options: PathOption[];
  chosen: PathKey;
  repeat: Repeat;
}

export type PlanCheck = { ok: true } | { ok: false; message: string };

/** The plan as the model wrote it, against the fixed list and the caller's role. Nothing the model says outside the list gets through. */
export function checkPlan(p: PlanInput, role: RoleKey): PlanCheck {
  // the code prints every number: the model's own words on a card carry none (an amount is written where the tool checks it)
  if (/[0-9٠-٩۰-۹]/.test(`${p.understood} ${p.options.map((o) => o.why).join(" ")}`)) return { ok: false, message: "بلا أرقام بجملة «فهمت» وبسبب كل طريق — الأرقام بتنكتب بأداة التنفيذ وبتنفحص هناك" };
  if (p.options.length < 1 || p.options.length > 3) return { ok: false, message: "بين طريق وتلات طرق" };
  const keys = p.options.map((o) => o.path);
  if (new Set(keys).size !== keys.length) return { ok: false, message: "الطرق لازم تكون مختلفة" };
  if (!keys.includes(p.chosen)) return { ok: false, message: "الطريق المختارة لازم تكون من الطرق اللي عرضتها" };
  const def = PATHS[p.chosen];
  if (def.effect !== p.effect) return { ok: false, message: p.effect === "shows" ? "قلت بس بتعرض، بس هالطريق بتغيّر شي" : "قلت بتغيّر، بس هالطريق بس بتعرض" };
  for (const k of keys) if (!pathAllowed(k, role)) return { ok: false, message: `دورك ما بيسمح بطريق «${PATHS[k].label}»` };
  if (p.repeat !== "none" && p.chosen !== "job_draft") return { ok: false, message: "اللي بيتأجّل أو بيتكرر هو «مهمة بموعد أو بتكرار» بس" };
  return { ok: true };
}

export interface JobCard {
  stage: Stage;
  asked: string;
  understood: string;
  effect: Effect;
  options: { path: PathKey; label: string; why: string }[];
  chosen: PathKey;
  chosenLabel: string;
  gates: string;
  chosenWho: string;
  chosenWhen: string;
  chosenTokens: number;
  chosenLands: string;
  repeat: Repeat;
  /** estimated tokens a day, and whether the owner is asked first */
  dailyTokens: number;
  asksFirst: boolean;
  /** the tool that carries it out, when the model ends up calling it (the loop sets the stage from it) */
  tool: PathDef["tool"];
}

/** The card the panel draws: every word and number on it is the code's, except the owner's own sentence, the model's reading of it and its reasons. */
export function buildCard(p: PlanInput, cap: number = SELF_RUN_TOKEN_CAP): JobCard {
  const def = PATHS[p.chosen];
  return {
    stage: "planned",
    asked: p.asked,
    understood: p.understood,
    effect: p.effect,
    options: p.options.map((o) => {
      const d = PATHS[o.path];
      return { path: o.path, label: d.label, why: o.why };
    }),
    chosen: p.chosen,
    chosenLabel: def.label,
    gates: def.gates,
    chosenWho: def.who,
    chosenWhen: def.when,
    chosenTokens: def.tokens,
    chosenLands: def.lands,
    repeat: p.repeat,
    dailyTokens: estimateDailyTokens(p.chosen, p.repeat),
    asksFirst: asksFirst(p.chosen, p.repeat, cap),
    tool: def.tool,
  };
}

/** The tool names a card lets run: the chosen path's own. Everything else that changes something is refused until a card allows it. */
/** (draft_job is out on purpose: a draft saves nothing; the owner approves it himself) */
export const CHANGING_TOOLS: readonly string[] = PATH_KEYS.flatMap((k) => (PATHS[k].effect === "changes" ? PATHS[k].tools : [])).filter((t) => t !== "draft_job");

export const STAGE_AR: Record<Stage, string> = {
  planned: "الطريق انختارت",
  proposed: "بانتظارك",
  done: "خلص",
  failed: "ما زبط",
};

/** The stage once the question is over: what ran, and how. */
export function stageAfter(card: JobCard, ran: { tool: string; ok: boolean }[], stop: "answered" | "cut" | "refused" | "budget" | "limit" = "answered"): Stage {
  if (card.effect === "shows") return stop === "answered" ? "done" : "planned";
  const mine = ran.filter((r) => PATHS[card.chosen].tools.includes(r.tool));
  if (!mine.length) return "planned";
  if (!mine.some((r) => r.ok)) return "failed";
  // a proposal waits for the owner and a draft saves nothing: neither is «خلص»
  return card.chosen === "meta_change" || card.chosen === "job_draft" ? "proposed" : "done";
}
