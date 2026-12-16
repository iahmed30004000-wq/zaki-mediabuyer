/**
 * B7 · the group rules as the owner edits them (pure): the saved numbers as text fields, and back. An empty field on a layer (a country or a season) means «unchanged»;
 * a dash means «not typed here» (that move is off there); an empty field on the base means «not typed» (that move is off). No number is written here: his starting values are `DEFAULT_GROUP`.
 */
import { groupDocSchema, type GroupParams, type GroupRules, type GroupScalars } from "./group-rules";
import { NULL_MARK } from "./bank-flow-form";
import { validMd } from "./bank-flow";

export type Switch = "" | "on" | "off";
export interface GroupRow {
  enabled: Switch;
  days: string;
  below: string;
  /** a percent, 25 = +25% */
  raise: string;
  stop: string;
  revert: string;
}
export interface GroupCountryRow extends GroupRow {
  country: string;
}
export interface GroupSeasonForm extends GroupRow {
  name: string;
  from: string;
  to: string;
  countries: GroupCountryRow[];
}
export interface GroupForm {
  base: GroupRow;
  countries: GroupCountryRow[];
  seasons: GroupSeasonForm[];
}
export const NO_GROUP_ROW: GroupRow = { enabled: "", days: "", below: "", raise: "", stop: "", revert: "" };

const text = (n: number | null | undefined): string => (n === null || n === undefined ? "" : String(n));
const pct = (n: number | null | undefined): string => (n === null || n === undefined ? "" : String(Math.round(n * 1e8) / 1e6));
const rowOf = (s: GroupScalars, layer: boolean): GroupRow => ({
  enabled: s.enabled === undefined ? "" : s.enabled ? "on" : "off",
  days: text(s.windowDays),
  below: layer && s.raiseBelow === null ? NULL_MARK : text(s.raiseBelow),
  raise: layer && s.raiseBy === null ? NULL_MARK : pct(s.raiseBy),
  stop: layer && s.stopAbove === null ? NULL_MARK : text(s.stopAbove),
  revert: layer && s.revertAbove === null ? NULL_MARK : text(s.revertAbove),
});

/** The saved rules as fields. */
export function formOfGroups(r: GroupRules): GroupForm {
  const b: GroupParams = r.base;
  return {
    base: rowOf(b, false),
    countries: Object.entries(r.countries).map(([country, s]) => ({ country, ...rowOf(s, true) })),
    seasons: r.seasons.map((s) => ({ name: s.name, from: s.from, to: s.to, ...rowOf(s, true), countries: Object.entries(s.countries ?? {}).map(([country, v]) => ({ country, ...rowOf(v, true) })) })),
  };
}

export type GroupDoc = { ok: true; doc: Record<string, unknown> } | { ok: false; reason: string };
const blank = (s: string) => s.trim() === "";
const western = (s: string): string => s.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace("٫", ".");
/** a plain number: digits with one decimal point (never «1,000» or «5$», which would be read as something else) */
const dec = (s: string): number => (/^\d{1,9}(\.\d{1,6})?$/.test(western(s)) ? Number(western(s)) : NaN);

function rowDoc(r: GroupRow, base: boolean): { ok: true; v: Record<string, unknown> } | { ok: false; reason: string } {
  const v: Record<string, unknown> = {};
  if (r.enabled === "on") v.enabled = true;
  else if (r.enabled === "off") v.enabled = false;
  else if (base) v.enabled = false;
  if (!blank(r.days)) {
    const d = dec(r.days);
    if (!Number.isSafeInteger(d) || d < 1) return { ok: false, reason: "عدد الأيام عدد صحيح من 1" };
    v.windowDays = d;
  } else if (base) return { ok: false, reason: "اكتب كل كم يوم بنحكم على المجموعة" };
  const money = (s: string, key: string, label: string): string | null => {
    if (blank(s)) {
      if (base) v[key] = null;
    } else if (!base && s.trim() === NULL_MARK) v[key] = null;
    else {
      const n = dec(s);
      if (!Number.isFinite(n) || n <= 0) return `${label}: اكتب رقم أكبر من صفر`;
      v[key] = n;
    }
    return null;
  };
  let bad = money(r.below, "raiseBelow", "حد الزيادة");
  if (bad) return { ok: false, reason: bad };
  bad = money(r.stop, "stopAbove", "حد التوقيف");
  if (bad) return { ok: false, reason: bad };
  bad = money(r.revert, "revertAbove", "حد الرجوع");
  if (bad) return { ok: false, reason: bad };
  if (blank(r.raise)) {
    if (base) v.raiseBy = null;
  } else if (!base && r.raise.trim() === NULL_MARK) v.raiseBy = null;
  else {
    const p = dec(r.raise.replace(/%$/, ""));
    if (!Number.isFinite(p) || p <= 0 || p > 500) return { ok: false, reason: "نسبة الزيادة من 0 لـ500" };
    v.raiseBy = Math.round(p * 1e6) / 1e8;
  }
  return { ok: true, v };
}

function countriesDoc(rows: GroupCountryRow[]): { ok: true; v: Record<string, Record<string, unknown>> } | { ok: false; reason: string } {
  const out: Record<string, Record<string, unknown>> = {};
  for (const r of rows) {
    if (blank(r.country) && r.enabled === "" && [r.days, r.below, r.raise, r.stop, r.revert].every(blank)) continue;
    const c = r.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return { ok: false, reason: "اكتب رمز البلد (حرفين مثل SY)" };
    if (Object.hasOwn(out, c)) return { ok: false, reason: `البلد ${c} مكرر` };
    const s = rowDoc(r, false);
    if (!s.ok) return s;
    out[c] = s.v;
  }
  return { ok: true, v: out };
}

/** The fields as the saved document, or the first thing that does not hold, in words. The result also passes `groupDocSchema` (the door checks it again). */
export function docOfGroupForm(f: GroupForm): GroupDoc {
  const base = rowDoc(f.base, true);
  if (!base.ok) return base;
  const countries = countriesDoc(f.countries);
  if (!countries.ok) return countries;
  const seasons: Record<string, unknown>[] = [];
  for (const s of f.seasons) {
    const name = s.name.trim();
    if (!name) return { ok: false, reason: "للموسم اسم" };
    if (!validMd(s.from) || !validMd(s.to)) return { ok: false, reason: `موسم «${name}»: اكتب اليوم شهر-يوم مثل 11-15` };
    const sc = rowDoc(s, false);
    if (!sc.ok) return sc;
    const sct = countriesDoc(s.countries);
    if (!sct.ok) return sct;
    seasons.push({ name, from: s.from, to: s.to, ...sc.v, ...(Object.keys(sct.v).length ? { countries: sct.v } : {}) });
  }
  const doc = { ...base.v, ...(Object.keys(countries.v).length ? { countries: countries.v } : {}), ...(seasons.length ? { seasons } : {}) };
  const checked = groupDocSchema.safeParse(doc);
  if (!checked.success) return { ok: false, reason: checked.error.issues[0]?.message ?? "فيه رقم مش صحيح" };
  return { ok: true, doc };
}
