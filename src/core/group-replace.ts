/**
 * B7d · THE REPLACEMENT GROUP (pure): when the group rules stop a group, a new one takes its place — same product, same page, same budget, born PAUSED. Meta's «copy an ad set» endpoint and its fields have to be checked against the
 * documentation of the version the site uses BEFORE they are written in code (CLAUDE.md «ولا تخمين»), and the build environment cannot reach it. So the endpoint and the fields are DATA the owner (or whoever has read the documentation) types in `group.copy`;
 * this file only checks them, puts the source's id in, and forces the status field to PAUSED. Nothing is sent from here.
 *   · `enabled` (default off): without it no replacement is even planned.
 *   · `verified` (default off): until the owner says the endpoint was checked against the docs, the change set is a TRIAL only (`forceDryRun`: «تجربة بلا إرسال»): it simulates and records what it WOULD post and never reaches Meta, even if the site writes live for everything else.
 *   · the status field is named by the template and always written PAUSED; a payload that carries any OTHER field that looks like a status with a value other than PAUSED is refused.
 */
import { z } from "zod";
import type { ChangeItemDraft } from "./changeset";

export interface GroupCopy {
  enabled: boolean;
  verified: boolean;
  /** a path with exactly one `{id}` (the source ad group's id), e.g. what the documentation names; null = not typed */
  endpoint: string | null;
  /** the name of the field that says the new group's status; null = not typed */
  statusField: string | null;
  /** the field of Meta's answer that carries the new group's id (documentation); null = `id` */
  idField: string | null;
  /** the other fields of the request, as the documentation names them: plain values only */
  payload: Record<string, string | number | boolean>;
}

export const DEFAULT_COPY: GroupCopy = { enabled: false, verified: false, endpoint: null, statusField: null, idField: null, payload: {} };

/** the path starts AT the source ad group: `{id}` then one to three plain segments. A path of another object (another ad account's) is not expressible. */
const ENDPOINT = /^\/?\{id\}(\/[A-Za-z0-9_]{1,40}){1,3}$/;
/** the names a status field may have (the owner picks one after reading the documentation): a name that Meta does not read as a status would leave the copy in its default state */
export const STATUS_FIELDS = ["status", "status_option"] as const;
/** fields that never go in the request: a key or token, the method override, targeting, a budget, a bid, a spend cap */
const FORBIDDEN_FIELD = /token|secret|proof|^_?method$|targeting|budget|^bid|_bid|spend_cap|^(callback|redirect)|(campaign|adset|account)_id/i;
const FIELD = /^[A-Za-z][A-Za-z0-9_.]{0,59}$/;
const MAX_FIELDS = 20;

/** The saved template, read safely: whatever does not hold falls back to «not typed» (and the replacement then waits). */
export function copyOf(raw: unknown): GroupCopy {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const payload: GroupCopy["payload"] = {};
  if (o.payload && typeof o.payload === "object" && !Array.isArray(o.payload)) {
    for (const [k, v] of Object.entries(o.payload as Record<string, unknown>).slice(0, MAX_FIELDS)) {
      if (!FIELD.test(k) || FORBIDDEN_FIELD.test(k) || Object.hasOwn(payload, k)) continue;
      if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 200)) payload[k] = v;
    }
  }
  return {
    enabled: o.enabled === true,
    verified: o.verified === true,
    endpoint: typeof o.endpoint === "string" && o.endpoint.trim().length <= 120 && ENDPOINT.test(o.endpoint.trim()) && (o.endpoint.match(/\{id\}/g) ?? []).length === 1 ? o.endpoint.trim() : null,
    statusField: typeof o.statusField === "string" && (STATUS_FIELDS as readonly string[]).includes(o.statusField.trim()) ? o.statusField.trim() : null,
    idField: typeof o.idField === "string" && FIELD.test(o.idField.trim()) ? o.idField.trim() : null,
    payload,
  };
}

/** What must be true before a replacement is planned at all, in words (null = ready). */
export function copyGap(t: GroupCopy): string | null {
  if (!t.enabled) return "المجموعة البديلة مطفية";
  if (!t.endpoint) return "نقطة نسخ المجموعة ما انكتبت (لازم تنتأكد من توثيق ميتا)";
  if (!t.statusField) return `اسم حقل الحالة ما انكتب (واحد من: ${STATUS_FIELDS.join(" · ")})`;
  const odd = Object.entries(t.payload).find(([k, v]) => k !== t.statusField && /status/i.test(k) && String(v).toUpperCase() !== "PAUSED");
  if (odd) return `الحقل «${odd[0]}» بيطلّع المجموعة الجديدة غير موقوفة: ما بينفع`;
  return null;
}

export interface ReplacementIn {
  sourceId: string;
  sourceName: string;
}

export type Replacement = { ok: true; item: ChangeItemDraft; trial: boolean } | { ok: false; why: string };

/** The change item that makes the replacement, or why it cannot be planned. The new group is created PAUSED whatever the template says; it carries no budget of its own (the copy keeps the source's), so it moves no spend until someone switches it on. */
export function buildReplacement(src: ReplacementIn, t: GroupCopy): Replacement {
  const gap = copyGap(t);
  if (gap) return { ok: false, why: gap };
  // an ad group's id is digits: anything else is not one
  if (!/^\d{1,30}$/.test(src.sourceId)) return { ok: false, why: "رقم المجموعة مش مفهوم" };
  const endpoint = t.endpoint!.replace("{id}", () => encodeURIComponent(src.sourceId));
  // one ref per source: two replacements waiting at once never look like the same object
  const ref = `group_new_${src.sourceId.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) || "x"}`;
  return {
    ok: true,
    trial: !t.verified,
    item: {
      op: "create",
      objectType: "adset",
      objectId: `{{ref:${ref}}}`,
      before: {},
      after: { endpoint, payload: { ...t.payload, [t.statusField!]: "PAUSED" }, ref, name: `${src.sourceName} (بديلة)`, status: "PAUSED", ...(t.idField ? { idField: t.idField } : {}), expect: { type: "adset", statusOnly: true } } as ChangeItemDraft["after"],
    },
  };
}

/** `group.copy` as the door takes it (null = back to «off, unverified, empty»). The same checks as the reader, so what is saved is exactly what is read. */
export const groupCopySchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    verified: z.boolean().optional(),
    endpoint: z.string().trim().max(120).nullable().optional(),
    statusField: z.string().trim().max(60).nullable().optional(),
    idField: z.string().trim().max(60).nullable().optional(),
    payload: z.record(z.string(), z.union([z.string().max(200), z.number().finite(), z.boolean()])).optional(),
  })
  .refine((o) => o.endpoint == null || o.endpoint === "" || copyOf({ endpoint: o.endpoint }).endpoint !== null, "نقطة النسخ لازم تكون مسار فيه {id} مرة وحدة، حروف إنجليزي وأرقام و/")
  .refine((o) => o.statusField == null || o.statusField === "" || copyOf({ statusField: o.statusField }).statusField !== null, `اسم حقل الحالة واحد من: ${STATUS_FIELDS.join(" · ")}`)
  .refine((o) => o.idField == null || o.idField === "" || copyOf({ idField: o.idField }).idField !== null, "اسم حقل الرقم بالرد حروف إنجليزي وأرقام ونقطة")
  .refine((o) => !o.payload || copyGap({ ...DEFAULT_COPY, enabled: true, endpoint: "/{id}/x", statusField: o.statusField ?? "status", payload: o.payload as GroupCopy["payload"] }) === null, "حقل حالة تاني بالطلب غير موقوف: ما بينفع")
  .refine((o) => !o.payload || Object.keys(o.payload).length <= MAX_FIELDS && Object.keys(o.payload).every((k) => FIELD.test(k) && !FORBIDDEN_FIELD.test(k)), "حقول الطلب: حروف إنجليزي، حتى 20 حقل، وبلا مفتاح ولا استهداف ولا ميزانية ولا عرض سعر")
  .nullable();

/** The payload as the lines the owner types (`name=value`, one per line) and back: `true`/`false` and numbers keep their type, anything else is text. A line that is not `name=value` is a refusal in words. */
export function payloadOfText(text: string): { ok: true; payload: GroupCopy["payload"] } | { ok: false; reason: string } {
  const payload: GroupCopy["payload"] = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    const k = eq < 0 ? "" : line.slice(0, eq).trim();
    const v = eq < 0 ? "" : line.slice(eq + 1).trim();
    if (FORBIDDEN_FIELD.test(k)) return { ok: false, reason: `الحقل ${k} ممنوع (مفتاح أو استهداف أو ميزانية أو عرض سعر)` };
    if (!FIELD.test(k)) return { ok: false, reason: `السطر «${line.slice(0, 30)}» لازم يكون اسم=قيمة (اسم حروف إنجليزي)` };
    if (Object.hasOwn(payload, k)) return { ok: false, reason: `الحقل ${k} مكرر` };
    payload[k] = v === "true" ? true : v === "false" ? false : v !== "" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  }
  if (Object.keys(payload).length > MAX_FIELDS) return { ok: false, reason: `${MAX_FIELDS} حقل بالكتير` };
  return { ok: true, payload };
}
export const textOfPayload = (p: GroupCopy["payload"]): string => Object.entries(p).map(([k, v]) => `${k}=${v}`).join("\n");
