/**
 * LEGO · L16 — «كيف نوصل؟» FROM THE ASSISTANT: the question the assistant is asked (the goal, its pace, the systems that are connected, the desks), and what is made of its answer. Pure. The assistant only proposes a draft task built
 * from pieces; nothing runs before the owner says yes, and a plan that would change or send anything has an approval piece before the first thing that does. The fixed template (`planFor`) stays as the fallback when the
 * assistant is not connected or gives nothing sound.
 */
import { SET_LABEL_AR } from "./set-labels";
import { PERIOD_THIS, isSiteNumber, type GoalReading } from "./goals";
import type { DraftStep, JobDraft } from "./job-draft";
import { pieceStep } from "./job-draft";
import { pieceDef } from "./pieces";
import { shortResult } from "./piece-run";
import type { SetKey } from "./numbers";

/** Pieces that change something or send something outside: a plan with one of them asks the owner first. */
export const DOING_PIECES: ReadonlySet<string> = new Set(["act", "actif", "post", "publish", "upload", "msg", "rows", "save", "card", "hand", "draft"]);

export interface PlanContext {
  /** the one who carries the task out (a key of the directory) */
  assignee: string;
  /** the connected systems the owner has, with what each can do */
  systems: readonly { name: string; capabilities: readonly string[] }[];
  /** the active agents, in the order of their desks */
  desks: readonly { name: string; thinks: boolean }[];
  /** the last day of the period (an Amman day key) */
  until: string;
}

export interface GoalFacts {
  name: string;
  counts: string;
  unit: string | null;
  target: number;
  period: string;
}

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const n = (v: number | null) => (v === null ? "مش معروف" : nf.format(v));
export const goalWords = (counts: string): string => (isSiteNumber(counts) ? (SET_LABEL_AR[counts as SetKey] ?? counts) : counts.replace(/^counter:/, ""));

/** What the assistant is asked: a task that follows the goal, in the words `draft_job` needs (who, when, what), with the facts the owner's own numbers give. */
export function planQuestion(g: GoalFacts, r: GoalReading, ctx: PlanContext): string {
  const per = PERIOD_THIS[g.period as keyof typeof PERIOD_THIS] ?? "";
  const unit = g.unit ? ` ${g.unit}` : "";
  return [
    `اعمل مهمة اسمها «نلحق هدف ${g.name}». المنفّذ: ${ctx.assignee}. إيمتى: كل 6 ساعات لحد ${ctx.until} الساعة 23:59.`,
    `الهدف: نوصل ${nf.format(g.target)}${unit} (${goalWords(g.counts)}) ${per}. وصلنا ${n(r.reached)}، والمتوقع هلق ${n(r.expected)}، ولازم ${n(r.neededPerDay)} باليوم.`,
    ctx.systems.length ? `الأنظمة المربوطة عندي: ${ctx.systems.slice(0, 14).map((s) => `${s.name} (${s.capabilities.join("، ")})`).join(" · ")}.` : "ما في أنظمة مربوطة.",
    ctx.desks.length ? `المكاتب: ${ctx.desks.slice(0, 10).map((d) => `${d.name}${d.thinks ? " (بيفكّر)" : ""}`).join(" · ")}.` : "",
    "الخطوات: قطع تتابع الهدف وتقترح شو نعمل عشان نلحقه، من الأنظمة والمكاتب اللي فوق بس، وتبلّغني. ما تنفّذ شي من عندك: أي قطعة بتغيّر أو بتبعت لازم تسبقها «استنّى موافقتي».",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1800);
}

/**
 * The draft as the site makes it of what the assistant proposed: its pieces and name are kept; the time is the site's own (every six hours until the period ends); an approval piece is put before the first piece that changes or sends
 * anything when there is none before it. Null when the draft has no pieces or one that is not a piece of the catalog (the template is used instead).
 */
export function shapePlan(draft: JobDraft | null, goal: GoalFacts, ctx: Pick<PlanContext, "until" | "assignee">, untilIso: string): JobDraft | null {
  if (!draft || !draft.steps.length) return null;
  if (draft.steps.some((s) => !s.piece || !pieceDef(s.piece))) return null;
  const steps: DraftStep[] = [];
  let gated = false;
  for (const s of draft.steps) {
    if (s.piece === "approve") gated = true;
    if (!gated && s.piece && DOING_PIECES.has(s.piece)) {
      steps.push(pieceStep("approve", { slots: { text: "الخطة قبل ما نبدأ" }, otherwise: "وقّف" }));
      gated = true;
    }
    steps.push(s);
  }
  return { ...draft, name: (draft.name?.trim() || `نلحق هدف ${goal.name}`).slice(0, 60), assigneeKey: draft.assigneeKey || ctx.assignee, domain: "ads", when: { kind: "window", everyHours: 6, until: untilIso }, steps };
}

/** The plan as lines for the decision card: the sentences of its pieces. */
export const planLines = (steps: readonly DraftStep[]): string => steps.map((s, i) => `${i + 1}. ${s.text}`).join("\n");

/** Why the plan, in a line for the card. */
export const planWhy = (g: GoalFacts, r: GoalReading): string => shortResult(`متأخرين عن هدف «${g.name}» ${PERIOD_THIS[g.period as keyof typeof PERIOD_THIS] ?? ""}. لازم ${n(r.neededPerDay)} باليوم.`) ?? "";
