/**
 * v7 · 9-A3b (D275) · the decision buttons of a result type, the server half (the pure half is src/core/result-buttons.ts).
 *  1. `applyButtonCall` — a person who may edit tasks adds a button to a type, renames it, changes its effect or hides it (each change is logged with the row before and after); never an agent, never a card.
 *  2. `pressCardButton` — a signed-in person presses one of the buttons a card offers: the card is claimed once, the effect of the button (one of five, planned by code from fixed text) runs, the press is counted
 *     and the card's history says what was done in the effect's own words. Nothing here spends, launches, publishes or changes anything on Meta: «open a proposal» only opens an approval.
 * Every text that leaves toward a task, a job or an approval passes the privacy check first (`assertClean`), and a card's title rides along as quoted data.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { BUTTONS_PER_TYPE, planPress, pressLine, fenceButtonWords, type ButtonCallT, type Effect, isEffect } from "@/core/result-buttons";
import { typeVisibleTo } from "@/core/result-types";
import { HISTORY_PER_CARD } from "@/core/result-card-rows";
import type { RoleKey } from "@/core/roles";
import { assertClean, PrivacyRefusal } from "@/gateway/privacy";
import { emptyDraft } from "@/core/job-draft";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { requestApproval } from "./approvals";
import { createJobFromDraft } from "./jobs-create";
import { recordCardPress } from "./result-cards";
import { createTask } from "./tasks";

export type ButtonResult = { ok: true; changed: boolean; key?: string } | { ok: false; sentence: string };
const refuse = (sentence: string): ButtonResult => ({ ok: false, sentence });

/** a button's key: `b-` and eight characters, made here (never typed by an agent) */
const newKey = () => `b-${randomBytes(4).toString("hex")}`;

/** All the buttons, in the type's order (small: at most six per type). */
export const loadButtons = () => db.resultButton.findMany({ orderBy: [{ typeKey: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }], take: 400 });

/** One change by a person who may edit tasks (the route has asked for the capability). */
export async function applyButtonCall(call: ButtonCallT, actor: Actor): Promise<ButtonResult> {
  if (call.op === "add") {
    const type = await db.resultType.findUnique({ where: { key: call.typeKey }, select: { key: true, hidden: true, mergedInto: true, status: true } });
    if (!type) return refuse("النوع مش موجود");
    if (type.hidden || type.mergedInto) return refuse("ما بينضاف زر لنوع مخفي أو مدموج");
    // a type an agent made and the owner has not accepted has no button yet (the owner closes it from the settings)
    if (type.status !== "accepted") return refuse("اقبل النوع الأول، بعدين ضيف أزراره");
    const here = await db.resultButton.findMany({ where: { typeKey: call.typeKey }, select: { wordsNorm: true, sortOrder: true, hidden: true } });
    if (here.filter((b) => !b.hidden).length >= BUTTONS_PER_TYPE) return refuse(`حتى ${BUTTONS_PER_TYPE} أزرار للنوع الواحد`);
    const fenced = fenceButtonWords(call.words, here);
    if (!fenced.ok) return refuse(fenced.sentence);
    const key = newKey();
    try {
      await db.resultButton.create({ data: { key, typeKey: call.typeKey, words: fenced.words, wordsNorm: fenced.norm, effect: call.effect, sortOrder: here.reduce((m, b) => Math.max(m, b.sortOrder), 0) + 1 } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return refuse("في زر بنفس الكلمات بهالنوع");
      throw e;
    }
    await audit(actor, "result.button_edit", { type: "result_button", id: key }, { after: { typeKey: call.typeKey, words: fenced.words, effect: call.effect } });
    return { ok: true, changed: true, key };
  }
  const before = await db.resultButton.findUnique({ where: { key: call.key } });
  if (!before) return refuse("الزر مش موجود");
  let data: Record<string, unknown>;
  if (call.op === "rename") {
    const others = await db.resultButton.findMany({ where: { typeKey: before.typeKey, key: { not: before.key } }, select: { wordsNorm: true } });
    const fenced = fenceButtonWords(call.words, others);
    if (!fenced.ok) return refuse(fenced.sentence);
    data = { words: fenced.words, wordsNorm: fenced.norm };
  } else if (call.op === "effect") {
    data = { effect: call.effect };
  } else {
    data = { hidden: call.hidden };
  }
  if (Object.entries(data).every(([k, v]) => (before as Record<string, unknown>)[k] === v)) return { ok: true, changed: false };
  try {
    await db.resultButton.update({ where: { key: call.key }, data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return refuse("في زر بنفس الكلمات بهالنوع");
    throw e;
  }
  await audit(actor, "result.button_edit", { type: "result_button", id: call.key }, { before: Object.fromEntries(Object.keys(data).map((k) => [k, (before as Record<string, unknown>)[k]])), after: data });
  return { ok: true, changed: true };
}

/** a claim older than this is a press that died half way: another press may take the card */
const CLAIM_MS = 5 * 60_000;

export type PressResult = { ok: true; did: string; href: string | null } | { ok: false; sentence: string };
const pressRefuse = (sentence: string): PressResult => ({ ok: false, sentence });

/**
 * A press. The card is claimed first (one writer wins: two presses at once, the second is told «اتقرر»), then the effect runs; if it fails the claim is given back. `role` decides what the person may see (a type that
 * needs a capability the person lacks is not pressed by them).
 */
export async function pressCardButton(cardId: string, buttonKey: string, actor: Actor, role: RoleKey, now = new Date()): Promise<PressResult> {
  const card = await db.resultCard.findUnique({ where: { id: cardId }, select: { id: true, title: true, workflowId: true, typeKey: true, filterState: true, buttons: true, history: true } });
  if (!card) return pressRefuse("البطاقة مش موجودة");
  const offered = Array.isArray(card.buttons) ? (card.buttons as unknown[]) : [];
  if (!offered.includes(buttonKey)) return pressRefuse("هاد الزر مش على هالبطاقة");
  const button = await db.resultButton.findUnique({ where: { key: buttonKey } });
  if (!button || button.hidden || button.typeKey !== card.typeKey || !isEffect(button.effect)) return pressRefuse("الزر مش شغّال");
  const type = card.typeKey ? await db.resultType.findUnique({ where: { key: card.typeKey }, select: { needs: true, status: true } }) : null;
  if (!type || !typeVisibleTo(role, type)) return pressRefuse("هاي البطاقة مش إلك");
  const wf = await db.workflow.findUnique({ where: { id: card.workflowId }, select: { key: true, assigneeKey: true } });
  if (!wf) return pressRefuse("المهمة مش موجودة");

  const claimed = await db.resultCard.updateMany({
    where: { id: card.id, OR: [{ filterState: { notIn: ["decided", "deciding"] } }, { filterState: "deciding", updatedAt: { lt: new Date(now.getTime() - CLAIM_MS) } }] },
    data: { filterState: "deciding" },
  });
  if (!claimed.count) return pressRefuse("اتقرر على هالبطاقة قبل");

  const effect = button.effect as Effect;
  try {
    const plan = planPress(effect, { cardTitle: card.title, cardId: card.id, workflowKey: wf.key, doerKey: wf.assigneeKey, buttonKey });
    let href: string | null = null;
    if (plan.effect === "answer_task") {
      assertClean([plan.title, plan.note]);
      await createTask({ title: plan.title, note: plan.note, assignee: plan.assignee ?? undefined, link_type: "workflow", link_id: wf.key }, actor, "workflow");
    } else if (plan.effect === "open_team_task") {
      assertClean([plan.title, plan.note]);
      await createTask({ title: plan.title, note: plan.note, link_type: "workflow", link_id: wf.key }, actor, "workflow");
    } else if (plan.effect === "open_proposal") {
      assertClean([plan.title, plan.why]);
      await requestApproval({ ref: plan.ref, title: plan.title, why: plan.why, urgency: "yellow", kind: "result_button", workflow: wf.key }, actor, now);
    } else if (plan.effect === "open_job") {
      if (!plan.assigneeKey) throw new PressRefused("المهمة بلا منفّذ معروف، ما بينفتح شغل منها");
      assertClean([plan.name, plan.step]);
      const made = await createJobFromDraft(emptyDraft({ name: plan.name, domain: "ops", assigneeKey: plan.assigneeKey, when: { kind: "now" }, steps: [{ verb: "do", text: plan.step }] }), actor, now);
      href = made.href;
    }
    // counted once (the claim above is not «decided», so this one wins), then the card says what was done in the effect's own words
    await recordCardPress(card.id, now);
    const line = { runId: `press:${card.id}`, at: now.toISOString(), state: "fyi", changed: pressLine(effect) };
    const prior = Array.isArray(card.history) ? (card.history as unknown[]) : [];
    await db.resultCard.update({ where: { id: card.id }, data: { history: [line, ...prior].slice(0, HISTORY_PER_CARD) as unknown as Prisma.InputJsonValue } });
    await audit(actor, "result.button_press", { type: "result_card", id: card.id }, { after: { button: buttonKey, effect } });
    return { ok: true, did: pressLine(effect), href };
  } catch (e) {
    // the claim goes back: the press did nothing
    await db.resultCard.updateMany({ where: { id: card.id, filterState: "deciding" }, data: { filterState: card.filterState } });
    if (e instanceof PressRefused) return pressRefuse(e.message);
    if (e instanceof PrivacyRefusal) return pressRefuse("في نص بالبطاقة شكلو معلومات خاصة: ما انفتح شي");
    throw e;
  }
}

class PressRefused extends Error {}
