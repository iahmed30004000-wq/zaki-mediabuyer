/**
 * THE SENTENCE RULES, the server side (docs/lego/SPEC.md · L7): list, make, change, switch, copy, delete. The owner's only. A rule that is not sound, or that contradicts (or repeats) a rule that is on, is refused —
 * and the answer names the rule it contradicts. Nothing here touches the campaign numbers (`rules.ts`): these are the rules the agents are told, as sentences, through `get_rules`.
 */
import { z } from "zod";
import { SCOPE_RE, SCOPE_SENTENCE, findConflicts, ruleForAgent, validateRule, type Conflict, type RuleLike } from "@/core/sentence-rules";
import { RULE_SHAPES, BREAK_ACTIONS } from "@/core/pieces";
import { refusalForData } from "@/core/lego-push";
import { audit, type Actor } from "./audit";
import { db } from "./db";

export class RuleRefused extends Error {
  constructor(
    message: string,
    public conflicts: Conflict[] = [],
  ) {
    super(message);
  }
}

export const RuleBody = z
  .object({
    kind: z.enum(RULE_SHAPES.map((r) => r.key) as [string, ...string[]]),
    segs: z.array(z.object({ slot: z.string().regex(/^[a-z][A-Za-z0-9_]{0,23}$/), value: z.string().trim().max(300) }).strict()).max(12),
    then: z.enum(BREAK_ACTIONS).nullable().optional(),
    scope: z.string().trim().regex(SCOPE_RE, SCOPE_SENTENCE).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();
export type RuleBodyT = z.infer<typeof RuleBody>;
export const RulePatch = RuleBody.partial().strict();

export interface RuleView {
  id: string;
  key: string | null;
  kind: string;
  segs: { slot: string; value: string }[];
  then: string | null;
  scope: string;
  enabled: boolean;
  order: number;
  source: string;
}

type Row = { id: string; key: string | null; kind: string; segs: unknown; then: string | null; scope: string; enabled: boolean; order: number; source: string };
const view = (r: Row): RuleView => ({ id: r.id, key: r.key, kind: r.kind, segs: Array.isArray(r.segs) ? (r.segs as { slot: string; value: string }[]) : [], then: r.then, scope: r.scope, enabled: r.enabled, order: r.order, source: r.source });
const like = (r: RuleView): RuleLike => ({ id: r.id, key: r.key, kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: r.enabled });

export async function listSentenceRules(): Promise<RuleView[]> {
  return (await db.sentenceRule.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }] })).map(view);
}

/** The refusal for a rule: not sound, a customer's data in it, or contradicting a rule that is on (naming it). Null when it can be saved. */
function check(candidate: RuleLike, others: readonly RuleView[]): void {
  const private_ = refusalForData(candidate.segs);
  if (private_) throw new RuleRefused(private_);
  const bad = validateRule(candidate);
  if (bad) throw new RuleRefused(bad);
  if (candidate.enabled) {
    const conflicts = findConflicts(candidate, others.map(like));
    if (conflicts.length) throw new RuleRefused(conflicts[0]!.reason, conflicts);
  }
}

export async function createSentenceRule(input: RuleBodyT, actor: Actor): Promise<RuleView> {
  const all = await listSentenceRules();
  const candidate: RuleLike = { kind: input.kind, segs: input.segs, then: input.then ?? null, scope: input.scope ?? "all", enabled: input.enabled ?? true };
  check(candidate, all);
  const order = all.reduce((n, r) => Math.max(n, r.order), -1) + 1;
  const row = await db.sentenceRule.create({ data: { kind: candidate.kind, segs: candidate.segs as never, then: candidate.then ?? null, scope: candidate.scope, enabled: candidate.enabled, order, source: "ui" } });
  await audit(actor, "rule.sentence_create", { type: "rule", id: row.id }, { after: { kind: row.kind, scope: row.scope } });
  return view(row);
}

export async function updateSentenceRule(id: string, patch: z.infer<typeof RulePatch>, actor: Actor): Promise<RuleView | null> {
  const all = await listSentenceRules();
  const before = all.find((r) => r.id === id);
  if (!before) return null;
  const candidate: RuleLike = { id, key: before.key, kind: patch.kind ?? before.kind, segs: patch.segs ?? before.segs, then: patch.then === undefined ? before.then : patch.then, scope: patch.scope ?? before.scope, enabled: patch.enabled ?? before.enabled };
  // switching a rule OFF, or leaving it off, needs no check; anything else is checked as a whole (a word changed on a rule that is on, a rule switched on)
  if (candidate.enabled) check(candidate, all.filter((r) => r.id !== id));
  else {
    const bad = refusalForData(candidate.segs) ?? validateRule(candidate);
    if (bad) throw new RuleRefused(bad);
  }
  const row = await db.sentenceRule.update({ where: { id }, data: { kind: candidate.kind, segs: candidate.segs as never, then: candidate.then ?? null, scope: candidate.scope, enabled: candidate.enabled } });
  await audit(actor, "rule.sentence_update", { type: "rule", id }, { before: { enabled: before.enabled, scope: before.scope }, after: { enabled: row.enabled, scope: row.scope } });
  return view(row);
}

/** A copy of a rule, switched OFF (switching it on is checked like any rule: it repeats the one it came from until a word is changed). */
export async function copySentenceRule(id: string, actor: Actor): Promise<RuleView | null> {
  const all = await listSentenceRules();
  const src = all.find((r) => r.id === id);
  if (!src) return null;
  const order = all.reduce((n, r) => Math.max(n, r.order), -1) + 1;
  const row = await db.sentenceRule.create({ data: { kind: src.kind, segs: src.segs as never, then: src.then, scope: src.scope, enabled: false, order, source: "ui" } });
  await audit(actor, "rule.sentence_copy", { type: "rule", id: row.id }, { after: { from: id } });
  return view(row);
}

export async function deleteSentenceRule(id: string, actor: Actor): Promise<boolean> {
  const there = await db.sentenceRule.findUnique({ where: { id } });
  if (!there) return false;
  await db.sentenceRule.deleteMany({ where: { id } });
  await audit(actor, "rule.sentence_delete", { type: "rule", id }, { before: { kind: there.kind, scope: there.scope } });
  return true;
}

/** What `get_rules` hands an agent: the rules that are ON, as sentences (additive: `sentences`). */
export async function sentencesForAgents(): Promise<ReturnType<typeof ruleForAgent>[]> {
  return (await listSentenceRules()).filter((r) => r.enabled).map((r) => ruleForAgent(like(r)));
}
