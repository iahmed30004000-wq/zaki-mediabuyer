/**
 * THE TASK SHEET («ورقة المهمة», T10 · D169) — pure. What the owner opens a task for: step by step, who starts each one, who it hands to, where its result is written, how long it should take, and the rules that are
 * special to it, in full. The fields live on the steps of the drawing (`graph`, Json: all optional, so every old drawing stays valid) and on the job (`rules`, `expectedMin`). The code adds the minutes up and says what is
 * missing; the model never does.
 *
 * Nothing here names a person, a chat, a store or a key: who is «person:<key>» is a key of the team directory (data), a topic is named as the owner wrote it in «الإعدادات ← الإشعارات ← تيليجرام».
 */
import { z } from "zod";
import { missingTopicSentence, knownTopic, type TopicBook } from "./telegram-topics";
import type { WfGraph, WfNode } from "./workflow";

/** Where a step writes its result: a Telegram topic (by name, from the register), a Workspace card, a sheet, or the site itself. */
export const RESULT_KINDS = ["telegram_topic", "ws_card", "sheet", "site"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];
export const RESULT_KIND_WORDS: Record<ResultKind, string> = { telegram_topic: "توبيك تيليجرام", ws_card: "كرت الورك سبيس", sheet: "شيت", site: "الموقع" };

/** Who may start a step on its own: Claude, Muse, the site, or a person of the directory (`person:<actor key>`). */
export const STARTED_BY_FIXED = ["claude", "muse", "site"] as const;
export const ACTOR_KEY_RE = /^[a-z][a-z0-9_-]{1,31}$/;
/** Whom a step hands over to: an actor key, «site» or «owner» (the owner, on his own screen). */
export const HANDOFF_FIXED = ["site", "owner"] as const;

export const MAX_STEP_MIN = 10_080; // a week: nothing a step waits for is longer
export const MAX_STEP_RULES = 4_000;
export const MAX_JOB_RULES = 8_000;

export const StartedBySchema = z.string().trim().regex(/^(claude|muse|site|person:[a-z][a-z0-9_-]{1,31})$/, "مين بيبلّش: claude أو muse أو site أو person:<مفتاح الموظف>");
export const HandoffToSchema = z.string().trim().regex(ACTOR_KEY_RE, "لمين بيسلّم: مفتاح (حروف صغيرة وأرقام) أو site أو owner");
export const ResultToSchema = z
  .object({
    kind: z.enum(RESULT_KINDS),
    /** the name the owner knows it by («المشاكل» for a topic, the card's title, the sheet's name) */
    name: z.string().trim().min(1).max(80),
    /** an optional pointer (a tab of the sheet, a card id…), never a key or a customer's detail */
    ref: z.string().trim().max(200).optional(),
  })
  .strict();
export type ResultTo = z.infer<typeof ResultToSchema>;
export const StepMinSchema = z.number().int().min(1).max(MAX_STEP_MIN);

/** The sheet fields of a step. A step made again from its piece (the owner changed its words, an agent pushed its list) keeps them: the sheet is the owner's, not the piece's. */
export const SHEET_FIELDS = ["startedBy", "handoffTo", "resultTo", "expectedMin", "rules"] as const;

/** `node` with the sheet fields of `from` that it does not carry itself (never overwrites what `node` says). */
export function carrySheet(from: WfNode, node: WfNode): WfNode {
  let out = node;
  for (const k of SHEET_FIELDS) if (from[k] !== undefined && node[k] === undefined) out = { ...out, [k]: from[k] };
  return out;
}

// ───────────────────────────── reading the sheet ─────────────────────────────

/** What a step says about itself, with nothing invented: «—» is the screen's word for a field that is not written. */
export interface SheetStep {
  n: number;
  id: string;
  title: string;
  type: WfNode["type"];
  startedBy: string | null;
  handoffTo: string | null;
  resultTo: ResultTo | null;
  expectedMin: number | null;
  rules: string | null;
  /** the step is switched off: it stays on the sheet, not in the total */
  off: boolean;
}

/** The nodes of the drawing in the order the work goes (the order of `graph.nodes` when the arrows say nothing). */
export function sheetSteps(graph: WfGraph): SheetStep[] {
  const next = new Map<string, string[]>();
  const hasIn = new Set<string>();
  for (const e of graph.edges) {
    next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
    hasIn.add(e.to);
  }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const order: WfNode[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    const n = byId.get(id);
    if (!n) return;
    seen.add(id);
    order.push(n);
    for (const to of next.get(id) ?? []) walk(to);
  };
  for (const n of graph.nodes) if (!hasIn.has(n.id)) walk(n.id);
  for (const n of graph.nodes) walk(n.id);
  return order.map((n, i) => ({
    n: i + 1,
    id: n.id,
    title: n.label,
    type: n.type,
    startedBy: n.startedBy ?? null,
    handoffTo: n.handoffTo ?? null,
    resultTo: n.resultTo ?? null,
    expectedMin: n.expectedMin ?? null,
    rules: n.rules?.trim() ? n.rules.trim() : null,
    off: !!n.disabled,
  }));
}

export interface SheetTotal {
  /** the sum of the steps that say their minutes (switched-off steps are out); null when no step says any */
  sum: number | null;
  /** how many switched-on steps say their minutes, out of how many switched-on steps */
  counted: number;
  of: number;
  /** the sum is partial: some steps say nothing, so it is «at least» */
  partial: boolean;
}

/** The minutes of the steps added up BY CODE. A step that says nothing is not counted as zero: the total says «at least» and how many are missing. */
export function sumExpectedMin(graph: WfGraph): SheetTotal {
  const on = graph.nodes.filter((n) => !n.disabled && n.type !== "trigger");
  const said = on.filter((n) => typeof n.expectedMin === "number");
  return { sum: said.length ? said.reduce((s, n) => s + (n.expectedMin as number), 0) : null, counted: said.length, of: on.length, partial: said.length > 0 && said.length < on.length };
}

/** «45 دقيقة» · «ساعة و15 دقيقة» · «ساعتين» · «—» for nothing written. */
export function minutesWords(min: number | null | undefined): string {
  if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return "—";
  const m = Math.round(min);
  if (m < 60) return m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : `${m} ${m <= 10 ? "دقايق" : "دقيقة"}`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hw = h === 1 ? "ساعة" : h === 2 ? "ساعتين" : `${h} ${h <= 10 ? "ساعات" : "ساعة"}`;
  return r ? `${hw} و${r} ${r <= 10 ? "دقايق" : "دقيقة"}` : hw;
}

// ───────────────────────────── what is missing (never guessed) ─────────────────────────────

export interface SheetGap {
  step?: string;
  /** one sentence, in the owner's words */
  text: string;
}

/**
 * What the sheet cannot say yet. A result topic named on a step that the register does not know is not an error (the owner may be about to write it): it is the sentence «ناقص: توبيك «…» — ضيفه من الإعدادات ← تيليجرام».
 * Without a register (`book` null) nothing is said about topics: the page that has none does not guess.
 */
export function sheetGaps(graph: WfGraph, book: TopicBook | null): SheetGap[] {
  const out: SheetGap[] = [];
  if (!book) return out;
  for (const n of graph.nodes) {
    const r = n.resultTo;
    if (r?.kind === "telegram_topic" && !knownTopic(book, r.name)) out.push({ step: n.id, text: missingTopicSentence(r.name) });
  }
  return out;
}

/**
 * The names a step uses for people must be real ones of the directory. `known` is the set of actor keys (the directory is data). «site» and «owner» are always real; «claude» and «muse» are the two agents the
 * site always knows. Returns the refusal in Arabic, or null. Only fields that are written are looked at: an old drawing is never refused.
 */
export function sheetRefusal(graph: WfGraph, known: ReadonlySet<string>): string | null {
  const real = (k: string) => (HANDOFF_FIXED as readonly string[]).includes(k) || (STARTED_BY_FIXED as readonly string[]).includes(k) || known.has(k);
  for (const n of graph.nodes) {
    const where = `الخطوة «${n.label.slice(0, 40)}»: `;
    if (n.startedBy?.startsWith("person:") && !known.has(n.startedBy.slice(7))) return `${where}الموظف «${n.startedBy.slice(7)}» مش موجود بالفريق`;
    if (n.handoffTo && !real(n.handoffTo)) return `${where}«${n.handoffTo}» مش موجود بالفريق`;
  }
  return null;
}

/** Every free text a sheet carries (the job's rules and what the steps say), for the privacy check: no customer detail and no key goes in. */
export const sheetTexts = (g: WfGraph, jobRules?: string | null): string[] => [jobRules ?? "", ...g.nodes.flatMap((n) => [n.rules ?? "", n.resultTo?.name ?? "", n.resultTo?.ref ?? ""])];

// ───────────────────────────── words for the screen ─────────────────────────────

/** The words of a person/agent key on the sheet: the directory's name when it has one (data), else the plain word the owner knows. `names` is key → name from the directory. */
export function whoWords(value: string | null | undefined, names: Readonly<Record<string, string>> = {}): string {
  if (!value) return "—";
  const key = value.startsWith("person:") ? value.slice(7) : value;
  if (key === "site") return "الموقع";
  if (key === "owner") return names.owner ?? "المالك";
  if (key === "claude") return names.claude ?? "Claude";
  if (key === "muse") return names.muse ?? "ميوز";
  return names[key] ?? key;
}

/** «توبيك: المشاكل» — where a step writes, in the owner's words; «—» when nothing is written. */
export function resultWords(r: ResultTo | null | undefined): string {
  return r ? `${RESULT_KIND_WORDS[r.kind]}: ${r.name}` : "—";
}

/** True when the two drawings differ only in the sheet fields (nothing the task does changed): the save writes them in place and the version stays (so a passed «جرّب» still counts). */
export function sheetOnlyChange(prev: WfGraph, next: WfGraph): boolean {
  const proj = (g: WfGraph) => JSON.stringify(g.nodes.map((n) => [n.id, ...SHEET_FIELDS.map((k) => n[k] ?? null)]));
  return proj(prev) !== proj(next);
}

/** The ids of the steps whose sheet fields differ between two drawings (a step that is new counts when it carries any). */
export function sheetChangedSteps(prev: WfGraph, next: WfGraph): string[] {
  const proj = (n: WfNode | undefined) => JSON.stringify(SHEET_FIELDS.map((k) => n?.[k] ?? null));
  const before = new Map(prev.nodes.map((n) => [n.id, n]));
  return next.nodes.filter((n) => proj(n) !== proj(before.get(n.id))).map((n) => n.id);
}

/** The mark in `Workflow.ownerEdited` that says «the owner edited this step's sheet by hand»: a push of the agent's map does not write over it. */
export const sheetMark = (stepId: string): string => `sheet:${stepId}`;
export const sheetMarkedSteps = (ownerEdited: readonly string[]): Set<string> => new Set(ownerEdited.filter((m) => m.startsWith("sheet:")).map((m) => m.slice(6)));

/** D210 · و: what one step says on its own sheet when it is opened in place — all in words, from the same fields the sheet table showed (so nothing the table said is lost when the table goes). */
export interface StepSheetInfo {
  /** who starts it · to whom it hands · where its result is written (words, «—» when nobody wrote it) */
  by: string;
  to: string;
  result: string;
  /** the missing-topic sentence when the result names a topic the register does not know */
  gap: string | null;
  /** the expected minutes written by hand (null: nobody wrote) and the real average from the run log (null: no run yet) */
  expectedMin: number | null;
  actualMin: number | null;
}

/** The sheet of every step by its node id (the start has none). Pure: the names, the register and the actuals come in as data. */
export function stepSheetInfo(graph: WfGraph, names: Readonly<Record<string, string>>, book: TopicBook | null, actual: { steps: Readonly<Record<string, { min: number } | undefined>> }): Record<string, StepSheetInfo> {
  const gapOf = new Map(sheetGaps(graph, book).map((g) => [g.step, g.text]));
  const out: Record<string, StepSheetInfo> = {};
  for (const s of sheetSteps(graph)) {
    if (s.type === "trigger") continue;
    out[s.id] = { by: whoWords(s.startedBy, names), to: whoWords(s.handoffTo, names), result: resultWords(s.resultTo), gap: gapOf.get(s.id) ?? null, expectedMin: s.expectedMin, actualMin: actual.steps[s.id]?.min ?? null };
  }
  return out;
}
