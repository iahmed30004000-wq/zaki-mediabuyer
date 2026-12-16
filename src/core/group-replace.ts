/**
 * B7d · THE REPLACEMENT GROUP (pure): when the group rules stop a group, a new one takes its place — same product, same page, same budget, born PAUSED. Meta's «copy an ad set» endpoint and its fields have to be checked against the
 * documentation of the version the site uses BEFORE they are written in code (CLAUDE.md «ولا تخمين»), and the build environment cannot reach it. So the endpoint and the fields are DATA the owner (or whoever has read the documentation) types in `group.copy`;
 * this file only checks them, puts the source's id in, and forces the status field to PAUSED. Nothing is sent from here.
 *   · `enabled` (default off): without it no replacement is even planned.
 *   · `verified` (default off): until the owner says the endpoint was checked against the docs, the change set is a TRIAL only (`forceDryRun`: «تجربة بلا إرسال»): it simulates and records what it WOULD post and never reaches Meta, even if the site writes live for everything else.
 *   · the status field is named by the template and always written PAUSED; a payload that carries any OTHER field that looks like a status with a value other than PAUSED is refused.
 */
import type { ChangeItemDraft } from "./changeset";

export interface GroupCopy {
  enabled: boolean;
  verified: boolean;
  /** a path with exactly one `{id}` (the source ad group's id), e.g. what the documentation names; null = not typed */
  endpoint: string | null;
  /** the name of the field that says the new group's status; null = not typed */
  statusField: string | null;
  /** the other fields of the request, as the documentation names them: plain values only */
  payload: Record<string, string | number | boolean>;
}

export const DEFAULT_COPY: GroupCopy = { enabled: false, verified: false, endpoint: null, statusField: null, payload: {} };

const ENDPOINT = /^\/?\{id\}(\/[A-Za-z0-9_]{1,40}){1,3}$|^\/?(?:[A-Za-z0-9_]{1,40}\/)*\{id\}(\/[A-Za-z0-9_]{1,40}){1,3}$/;
const FIELD = /^[A-Za-z][A-Za-z0-9_.]{0,59}$/;
const MAX_FIELDS = 20;

/** The saved template, read safely: whatever does not hold falls back to «not typed» (and the replacement then waits). */
export function copyOf(raw: unknown): GroupCopy {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const payload: GroupCopy["payload"] = {};
  if (o.payload && typeof o.payload === "object" && !Array.isArray(o.payload)) {
    for (const [k, v] of Object.entries(o.payload as Record<string, unknown>).slice(0, MAX_FIELDS)) {
      if (!FIELD.test(k) || Object.hasOwn(payload, k)) continue;
      if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 200)) payload[k] = v;
    }
  }
  return {
    enabled: o.enabled === true,
    verified: o.verified === true,
    endpoint: typeof o.endpoint === "string" && o.endpoint.trim().length <= 120 && ENDPOINT.test(o.endpoint.trim()) && (o.endpoint.match(/\{id\}/g) ?? []).length === 1 ? o.endpoint.trim() : null,
    statusField: typeof o.statusField === "string" && FIELD.test(o.statusField.trim()) ? o.statusField.trim() : null,
    payload,
  };
}

/** What must be true before a replacement is planned at all, in words (null = ready). */
export function copyGap(t: GroupCopy): string | null {
  if (!t.enabled) return "المجموعة البديلة مطفية";
  if (!t.endpoint) return "نقطة نسخ المجموعة ما انكتبت (لازم تنتأكد من توثيق ميتا)";
  if (!t.statusField) return "اسم حقل الحالة ما انكتب";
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
  const endpoint = t.endpoint!.replace("{id}", encodeURIComponent(src.sourceId));
  return {
    ok: true,
    trial: !t.verified,
    item: {
      op: "create",
      objectType: "adset",
      objectId: "{{ref:group_new}}",
      before: {},
      after: { endpoint, payload: { ...t.payload, [t.statusField!]: "PAUSED" }, ref: "group_new", name: `${src.sourceName} (بديلة)`, status: "PAUSED", expect: { type: "adset" } } as ChangeItemDraft["after"],
    },
  };
}
