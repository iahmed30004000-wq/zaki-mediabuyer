/**
 * D323 · the task slots as the owner edits them (pure): the slots as fields, and back to ONLY what he changed over the catalogue (so a later change of the catalogue's default still reaches a slot he never touched).
 */
import { ADS_SLOTS, FAMILY_KEYS, SLOT_NAME_MAX, TASK_SLOTS, duplicateLink, slotOverridesSchema, slotsOf, type FamilyKey, type Slot, type SlotOverrides } from "./task-slots";

export interface SlotRow {
  id: string;
  ads: boolean;
  /** what the catalogue calls it (shown as the hint) */
  defaultName: string;
  name: string;
  family: FamilyKey | "";
  /** the task's number, as text; empty = none */
  number: string;
  /** the linked task's key; empty = none */
  key: string;
}

const DEFAULTS: readonly Slot[] = [...TASK_SLOTS, ...ADS_SLOTS];

/** The slots as rows, in the catalogue's order. */
export function rowsOfSlots(slots: readonly Slot[]): SlotRow[] {
  return DEFAULTS.map((d) => {
    const s = slots.find((x) => x.id === d.id) ?? d;
    return { id: d.id, ads: d.family === "ads", defaultName: d.name, name: s.name, family: s.family === "ads" ? "" : s.family, number: s.number === null ? "" : String(s.number), key: s.key ?? "" };
  });
}

export type SlotDoc = { ok: true; doc: SlotOverrides | null } | { ok: false; reason: string };

/** The rows as the saved overrides: a field equal to the catalogue's is left out; nothing changed = `null` (back to the catalogue). */
export function docOfRows(rows: readonly SlotRow[]): SlotDoc {
  const out: SlotOverrides = {};
  for (const r of rows) {
    const d = DEFAULTS.find((x) => x.id === r.id);
    if (!d) return { ok: false, reason: "خانة مش معروفة" };
    const v: SlotOverrides[string] = {};
    const name = r.name.trim();
    if (!name) return { ok: false, reason: `للخانة «${r.defaultName}» لازم اسم` };
    if (name.length > SLOT_NAME_MAX) return { ok: false, reason: `اسم «${r.defaultName}» أطول من ${SLOT_NAME_MAX} حرف` };
    if (name !== d.name) v.name = name;
    if (!r.ads && r.family && r.family !== d.family) {
      if (!(FAMILY_KEYS as readonly string[]).includes(r.family)) return { ok: false, reason: "عيلة مش معروفة" };
      v.family = r.family;
    }
    const num = r.number.trim().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    if (num === "") {
      if (d.number !== null) v.number = null;
    } else {
      if (!/^\d{1,4}$/.test(num) || Number(num) < 1) return { ok: false, reason: `رقم مهمة «${r.defaultName}» لازم رقم صحيح من 1 لـ9999` };
      if (Number(num) !== d.number) v.number = Number(num);
    }
    const key = r.key.trim();
    if (key === "") {
      if (d.key) v.key = null;
    } else if (key !== d.key) v.key = key;
    if (Object.keys(v).length) out[r.id] = v;
  }
  if (Object.keys(out).length === 0) return { ok: true, doc: null };
  const dup = duplicateLink(slotsOf(out).all);
  if (dup) return { ok: false, reason: dup }
  const checked = slotOverridesSchema.safeParse(out);
  if (!checked.success) return { ok: false, reason: checked.error.issues[0]?.message ?? "فيه رقم مش صح" };
  return { ok: true, doc: out };
}
