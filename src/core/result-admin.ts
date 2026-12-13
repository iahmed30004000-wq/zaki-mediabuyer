/**
 * v7 · 9-A3 (D274) · what the owner may do to a result type or a source from the settings: rename · hide · merge and un-merge · accept · the capability a type's cards need · «numbers only» · the order of the types.
 * Pure: the closed list of operations and the one place that says how each is checked (`src/server/result-admin.ts` writes). Renaming changes the name only; merging points one row at another and is undone by un-merging; no card is rewritten.
 */
import { z } from "zod";
import { CAPABILITIES } from "./roles";

export const RESULT_KINDS = ["type", "source"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];

const key = z.string().trim().min(1).max(40);

/** The operations on ONE row. `needs` and `numbers` are for types only (checked again by the server). */
export const RowOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("rename"), name: z.string().trim().min(1).max(200) }).strict(),
  z.object({ op: z.literal("hide"), hidden: z.boolean() }).strict(),
  z.object({ op: z.literal("merge"), into: key }).strict(),
  z.object({ op: z.literal("unmerge") }).strict(),
  z.object({ op: z.literal("accept") }).strict(),
  z.object({ op: z.literal("needs"), needs: z.string().trim().max(40) }).strict(),
  z.object({ op: z.literal("numbers"), on: z.boolean() }).strict(),
]);
export type RowOpT = z.infer<typeof RowOp>;

/** What one request says: a row and an operation, or the new order of the types. */
export const AdminCall = z.union([
  z.object({ kind: z.enum(RESULT_KINDS), key, do: RowOp }).strict(),
  z.object({ kind: z.literal("type"), order: z.array(key).min(1).max(200) }).strict(),
]);
export type AdminCallT = z.infer<typeof AdminCall>;

/** the capability a type's cards need: nothing («everyone who opens the results») or one the site knows */
export const needsRefusal = (needs: string): string | null => (needs === "" || (CAPABILITIES as readonly string[]).includes(needs) ? null : "هاي صلاحية مش معروفة");

/** a new order: exactly keys that exist, none twice (the types it does not name follow, in the order they have) */
export function orderRefusal(existing: readonly string[], order: readonly string[]): string | null {
  if (new Set(order).size !== order.length) return "في نوع مكرّر بالترتيب";
  if (order.some((k) => !existing.includes(k))) return "في نوع بالترتيب مش موجود";
  return null;
}
