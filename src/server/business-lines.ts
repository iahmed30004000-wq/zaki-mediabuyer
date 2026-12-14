/**
 * v7 · 9-C (D280) · business lines, the server half (the fence is src/core/business-lines.ts). Only the owner makes, renames, reorders, hides or merges a line (the caller has checked `owner_only`); every change is audited with the row before and after.
 * A line is never deleted (it is hidden or merged), no task is rewritten by a merge, and nothing here reads or writes a number: a line is a label.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { MAX_LINES, checkTaskLines, fenceCountries, fenceLine, fenceNote, lineMergeRefusal, lineOrderRefusal, type LineRow } from "@/core/business-lines";
import { refuseIfPrivate } from "@/core/refuse-private";
import { displayName, normalizeName } from "@/core/result-types";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadPlaces } from "./places";

import { LineCall, type LineCallT } from "@/core/business-lines-call";
export { LineCall };
export type LineResult = { ok: true; changed: boolean; key?: string } | { ok: false; sentence: string };
const refuse = (sentence: string): LineResult => ({ ok: false, sentence });

const COLUMNS = { key: true, nameAr: true, nameNorm: true, note: true, countries: true, sortOrder: true, hidden: true, mergedInto: true } as const;

/** every line (hidden and merged too), in the owner's order: one small read */
export async function loadLines(): Promise<LineRow[]> {
  return db.businessLine.findMany({ select: COLUMNS, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: MAX_LINES * 4 });
}

/** the codes of the countries the site has a row for (a line names none else) */
async function knownCountries(): Promise<string[]> {
  return (await loadPlaces()).countries.map((c) => c.key);
}

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** One owner request on the lines. The route has checked that it is the owner, and not the demo. */
export async function applyLineCall(call: LineCallT, actor: Actor): Promise<LineResult> {
  const rows = await loadLines();
  if (call.op === "add") {
    const private_ = refuseIfPrivate(call.name, call.note);
    if (private_) return refuse(private_);
    const fenced = fenceLine(call.name, rows, { isNew: true });
    if (!fenced.ok) return refuse(fenced.sentence);
    const note = fenceNote(call.note ?? "");
    if (!note.ok) return refuse(note.sentence);
    const countries = fenceCountries(call.countries ?? [], await knownCountries());
    if (!countries.ok) return refuse(countries.sentence);
    const last = rows.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    const key = `line-${randomBytes(4).toString("hex")}`;
    try {
      await db.businessLine.create({ data: { key, nameAr: fenced.name, nameNorm: fenced.norm, note: note.note, countries: countries.countries, sortOrder: last + 1 } });
    } catch (e) {
      if (isUnique(e)) return refuse("في خط بنفس الاسم");
      throw e;
    }
    await audit(actor, "line.add", { type: "business_line", id: key }, { after: { nameAr: fenced.name, note: note.note, countries: countries.countries } });
    return { ok: true, changed: true, key };
  }
  if (call.op === "order") {
    const refused = lineOrderRefusal(rows.map((r) => r.key), call.order);
    if (refused) return refuse(refused);
    const next = [...call.order, ...rows.map((r) => r.key).filter((k) => !call.order.includes(k))];
    const before = rows.map((r) => r.key);
    if (next.every((k, i) => k === before[i])) return { ok: true, changed: false };
    await db.$transaction(async (tx) => {
      for (let i = 0; i < next.length; i++) if (rows.find((r) => r.key === next[i])!.sortOrder !== i + 1) await tx.businessLine.update({ where: { key: next[i]! }, data: { sortOrder: i + 1 } });
    });
    await audit(actor, "line.order", { type: "business_line", id: "order" }, { before, after: next });
    return { ok: true, changed: true };
  }
  const row = rows.find((r) => r.key === call.key);
  if (!row) return refuse("الخط مش موجود");
  let data: Prisma.BusinessLineUpdateInput;
  switch (call.op) {
    case "rename": {
      const private_ = refuseIfPrivate(call.name);
      if (private_) return refuse(private_);
      const fenced = fenceLine(call.name, rows, { except: row.key });
      if (!fenced.ok) return refuse(fenced.sentence);
      data = { nameAr: displayName(call.name), nameNorm: normalizeName(call.name) };
      break;
    }
    case "note": {
      const private_ = refuseIfPrivate(call.note);
      if (private_) return refuse(private_);
      const note = fenceNote(call.note);
      if (!note.ok) return refuse(note.sentence);
      data = { note: note.note };
      break;
    }
    case "countries": {
      const countries = fenceCountries(call.countries, await knownCountries());
      if (!countries.ok) return refuse(countries.sentence);
      data = { countries: countries.countries };
      break;
    }
    case "hide":
      data = { hidden: call.hidden };
      break;
    case "merge": {
      const refused = lineMergeRefusal(rows, row.key, call.into);
      if (refused) return refuse(refused);
      data = { mergedInto: call.into };
      break;
    }
    case "unmerge":
      data = { mergedInto: null };
      break;
  }
  const same = Object.entries(data).every(([k, v]) => JSON.stringify((row as unknown as Record<string, unknown>)[k]) === JSON.stringify(v));
  if (same) return { ok: true, changed: false };
  try {
    await db.businessLine.update({ where: { key: row.key }, data });
  } catch (e) {
    if (isUnique(e)) return refuse("في خط بنفس الاسم");
    throw e;
  }
  const before = Object.fromEntries(Object.keys(data).map((k) => [k, (row as unknown as Record<string, unknown>)[k]]));
  await audit(actor, "line.edit", { type: "business_line", id: row.key }, { before, after: data });
  return { ok: true, changed: true };
}

/** What a task is set to carry, checked against the lines that exist (the one road a task's lines are written by a person: its form). The refusal is a sentence. */
export async function checkLinesFor(asked: readonly string[], current: readonly string[]): Promise<{ ok: true; lines: string[] } | { ok: false; sentence: string }> {
  return checkTaskLines(asked, await loadLines(), current);
}
