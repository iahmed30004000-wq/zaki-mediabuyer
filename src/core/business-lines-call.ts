/**
 * v7 · 9-C (D280): what the owner may ask of the business lines, as a schema (kept apart from `business-lines.ts` so the screens that only read a line's name do not take the schema library with them).
 */
import { z } from "zod";

const key = z.string().trim().min(1).max(40);

/** One request of the owner: make a line, change one, or set the order. The server checks each again. */
export const LineCall = z.union([
  z.object({ op: z.literal("add"), name: z.string().trim().min(1).max(200), note: z.string().max(400).optional(), countries: z.array(z.string().max(8)).max(40).optional() }).strict(),
  z.object({ op: z.literal("rename"), key, name: z.string().trim().min(1).max(200) }).strict(),
  z.object({ op: z.literal("note"), key, note: z.string().max(400) }).strict(),
  z.object({ op: z.literal("countries"), key, countries: z.array(z.string().max(8)).max(40) }).strict(),
  z.object({ op: z.literal("hide"), key, hidden: z.boolean() }).strict(),
  z.object({ op: z.literal("merge"), key, into: key }).strict(),
  z.object({ op: z.literal("unmerge"), key }).strict(),
  z.object({ op: z.literal("order"), order: z.array(key).min(1).max(100) }).strict(),
]);
export type LineCallT = z.infer<typeof LineCall>;
