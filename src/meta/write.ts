/**
 * WRITES TO META (spec 9.1 «كل كتابة بمفتاح فريد + قراءة بعدها للتحقق»).
 *
 *   dry_run (the default) — nothing is sent; the item records exactly what WOULD be sent. This is how every rule runs
 *                           until the guard has passed its test on a test ad account (spec 14, Phase 2 gate).
 *   live                  — the owner's «حقيقي» switch (الإعدادات ← الربط ← ميتا, D144): POST the absolute value, then read the object back and compare.
 * Writes are absolute (a status, a budget), so repeating one is harmless; an item that already has an answer is never
 * sent again (its idempotency key is unique in the database). A create is never retried and is checked field by field
 * against its template (src/core/verify.ts) before anything is switched on. In dry_run a created object gets a unique
 * stand-in id (`dry_<ref>_<8 hex>`), so two dry launches never share one.
 */
import { randomUUID } from "node:crypto";
import type { MetaClient } from "./client";
import type { ChangeItemDraft } from "@/core/changeset";
import { READ_FIELDS, verifyCreated, type Mismatch } from "@/core/verify";
import type { Expectation } from "@/core/templates";
import { assertV27Payload } from "@/core/meta-v27-guards";
import { currentSavedWriteMode, writeModeOf, type WriteMode } from "@/core/meta-write-mode";

export type { WriteMode } from "@/core/meta-write-mode";

/**
 * The one accessor: «live» only when the owner saved and confirmed «حقيقي» from the site (src/core/meta-write-mode.ts). The server environment is not read.
 * Asking for live without a Meta key is not a quiet dry-run: `metaWriteGate` (src/core/readiness.ts) says so, and the callers that would have written stop with that sentence.
 */
export function writeMode(): WriteMode {
  return writeModeOf(currentSavedWriteMode());
}

/** What goes to Meta for one item: budgets are in the account's minor units (cents for USD). */
export function payloadOf(item: ChangeItemDraft): Record<string, unknown> {
  if (item.op === "create") return item.after.payload ?? {};
  // the account cap is WRITTEN in dollars (a float) and read back in cents (Meta's docs, ad account spend_cap)
  // a rename writes the name and nothing else
  if (item.op === "rename") return { name: item.after.name ?? "" };
  if (item.op === "set_account_cap") return { spend_cap: item.after.spendCap ?? 0, ...(item.after.reset ? { spend_cap_action: "reset" } : {}) };
  // an automated rule is switched off, not paused
  if (item.objectType === "rule") return { status: item.op === "pause" ? "DISABLED" : "ENABLED" };
  if (item.op === "pause") return { status: "PAUSED" };
  if (item.op === "resume") return { status: "ACTIVE" };
  return { daily_budget: Math.round((item.after.dailyBudget ?? 0) * 100) };
}

/** Meta's daily budget is in cents: the same budget when it matches the decision's base to the cent (a rounding of one cent is the same budget). */
export function budgetMatches(liveCents: number, expectedUsd: number): boolean {
  return Number.isFinite(liveCents) && Math.abs(liveCents - Math.round(expectedUsd * 100)) <= 1;
}

export interface ApplyResult {
  response: unknown;
  verified: boolean;
  readBack: Record<string, unknown> | null;
  /** the id Meta gave a created object */
  createdId?: string;
  mismatches?: Mismatch[];
}

/** A just-created ad group or campaign is paused when its state is not known to be paused. null = not an object that spends; true/false = the pause went through or not. */
async function pauseCreated(client: MetaClient, item: ChangeItemDraft, id: string): Promise<boolean | null> {
  if (item.objectType !== "adset" && item.objectType !== "campaign") return null;
  return client.post(id, { status: "PAUSED" }).then(() => true, () => false);
}

export async function applyItem(item: ChangeItemDraft, mode: WriteMode, client: MetaClient | null): Promise<ApplyResult> {
  // a live write with no client is never a quiet dry-run: it stops, saying what is missing
  if (mode === "live" && !client) throw new Error("الكتابة على ميتا ما بتمشي — ناقص توكن ميتا (الصقه بالإعدادات ← الربط ← سطر «ميتا (System User)»)");
  const payload = payloadOf(item);
  // a rename with no name, or one that does not know the name it replaces (so it cannot be undone), is never sent
  if (item.op === "rename" && (!item.after.name?.trim() || !item.before.name?.trim())) throw new Error("تغيير الاسم ناقص: الاسم الجديد أو القديم مش موجود — ما انكتب شي");
  if (item.op === "create") {
    const ref = item.after.ref ?? "object";
    assertV27Payload(item.objectType, payload); // Meta v27.0 (D160): the last gate for a creative or ad set that came from any path
    if (mode === "dry_run" || !client) return { response: { dryRun: true, wouldPost: { endpoint: item.after.endpoint, ...payload } }, verified: true, readBack: null, createdId: `dry_${ref}_${randomUUID().slice(0, 8)}` };
    const raw = await client.post<Record<string, unknown>>(item.after.endpoint ?? "", payload, { retry: false });
    // the field that carries the new object's id: `id` unless the template of the request says otherwise (a copy endpoint may answer with another name)
    const idField = (item.after as { idField?: string }).idField ?? "id";
    const newId = raw[idField];
    // the POST has been made: whatever goes wrong after it is an ANSWER (the response is kept), never a throw that would make the change retry and make the object twice
    if (typeof newId !== "string" || !newId) {
      return { response: raw, verified: false, readBack: null, mismatches: [{ object: (item.after as { name?: string }).name ?? ref, field: idField, expected: "رقم الجديد", actual: "ما في", sentence: `ميتا ردّت بس بلا رقم الجديد بالحقل «${idField}»: شيّك الرد، والجديد ممكن يكون انعمل على ميتا (موقوف)` }] };
    }
    const response = { ...raw, id: newId } as { id: string };
    let readBack: Record<string, unknown>;
    try {
      readBack = await client.get<Record<string, unknown>>(response.id, { fields: READ_FIELDS[item.objectType] });
    } catch {
      // its status is unknown: a pause is attempted at once (always allowed), and the sentence says whether it went through
      const paused = await pauseCreated(client, item, response.id);
      return { response, verified: false, readBack: null, createdId: response.id, mismatches: [{ object: (item.after as { name?: string }).name ?? ref, field: "قراءة الجديد", expected: "تنقرأ", actual: "فشلت", sentence: `انعمل على ميتا بس ما قدرنا نقراه بعدين${paused === null ? "" : paused ? " (وقّفناه احتياطاً)" : " (وفشل الإيقاف الاحتياطي: وقّفو بإيدك)"}: شيّكو بإيدك` }] };
    }
    const expect = (item.after as { expect?: Expectation }).expect ?? { type: item.objectType };
    const mismatches = verifyCreated((item.after as { name?: string }).name ?? ref, readBack, expect);
    // an object that came out of Meta NOT paused is paused at once (a pause is always allowed): nothing created by the site is left spending
    if (readBack.status !== undefined && readBack.status !== "PAUSED") {
      const paused = await pauseCreated(client, item, response.id);
      if (paused !== null) {
        const m = mismatches.find((x) => x.field === "status");
        if (m) m.sentence += paused ? " — وقّفناه فوراً" : " — وفشل الإيقاف: وقّفو بإيدك هلق";
      }
    }
    return { response, verified: mismatches.length === 0, readBack, createdId: response.id, mismatches };
  }
  if (mode === "dry_run" || !client) return { response: { dryRun: true, wouldPost: { id: item.objectId, ...payload } }, verified: true, readBack: null };
  // a budget change is written on top of what Meta has RIGHT NOW, never on the site's copy (a copy can be stale): if Meta's
  // budget is not the one the decision was computed from, the item stops and says so — a raise is never built on a wrong base
  if (item.op === "set_budget" && item.before.dailyBudget !== undefined) {
    const live = await client.get<Record<string, unknown>>(item.objectId, { fields: "daily_budget" });
    if (!budgetMatches(Number(live.daily_budget), item.before.dailyBudget)) {
      throw new Error(`الميزانية على ميتا ${(Number(live.daily_budget) / 100).toFixed(2)}$ مش اللي انحسب عليها القرار (${item.before.dailyBudget.toFixed(2)}$) — ما انكتب شي، بيتعاد بالجولة الجاية`);
    }
  }
  const response = await client.post(item.objectId, payload);
  const readBack = await client.get<Record<string, unknown>>(item.objectId, { fields: item.op === "rename" ? "name" : item.op === "set_account_cap" ? "spend_cap,amount_spent" : item.objectType === "rule" ? "status" : "status,effective_status,daily_budget" });
  const verified =
    item.op === "rename" ? readBack.name === payload.name
    : item.op === "set_account_cap" ? Number(readBack.spend_cap) === Math.round((item.after.spendCap ?? 0) * 100)
    : item.op === "set_budget" ? Number(readBack.daily_budget) === payload.daily_budget
    : readBack.status === payload.status;
  return { response, verified, readBack };
}
