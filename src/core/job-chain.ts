/**
 * THE CHAIN OF A TASK («السلسلة», owner's drawing 14/12) — pure. One vertical read of the whole task from data that already exists: the steps with who does each, what it receives, what it does and whom it hands to;
 * the job's rules; the last run with its proof; and every place the result shows with a link. A field nobody wrote is NOT filled in: it comes out as `missing` («ناقص: مين / لمين / شو / رابط») and the screen shows it grey.
 * Nothing here reads a database; the names, the Telegram register and the last run come in as data. No customer data, no key and no chat number leaves this file except the link the owner's register builds.
 */
import { RESULT_KIND_WORDS, resultWords, sheetSteps, whoWords } from "./job-sheet";
import { missingTopicSentence, nameKey, resolveTopic, type TopicBook } from "./telegram-topics";
import type { WfGraph } from "./workflow";

/** a field is the words written, or the sentence that says what is missing (never both, never a guess) */
export type ChainValue = { text: string; missing?: undefined } | { missing: string; text?: undefined };
const has = (text: string | null | undefined, max = 300): string | null => {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};
const val = (text: string | null, missing: string): ChainValue => (text ? { text } : { missing });

export interface ChainStep {
  n: number;
  id: string;
  title: string;
  /** the step is switched off: it stays on the chain, marked */
  off: boolean;
  who: ChainValue;
  receives: ChainValue;
  what: ChainValue;
  handsTo: ChainValue;
}

/** the steps of the drawing in the order the work goes (the start is not a step); the first receives «—» (or the source it names), each next one what the step before it hands over */
export function chainSteps(graph: WfGraph, names: Readonly<Record<string, string>>, jobDoer: string | null): ChainStep[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const steps = sheetSteps(graph).filter((s) => s.type !== "trigger");
  return steps.map((s, i) => {
    const node = byId.get(s.id);
    const prev = i > 0 ? steps[i - 1]! : null;
    const prevNode = prev ? byId.get(prev.id) : null;
    // the first step: its own written input, else «—»; the next ones: where the step before wrote its result, else what it says it outputs, else «—» (read from the drawing, never from a guess)
    const receivesText = prev ? (prev.resultTo ? resultWords(prev.resultTo) : has(prevNode?.outputs, 160)) : has(node?.inputs, 160);
    return {
      n: i + 1,
      id: s.id,
      title: s.title,
      off: s.off,
      who: val(s.startedBy ? whoWords(s.startedBy, names) : has(jobDoer, 60), "ناقص: مين"),
      receives: receivesText ? { text: receivesText } : { text: "—" },
      what: val(has(node?.desc, 300), "ناقص: شو"),
      handsTo: val(s.handoffTo ? whoWords(s.handoffTo, names) : null, "ناقص: لمين"),
    };
  });
}

// ───────────────────────────── the rules ─────────────────────────────

export const RULES_SHOWN = 4;

/** the job's rules by lines: the first few are open, the rest open with one tap; null = nobody wrote any */
export function chainRules(rules: string | null | undefined): { shown: string[]; more: string[] } | null {
  const lines = (rules ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? { shown: lines.slice(0, RULES_SHOWN), more: lines.slice(RULES_SHOWN) } : null;
}

// ───────────────────────────── where the result shows ─────────────────────────────

/** `https://t.me/c/<chat>/<topic>`: the link of a topic of a supergroup, from the numbers the owner wrote in the register; a chat number of another shape has none (never built by a guess) */
export function topicLink(chatId: string, threadId: number): string | null {
  const m = /^-100(\d{5,15})$/.exec(chatId.trim());
  return m && Number.isInteger(threadId) && threadId > 0 ? `https://t.me/c/${m[1]}/${threadId}` : null;
}

const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s"'<>]*)?$/;

export interface ChainPlace {
  /** what it is: «توبيك تيليجرام» · «كرت الورك سبيس» · «شيت» · «الموقع» */
  kind: string;
  name: string;
  /** a tappable link (https, or a path of the site), or null */
  link: string | null;
  /** why there is no link: the sentence to show grey; null when there is a link or the viewer may not see links */
  noLink: string | null;
  /** a topic the register does not know or has no numbers for */
  gap: string | null;
}

export interface PlaceInput {
  graph: WfGraph;
  /** the topic the owner picked for the whole task (a key of the register) */
  resultTopic: string | null;
  /** the sheet entries of the task, already in words («شغل سوريا ← تيمو») */
  sheetTargets: readonly string[];
  book: TopicBook | null;
  /** who may see links: those who can already work the task (the register's numbers are not for everybody) */
  links: boolean;
  /** where a result card of the site is read */
  siteHref: string;
}

/** every place the result shows: the task's topic, each step's «النتيجة تنكتب وين», the sheet tabs; once each */
export function chainPlaces(i: PlaceInput): ChainPlace[] {
  const out: ChainPlace[] = [];
  const seen = new Set<string>();
  const add = (kind: string, name: string, link: string | null, gap: string | null = null) => {
    const k = `${kind}|${nameKey(name)}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ kind, name, link: i.links ? link : null, noLink: i.links && !link ? "ناقص: رابط" : null, gap });
  };
  const topic = (ref: string) => {
    if (!i.book) return add(RESULT_KIND_WORDS.telegram_topic, ref, null, missingTopicSentence(ref));
    const r = resolveTopic(i.book, ref);
    if (r.ok) return add(RESULT_KIND_WORDS.telegram_topic, r.name, topicLink(r.chatId, r.threadId));
    add(RESULT_KIND_WORDS.telegram_topic, r.name, null, r.missing);
  };
  if (i.resultTopic) topic(i.resultTopic);
  for (const s of sheetSteps(i.graph)) {
    const r = s.resultTo;
    if (!r || s.off) continue;
    if (r.kind === "telegram_topic") topic(r.name);
    else if (r.kind === "site") add(RESULT_KIND_WORDS.site, r.name, i.siteHref);
    else add(RESULT_KIND_WORDS[r.kind], r.name, r.ref && SAFE_URL.test(r.ref) ? r.ref : null);
  }
  for (const t of i.sheetTargets) add(RESULT_KIND_WORDS.sheet, t, null);
  return out;
}

// ───────────────────────────── the last run ─────────────────────────────

export interface ChainRunIn {
  /** the run's state in the owner's word («خلصت» · «وقفت»…) and when it began (already in the Amman clock words) */
  word: string;
  at: string | null;
  summary: string | null;
  nodeStates: Readonly<Record<string, { proof?: string } | undefined>>;
}
export interface ChainResult {
  word: string;
  at: string | null;
  /** the first line of the run's summary, or null */
  summary: string | null;
  proofs: { title: string; proof: string }[];
}

/** the last run with its proof per step (the proof the agent sent through `log_run`); null when the task never ran */
export function chainResult(run: ChainRunIn | null, graph: WfGraph): ChainResult | null {
  if (!run) return null;
  const proofs: ChainResult["proofs"] = [];
  for (const s of sheetSteps(graph)) {
    const p = has(run.nodeStates[s.id]?.proof, 200);
    if (p && s.type !== "trigger") proofs.push({ title: s.title, proof: p });
  }
  return { word: run.word, at: run.at, summary: has((run.summary ?? "").split(/\r?\n/).find((l) => l.trim()) ?? "", 200), proofs };
}
