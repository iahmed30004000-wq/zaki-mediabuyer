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
import { standingType, typeVisibleTo } from "@/core/result-types";
import { HISTORY_PER_CARD } from "@/core/result-card-rows";
import { can, type RoleKey } from "@/core/roles";
import { canReadRunResult } from "@/core/run-access";
import { redactMoneyText } from "@/core/redact-money";
import { assertClean, PrivacyRefusal } from "@/gateway/privacy";
import { emptyDraft } from "@/core/job-draft";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { requestApproval } from "./approvals";
import { DraftRefused, createJobFromDraft } from "./jobs-create";
import { recordCardPress } from "./result-cards";
import { TaskRefused, createTask } from "./tasks";

export type ButtonResult = { ok: true; changed: boolean; key?: string } | { ok: false; sentence: string };
const refuse = (sentence: string): ButtonResult => ({ ok: false, sentence });

/** a button's key: `b-` and eight characters, made here (never typed by an agent) */
const newKey = () => `b-${randomBytes(4).toString("hex")}`;

/** All the buttons, in the type's order (small: at most six per type). */
export const loadButtons = () => db.resultButton.findMany({ select: { key: true, typeKey: true, words: true, effect: true, hidden: true, sortOrder: true }, orderBy: [{ typeKey: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }], take: 400 });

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
    // the hidden ones keep their words (a retired name is not taken again silently) but they are not endless
    if (here.length >= BUTTONS_PER_TYPE * 2) return refuse("وصل النوع حدّو الأقصى من الأزرار (مع المخفية): غيّر كلمات واحد مخفي بدل ما تضيف");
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
    if (!call.hidden && before.hidden) {
      // showing one again counts like adding one: the type is still a live, accepted one and has room
      const type = await db.resultType.findUnique({ where: { key: before.typeKey }, select: { hidden: true, mergedInto: true, status: true } });
      if (!type || type.hidden || type.mergedInto || type.status !== "accepted") return refuse("النوع مش ظاهر أو مش مقبول");
      const visible = await db.resultButton.count({ where: { typeKey: before.typeKey, hidden: false } });
      if (visible >= BUTTONS_PER_TYPE) return refuse(`حتى ${BUTTONS_PER_TYPE} أزرار للنوع الواحد`);
    }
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
  // the card is pressed by who reads it in the list: its type AND the one it stands for after a merge must both be the role's
  const types = card.typeKey ? await db.resultType.findMany({ select: { key: true, needs: true, status: true, mergedInto: true }, take: 200 }) : [];
  const type = types.find((t) => t.key === card.typeKey) ?? null;
  const standing = type ? standingType(types, type.key) : null;
  if (!type || !standing || !typeVisibleTo(role, type) || !typeVisibleTo(role, standing)) return pressRefuse("هاي البطاقة مش إلك");
  const wf = await db.workflow.findUnique({ where: { id: card.workflowId }, select: { key: true, assigneeKey: true, domain: true } });
  if (!wf) return pressRefuse("المهمة مش موجودة");
  // the same area door as the list: a card of an area the role may not read is not pressed by it
  if (!canReadRunResult(role, wf.domain)) return pressRefuse("هاي البطاقة مش إلك");

  // a job is made only by who may make one anywhere else (the same door as `POST /api/jobs`)
  if (button.effect === "open_job" && !can(role, "work.create")) return pressRefuse("دورك ما بيسمح تفتح شغلة");

  const claimed = await db.resultCard.updateMany({
    where: { id: card.id, OR: [{ filterState: { notIn: ["decided", "deciding"] } }, { filterState: "deciding", updatedAt: { lt: new Date(now.getTime() - CLAIM_MS) } }] },
    data: { filterState: "deciding" },
  });
  if (!claimed.count) return pressRefuse("اتقرر على هالبطاقة قبل");

  const effect = button.effect as Effect;
  // once the effect has run it is never run again by this press: a failure after it finishes the card as decided, it does not give the claim back
  let effectDone = false;
  let href: string | null = null;
  try {
    const plan = planPress(effect, { cardTitle: can(role, "money.view") ? card.title : (redactMoneyText(card.title) ?? "—"), cardId: card.id, workflowKey: wf.key, doerKey: wf.assigneeKey, buttonKey });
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
    effectDone = true;
    // counted once (the claim above is not «decided», so this one wins), then the card says what was done in the effect's own words
    await recordCardPress(card.id, now);
    const line = { runId: `press:${card.id}`, at: now.toISOString(), state: "fyi", changed: pressLine(effect) };
    const prior = Array.isArray(card.history) ? (card.history as unknown[]) : [];
    await db.resultCard.update({ where: { id: card.id }, data: { history: [line, ...prior].slice(0, HISTORY_PER_CARD) as unknown as Prisma.InputJsonValue } });
    await audit(actor, "result.button_press", { type: "result_card", id: card.id }, { after: { button: buttonKey, effect } });
    return { ok: true, did: pressLine(effect), href };
  } catch (e) {
    if (effectDone) {
      // the thing was opened: the card is decided (best effort), the person is told it was done
      await db.resultCard.updateMany({ where: { id: card.id, filterState: "deciding" }, data: { filterState: "decided" } }).catch(() => console.warn("result.button_press: the card could not be marked decided after its effect ran"));
      // the name of the error only (never its message or the card's text), so a failure after the effect leaves a trace
      console.warn(`result.button_press: failed after the effect ran (${e instanceof Error ? e.name : "unknown"})`);
      return { ok: true, did: pressLine(effect), href };
    }
    // the claim goes back: the press did nothing
    await db.resultCard.updateMany({ where: { id: card.id, filterState: "deciding" }, data: { filterState: card.filterState } });
    if (e instanceof PressRefused) return pressRefuse(e.message);
    // the doors of a task and of a job refuse with a sentence of their own
    if (e instanceof TaskRefused || e instanceof DraftRefused) return pressRefuse(e.message);
    if (e instanceof PrivacyRefusal) return pressRefuse("في نص بالبطاقة شكلو معلومات خاصة: ما انفتح شي");
    throw e;
  }
}

class PressRefused extends Error {}
