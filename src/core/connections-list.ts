/**
 * THE SIMPLE «الربط» LIST — pure. Which systems are in which group and in what order, what each one's one word is (مربوط · ناقص · غلط), the count line «9 من 19 مربوطين»,
 * which filter opens first, which fields are extras, and what to say when the Meta version that is in use is no longer accepted. Nothing here saves or tests anything:
 * that is `saveField` and `testRow`, untouched.
 */
import type { ConnState } from "./connection-status";
import { SYSTEM_WORDS, type ConnField } from "./connections";
import { DEFAULT_API_VERSION, EXPIRED_VERSIONS, SUPPORTED_VERSIONS, effectiveVersion, versionWarning } from "./meta-versions";

/** The systems the site cannot do without, in the owner's order. */
export const ESSENTIAL: readonly string[] = ["meta", "oms", "workspace", "telegram", "drive", "replies"];
/** The ones that can wait, in the owner's order. A system that is in neither list is shown after these (never dropped). */
export const OPTIONAL: readonly string[] = ["firebase", "n8n", "routine", "model_internal", "model_external", "web", "hermes", "mashhad"];

export type Filter = "all" | "missing" | "linked";
export const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "missing", label: "ناقص" },
  { value: "linked", label: "مربوط" },
];

/** What the list needs to know of a system (the shape of the server's row, less what is not used). */
export interface ListRow {
  key: string;
  kind: "external" | "internal" | "info";
  linked: boolean;
  testable: boolean;
  status: { state: ConnState } | null;
}

/** ok = مربوط (the keys are there and nothing it did failed) · missing = ناقص (a key is missing, or a permission) · error = غلط (the last test or pull really failed). */
export type SystemState = "ok" | "missing" | "error";

export function systemState(r: ListRow): SystemState {
  if (!r.linked) return "missing";
  const s = r.status?.state;
  if (s === "failed") return "error";
  if (s === "partial") return "missing";
  return "ok";
}

export const STATE_WORD: Record<SystemState, { word: string; tone: "ok" | "warn" | "danger" }> = {
  ok: { word: "مربوط", tone: "ok" },
  missing: { word: "ناقص", tone: "warn" },
  error: { word: "غلط", tone: "danger" },
};

/** The rows that are systems (a row with nothing to enter is not one). */
export const systemsOf = <T extends ListRow>(rows: readonly T[]): T[] => rows.filter((r) => r.kind !== "info");

/** «9 من 19 مربوطين» — counted from the rows, never written by hand. */
export function countLinked(rows: readonly ListRow[]): { linked: number; total: number } {
  const all = systemsOf(rows);
  return { linked: all.filter((r) => systemState(r) === "ok").length, total: all.length };
}

export function linkedLine(rows: readonly ListRow[]): string {
  const { linked, total } = countLinked(rows);
  return `${linked} من ${total} مربوطين`;
}

/** «ناقص» opens first when anything is missing (or wrong); when everything is linked, «الكل». */
export function defaultFilter(rows: readonly ListRow[]): Filter {
  return systemsOf(rows).some((r) => systemState(r) !== "ok") ? "missing" : "all";
}

/** A row that is open stays in the list even if it no longer fits the filter (the one you just linked does not vanish under your finger). */
export function applyFilter<T extends ListRow>(rows: readonly T[], filter: Filter, keep: ReadonlySet<string> = new Set()): T[] {
  return rows.filter((r) => filter === "all" || keep.has(r.key) || (filter === "linked" ? systemState(r) === "ok" : systemState(r) !== "ok"));
}

const RANK: Record<SystemState, number> = { error: 0, missing: 1, ok: 2 };

/** Inside a group the ones that need you come first (wrong, then missing, then linked); the owner's order is kept within each. */
function sortGroup<T extends ListRow>(rows: readonly T[], order: readonly string[]): T[] {
  const at = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...rows].sort((a, b) => RANK[systemState(a)] - RANK[systemState(b)] || at(a.key) - at(b.key));
}

/** «أساسي» and «اختياري», each with its missing ones first. What is in neither list goes at the end of «اختياري». */
export function groupSystems<T extends ListRow>(rows: readonly T[]): { essential: T[]; optional: T[] } {
  const all = systemsOf(rows);
  return {
    essential: sortGroup(all.filter((r) => ESSENTIAL.includes(r.key)), ESSENTIAL),
    optional: sortGroup(all.filter((r) => !ESSENTIAL.includes(r.key)), OPTIONAL),
  };
}

/** The fields to show at once, and the ones folded under «خيارات إضافية». The order of the fields is kept (an address is always saved before its key). */
export function splitFields<T extends Pick<ConnField, "name">>(key: string, fields: readonly T[]): { main: T[]; extra: T[] } {
  const extra = new Set(SYSTEM_WORDS[key]?.extra ?? []);
  return { main: fields.filter((f) => !extra.has(f.name)), extra: fields.filter((f) => extra.has(f.name)) };
}

/** The line under a system: «آخر تغيير … بواسطة …», taken from the newest value saved from the site. null when nothing was saved from the site. */
export function lastChange(fields: readonly { updatedAt?: string; updatedBy?: string | null }[]): { at: string; by: string | null } | null {
  let best: { at: string; by: string | null } | null = null;
  for (const f of fields) if (f.updatedAt && (!best || f.updatedAt > best.at)) best = { at: f.updatedAt, by: f.updatedBy ?? null };
  return best;
}

/**
 * The Meta version configured (saved from the site, or from the server) when it is NOT one the site accepts: it says what is configured, that the site uses the newest (D192) instead, and what to do — beside the field and on the row. The value itself is shown as it is
 * and nothing is changed behind the owner's back. null when there is nothing to say (empty, or an accepted version).
 */
export function metaVersionNotice(value: string | undefined, source: "app" | "env" | "none"): string | null {
  const v = (value ?? "").trim();
  if (!v || source === "none") return null;
  if (!versionWarning(v)) return null;
  const expired = EXPIRED_VERSIONS[v.toLowerCase()];
  // exactly when the call falls back (D192): `effectiveVersion` is the same rule the client uses, so this never says «والموقع بيستعمل …» for a value that is used as it is
  const used = effectiveVersion(v).version;
  const todo = source === "app" ? `محفوظ بالموقع: بدّله بواحد من المقبولين واحفظ، أو امسحه ليرجع الافتراضي (${DEFAULT_API_VERSION}).` : "جاي من إعدادات الخادم: غيّره أو شيله من هناك.";
  return `المضبوط (${v}) ${expired ? `انتهى عند ميتا بتاريخ ${expired.on}` : "مش من المقبولين"}، والموقع بيستعمل ${used} بداله. ${todo}`;
}

/** The short line under the version field: what is accepted, and what an empty field means. */
export const metaVersionHint = (): string => `المقبول: ${SUPPORTED_VERSIONS.join(" · ")}. إذا تركته فاضي: ${DEFAULT_API_VERSION}.`;

/** The button of a system's row: «اربط» when it is not linked, «اختبر» when it is (and there is a test), else «عدّل» (nothing to test). */
export function rowAction(r: ListRow): "connect" | "test" | "edit" {
  if (!r.linked) return "connect";
  return r.testable ? "test" : "edit";
}
export const ACTION_WORD = { connect: "اربط", test: "اختبر", edit: "عدّل" } as const;

/** a list of values is typed one per line and stored comma-separated */
export const isListKind = (kind: string): boolean => kind === "hosts" || kind === "names" || kind === "chatids";
export const listValue = (v: string): string => v.split(/[\n,;\s]+/).filter(Boolean).join(",");

/**
 * What the ONE «احفظ» of a system writes: the names of the boxes whose draft is not empty and is not what is already there, in the order of the row (an address is saved before its key, so a changed
 * address can end the old pairing before the new key lands). A secret never comes back, so any draft in it is new; an empty draft is never a save (clearing is «امسح»).
 */
export function changedNames(fields: readonly { name: string; kind: string; value?: string }[], drafts: Readonly<Record<string, string>>): string[] {
  return fields
    .filter((f) => {
      const d = drafts[f.name];
      if (d === undefined || !d.trim()) return false;
      if (f.kind === "secret" || f.kind === "file") return true;
      return isListKind(f.kind) ? listValue(d) !== (f.value ?? "") : d.trim() !== (f.value ?? "");
    })
    .map((f) => f.name);
}
