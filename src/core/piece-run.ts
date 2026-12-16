/**
 * LEGO · L9 — RUNNING A CHAIN OF PIECES (docs/lego/SPEC.md): who carries each piece out when the site drives the run, what a handoff says (the piece's own instruction and the short result of the piece before it),
 * and the DRY RUN — «جرّبها»: for every piece who would do it, from where, which rules apply and what is missing, touching nothing. Pure: no database, no network. `src/server/step-exec.ts` walks the plan,
 * `src/server/piece-adapters.ts` holds what the site can run by itself.
 */
import { cutFor, bestActor, cutReason, fallbackAssignee, systemOf, type DoerCtx } from "./doer";
import { queueAssignee } from "./handoff";
import { instructionFor, isPieceKey, pieceDef, renderSentence, type Doer, type PieceContext, type Slots } from "./pieces";
import { isMissingText, missingConnection, missingKeySentence, type ConnKey } from "./connected";
import type { Item } from "./run-bag";
import { eventDef, eventOfNode, validateEvent } from "./triggers";
import { refuseIfPrivate } from "./refuse-private";
import { ruleForAgent, valuesOf, type RuleLike } from "./sentence-rules";
import type { WfNode } from "./workflow";

/** What a piece leaves behind for the next one: a line, short, and never a customer's data. */
export const RESULT_MAX = 200;
export function shortResult(text: string | null | undefined): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (refuseIfPrivate(t)) return "نتيجة القطعة فيها بيانات زبون — انحجبت";
  return t.length > RESULT_MAX ? `${t.slice(0, RESULT_MAX - 1)}…` : t;
}

/** The stop of a site piece whose key is not saved: the ONE sentence «ناقص مفتاح: <اسمه> — حطّه من الربط ← <البطاقة>» (src/core/connected.ts). A text that is already a stop is kept as it is. */
export const missingKeyStop = (why: string): string => (isMissingText(why) ? why : missingKeySentence(why.replace(/^ناقصها ربط:\s*/, ""), "الإعدادات ← الربط"));

/** The first slot a piece cannot run without that has no words yet (the same rule «جرّبها» uses for «ناقصة كلمة»); null when nothing is blank. */
export function blankRequiredSlot(pieceKey: string, slots?: Slots): { key: string; label: string } | null {
  const def = isPieceKey(pieceKey) ? pieceDef(pieceKey) : undefined;
  if (!def) return null;
  for (const s of def.slots) if (!s.optional && s.default === undefined && !slots?.[s.key]?.trim() && !(def.alt && (s.key === def.alt.when || s.key === def.slots[0]?.key))) return { key: s.key, label: s.label };
  return null;
}

/** A value the owner has not typed yet is a stop with its own sentence (T8 · D161): «ناقص: <شو> — اكتبه بالخطوة»; a chain that knows what is missing says it in the step's `desc`. */
export const gapStop = (what: string): string => `ناقص: ${what.replace(/^ناقص:\s*/, "").replace(/\s*—\s*اكتبه بالخطوة$/, "")} — اكتبه بالخطوة`;

export interface PlanOpts {
  /** the pieces the site can run by itself (an adapter exists) */
  adapters?: ReadonlySet<string> | ((piece: string, slots?: Slots) => boolean);
  /** LEGO · L18: why a piece the site could run cannot yet — a connection is not made («ناقصها ربط: …»); null when nothing is missing */
  missing?: (piece: string, slots?: Slots) => string | null;
  doers?: DoerCtx;
  /** LEGO · L21: an approval piece comes before this one in the chain — a piece of the «yellow» kind (it changes or sends something) may then be the site's to run */
  gated?: boolean;
  /** the job's own assignee (where a piece nobody was chosen for goes) */
  jobAssignee?: string | null;
  /** «منفّذ بزر تأكيد» (the job's mode): a piece that changes or sends something, which the site could run, is held for the owner's press even when no approval piece precedes it. `approved` = the nodes he has already pressed for in this run. */
  confirm?: { approved: ReadonlySet<string> };
}

const canAdapt = (a: PlanOpts["adapters"], piece: string, slots?: Slots): boolean => (!a ? false : typeof a === "function" ? a(piece, slots) : a.has(piece));
/** the site has an adapter for this piece with some words (a piece with a blank word is judged by what is blank, not by «الموقع لسا ما بينفّذها») */
const canAdaptAny = (a: PlanOpts["adapters"], piece: string): boolean => (!a ? false : typeof a === "function" ? a(piece, undefined) || SITE_PIECES.has(piece) : a.has(piece));
const SITE_PIECES = new Set(["calc", "compare", "dedupe", "top", "count", "split", "name", "filter", "match", "read", "watch", "rows", "save", "post", "msg", "act", "notify"]);

export interface PiecePlan {
  mode: "site" | "handoff";
  /** the piece the site runs itself */
  adapter?: string;
  /** who the handoff is for (the queue's assignee) */
  assignee?: string;
  /** the doer's key when one was found or chosen */
  doer?: Doer | null;
  reason?: string;
  /** the system the doer cannot reach (a cut link), when that is why */
  cut?: string;
}

/**
 * The plan of ONE piece node: the site (when it is a piece it can run and its permission is green), or a handoff to the agent / person who carries it out. A doer the owner chose always stands.
 * An agent reported «cut» from the piece's system → the piece is not given to him: it goes to his fallback (Claude, or the owner when he was Claude) with the reason in words.
 */
export function planPiece(node: Pick<WfNode, "type" | "piece" | "slots" | "executor" | "assignee" | "permission" | "label"> & { desc?: string }, opts: PlanOpts, names: (key: string) => string = (k) => k): PiecePlan | null {
  if (!node.piece || !isPieceKey(node.piece)) return null;
  const def = pieceDef(node.piece)!;
  const chosen: Doer | null = node.executor === "agent" && node.assignee ? { key: node.assignee, kind: "agent" } : node.executor === "person" && node.assignee ? { key: node.assignee, kind: "person" } : node.executor === "system" && node.assignee === "site" ? { key: "site", kind: "site" } : null;
  const pick = chosen ? { doer: chosen } : opts.doers ? bestActor({ key: node.piece, slots: node.slots }, { ...opts.doers, jobAssignee: opts.jobAssignee ?? null }, null) : { doer: null as Doer | null };
  const doer = pick.doer;
  const jobDoer = queueAssignee(opts.jobAssignee);
  if (!doer) return { mode: "handoff", assignee: jobDoer, doer: null, reason: "ما لقينا مين بينفّذها — بتروح للمسؤول عن المهمة" };
  if (doer.kind === "site") {
    // T8 · D161: a piece of the site with a word the owner has not typed yet stops and says which («ناقص: حد «الصفحة الضعيفة» — اكتبه بالخطوة»), never runs on a guess and is not given to an agent
    const blank = canAdaptAny(opts.adapters, node.piece) ? blankRequiredSlot(node.piece, node.slots) : null;
    if (blank) return { mode: "handoff", assignee: "owner", doer, reason: gapStop(node.desc?.startsWith("ناقص:") ? node.desc : blank.label) };
    if (canAdapt(opts.adapters, node.piece, node.slots) && (node.permission === "green" || (node.permission === "yellow" && opts.gated))) {
      const why = opts.missing?.(node.piece, node.slots);
      // T4 · D144: a piece the SITE carries out whose key is not saved STOPS and waits for the owner («ناقص مفتاح …») — it is not handed to an agent that cannot supply the key, and it is never left to run out into «فاتت»
      if (why) return { mode: "handoff", assignee: "owner", doer, reason: missingKeyStop(why) };
      return { mode: "site", adapter: node.piece, doer };
    }
    return { mode: "handoff", assignee: jobDoer, doer, reason: node.permission !== "green" && !(node.permission === "yellow" && opts.gated) ? "الصلاحية مش خضراء — الموقع بينفّذ الأخضر بس" : `الموقع لسا ما بينفّذ «${def.key}» بنفسه — بتروح للوكيل` };
  }
  if (doer.kind === "person") return { mode: "handoff", assignee: doer.key, doer, reason: node.type === "approval" ? "بوّابة موافقة — بانتظار قرارك" : "بدها شخص" };
  const cut = opts.doers ? cutFor(doer, { slots: node.slots }, opts.doers.reach) : null;
  if (cut) return { mode: "handoff", assignee: fallbackAssignee(doer.key), doer, cut, reason: cutReason(names(doer.key), names(cut)) };
  return { mode: "handoff", assignee: queueAssignee(doer.key), doer, reason: "منفّذها وكيل" };
}

/** The words of a handoff for a piece: the piece's own instruction, and the short result of the one before it. The text stays words (no customer data goes into a prompt). */
export function handoffPrompt(node: Pick<WfNode, "piece" | "slots" | "otherwise" | "prompt">, prev: string | null, ctx?: PieceContext, rules: readonly string[] = [], items: readonly Item[] = []): string | undefined {
  if (!node.piece || !isPieceKey(node.piece)) return node.prompt ?? undefined;
  const lines = [instructionFor({ key: node.piece, slots: node.slots, otherwise: node.otherwise }, ctx)];
  const p = shortResult(prev);
  if (p) lines.push(`نتيجة القطعة اللي قبلها: ${p}`);
  if (items.length) lines.push(`القائمة (${items.length} عنصر): ${JSON.stringify(items.slice(0, 20)).slice(0, 900)}`);
  if (rules.length) lines.push(`القواعد اللي بتنطبق: ${rules.join(" · ")}`);
  if (node.prompt) lines.push(node.prompt);
  return lines.join("\n").slice(0, 2000);
}

// ───────────────────────────── «جرّبها» ─────────────────────────────

export interface DryStep {
  id: string;
  /** the piece as a sentence */
  line: string;
  /** who would do it: the doer's name («الموقع» · «المالك» · an agent) or null */
  who: string | null;
  how: "site" | "handoff" | "approval" | "trigger";
  /** where from: the system's name, when the piece reaches one */
  from: string | null;
  /** the link to that system: ok · limited · cut · unknown (nobody reported) */
  link: "ok" | "limited" | "cut" | "unknown" | null;
  /** the sentence rules that apply to this piece, as sentences */
  rules: string[];
  /** what is missing or wrong, in words (empty: ready) */
  missing: string[];
  /** an approval piece: what happens on «رفض» */
  ifNo?: string;
}

export interface DryEnv {
  names: Readonly<Record<string, string>>;
  systems: readonly { key: string; name: string; active: boolean }[];
  rules: readonly (RuleLike & { sentence?: string })[];
  workflowKey: string;
  ctx?: PieceContext;
  /** which connections are made (`src/core/connected.ts`) — a trigger or piece that needs one that is not shows «ناقصها ربط» */
  connected?: Partial<Record<ConnKey, boolean>>;
}

const MESSAGING = new Set(["msg", "post", "publish", "card", "remind", "hand", "notify"]);

/** The rules that touch a piece: «ممنوع/لازم/…» on messages for the pieces that send words, «بموافقتي» and the rest by the piece they name. A rule that is off, or for another task, does not apply. */
export function rulesTouching(pieceKey: string, rules: readonly RuleLike[], workflowKey: string, ctx?: PieceContext): string[] {
  const out: string[] = [];
  for (const r of rules) {
    if (!r.enabled || (r.scope !== "all" && r.scope !== workflowKey)) continue;
    const v = valuesOf(r.segs);
    const sentence = ruleForAgent(r, ctx).sentence;
    const mentions = (word: string) => !!word && (v.what ?? v.target ?? v.kind ?? "").includes(word);
    const hit =
      (MESSAGING.has(pieceKey) && (r.kind === "ban" || r.kind === "must" || r.kind === "time" || r.kind === "once" || r.kind === "mix")) ||
      r.kind === "halt" ||
      (r.kind === "appr" && (mentions("حذف") ? pieceKey === "act" || pieceKey === "actif" : false)) ||
      (r.kind === "limit" && pieceKey === "act");
    if (hit) out.push(sentence);
  }
  return out;
}

/** The dry run of a whole chain, in running order: nothing is touched, nothing is sent. `nodes` are the nodes in the order they run. */
export function dryRun(nodes: readonly WfNode[], opts: PlanOpts, env: DryEnv): DryStep[] {
  const name = (k: string) => (k === "site" ? "الموقع" : k === "owner" ? "المالك" : (env.names[k] ?? k));
  let gated = false;
  return nodes
    .filter((n) => !n.disabled)
    .map((n): DryStep => {
      const wasGated = gated;
      if (n.piece === "approve") gated = true;
      if (n.type === "trigger") {
        const ev = eventOfNode(n);
        const def = ev ? eventDef(ev.on) : undefined;
        const missing: string[] = [];
        if (ev) {
          const bad = validateEvent(ev);
          if (bad) missing.push(bad);
          if (def?.needs && env.connected && env.connected[def.needs] === false) missing.push(missingConnection(def.needs));
        }
        return { id: n.id, line: n.label, who: null, how: "trigger", from: def?.from ?? null, link: null, rules: [], missing };
      }
      const plan = planPiece(n, { ...opts, gated: wasGated }, name);
      const sys = systemOf(n.slots);
      const system = sys ? env.systems.find((s) => s.key === sys) : undefined;
      const missing: string[] = [];
      if (n.piece && isPieceKey(n.piece)) {
        const def = pieceDef(n.piece)!;
        for (const s of def.slots) if (!s.optional && s.default === undefined && !n.slots?.[s.key]?.trim() && !(def.alt && (s.key === def.alt.when || s.key === def.slots[0]?.key))) missing.push(`ناقصة كلمة: ${s.label}`);
      }
      if (sys && !system) missing.push("النظام مش موجود");
      else if (system && !system.active) missing.push(`«${system.name}» موقوف`);
      if (plan?.cut) missing.push(plan.reason ?? "الوصلة مقطوعة");
      if (plan?.mode === "handoff" && plan.doer === null) missing.push("ما في مين ينفّذها");
      if (plan?.mode === "handoff" && plan.doer?.kind === "site") missing.push(isMissingText(plan.reason) ? plan.reason! : "الموقع لسا ما بينفّذها بنفسه");
      let link: DryStep["link"] = null;
      if (plan?.doer && plan.doer.kind === "agent" && sys) link = plan.cut ? "cut" : opts.doers?.reach.some((r) => r.actorKey === plan.doer!.key && r.system === sys && r.state === "limited") ? "limited" : opts.doers?.reach.some((r) => r.actorKey === plan.doer!.key && r.system === sys) ? "ok" : "unknown";
      const how: DryStep["how"] = n.type === "approval" ? "approval" : plan?.mode === "site" ? "site" : "handoff";
      return {
        id: n.id,
        line: n.piece && isPieceKey(n.piece) ? renderSentence({ key: n.piece, slots: n.slots, otherwise: n.otherwise }, env.ctx) : n.label,
        who: plan?.doer ? name(plan.doer.key) : null,
        how,
        from: system?.name ?? null,
        link,
        rules: n.piece ? rulesTouching(n.piece, env.rules, env.workflowKey, env.ctx) : [],
        missing,
        ...(n.piece === "approve" ? { ifNo: n.otherwise?.trim() || "وقّف" } : {}),
      };
    });
}
