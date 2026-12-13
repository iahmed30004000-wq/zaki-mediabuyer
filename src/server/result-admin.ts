/**
 * v7 · 9-A3 (D274) · the owner's edits of result types and sources (the settings page; owner only, audited with the row before and after). The fences are the same ones a new name goes through
 * (`fenceName`: normalised, unique, not a reserved word, plain text, no link or phone), and a merge cannot make a loop or point at a row nobody may see. No card is rewritten and nothing is created.
 */
import { refuseIfPrivate } from "@/core/refuse-private";
import { needsRefusal, orderRefusal, type AdminCallT, type ResultKind, type RowOpT } from "@/core/result-admin";
import { displayName, fenceName, mergeRefusal, normalizeName, sourceRefusal } from "@/core/result-types";
import { nameKey, topicRows } from "@/core/telegram-topics";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { getSetting } from "./settings";
import { loadBook } from "./topics";

export type AdminResult = { ok: true; changed: boolean } | { ok: false; sentence: string };
const refuse = (sentence: string): AdminResult => ({ ok: false, sentence });

interface Row {
  key: string;
  nameAr: string;
  nameNorm: string;
  hidden: boolean;
  mergedInto: string | null;
  status: string;
  [k: string]: unknown;
}

const table = (kind: ResultKind) => (kind === "type" ? db.resultType : db.resultSource);

/** `key` as the register knows a topic (a name or another spelling is taken to its key) */
async function topicOf(row: Record<string, unknown>): Promise<string | null> {
  const t = typeof row.topicKey === "string" ? row.topicKey : null;
  if (!t) return null;
  const all = topicRows(await loadBook());
  return (all.find((x) => x.key === t) ?? all.find((x) => nameKey(x.name) === nameKey(t)))?.key ?? t;
}

/** The change of one row (rename, hide, merge, un-merge, accept, needs, numbers). */
async function changeRow(kind: ResultKind, key: string, op: RowOpT): Promise<{ data: Record<string, unknown> } | { sentence: string }> {
  const rows = (await (table(kind) as { findMany: (a: unknown) => Promise<Row[]> }).findMany({ take: 400 })) as Row[];
  const row = rows.find((r) => r.key === key);
  if (!row) return { sentence: "مش موجود" };
  switch (op.op) {
    case "rename": {
      const private_ = refuseIfPrivate(op.name, displayName(op.name), normalizeName(op.name));
      if (private_) return { sentence: private_ };
      const fenced = fenceName(op.name, rows.filter((r) => r.key !== key), kind, "person");
      // the cap is for new names: a rename does not make a row, so it is not counted here (everything else the fence checks still holds)
      if (!fenced.ok && fenced.reason !== "cap") return { sentence: fenced.sentence };
      if (fenced.ok && fenced.existing) return { sentence: "في واحد بنفس الاسم" };
      return { data: { nameAr: displayName(op.name), nameNorm: normalizeName(op.name) } };
    }
    case "hide":
      return { data: { hidden: op.hidden } };
    case "merge": {
      const refused = mergeRefusal(rows, key, op.into);
      if (refused) return { sentence: refused };
      const to = rows.find((r) => r.key === op.into)!;
      // a row nobody may see yet, or one the owner hid, is no place to send the others
      if (to.hidden || to.status !== "accepted") return { sentence: "ادمج بواحد ظاهر ومقبول" };
      return { data: { mergedInto: op.into } };
    }
    case "unmerge":
      return { data: { mergedInto: null } };
    case "accept": {
      if (kind === "source" && row.kind === "topic") {
        const refused = sourceRefusal("topic", await topicOf(row), await getSetting("results.customerTopics"));
        if (refused) return { sentence: refused };
      }
      return { data: { status: "accepted" } };
    }
    case "needs": {
      if (kind !== "type") return { sentence: "الصلاحية للأنواع بس" };
      const refused = needsRefusal(op.needs);
      return refused ? { sentence: refused } : { data: { needs: op.needs } };
    }
    case "numbers":
      return kind === "type" ? { data: { numbersOnly: op.on } } : { sentence: "«أرقام بس» للأنواع بس" };
  }
}

/** One owner request: a row and what to do with it, or the new order of the types. The caller has checked that it is the owner (and not the demo). */
export async function applyAdmin(call: AdminCallT, actor: Actor): Promise<AdminResult> {
  if ("order" in call) {
    const rows = await db.resultType.findMany({ select: { key: true, sortOrder: true }, take: 400 });
    const refused = orderRefusal(rows.map((r) => r.key), call.order);
    if (refused) return refuse(refused);
    const before = Object.fromEntries(rows.map((r) => [r.key, r.sortOrder]));
    await db.$transaction(async (tx) => {
      for (let i = 0; i < call.order.length; i++) await tx.resultType.update({ where: { key: call.order[i]! }, data: { sortOrder: i + 1 } });
    });
    await audit(actor, "result.type_order", { type: "result_type", id: "order" }, { before, after: call.order });
    return { ok: true, changed: true };
  }
  const done = await changeRow(call.kind, call.key, call.do);
  if ("sentence" in done) return refuse(done.sentence);
  const t = table(call.kind) as { findUnique: (a: unknown) => Promise<Record<string, unknown> | null>; update: (a: unknown) => Promise<unknown> };
  const before = await t.findUnique({ where: { key: call.key } });
  if (!before) return refuse("مش موجود");
  const same = Object.entries(done.data).every(([k, v]) => before[k] === v);
  if (same) return { ok: true, changed: false };
  await t.update({ where: { key: call.key }, data: done.data });
  const pick = (r: Record<string, unknown>) => Object.fromEntries(Object.keys(done.data).map((k) => [k, r[k]]));
  await audit(actor, call.kind === "type" ? "result.type_edit" : "result.source_edit", { type: call.kind === "type" ? "result_type" : "result_source", id: call.key }, { before: pick(before), after: done.data });
  return { ok: true, changed: true };
}
