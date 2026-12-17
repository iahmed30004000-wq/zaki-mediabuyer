/**
 * B4 · the bank's settings, as the owner edits them (pure). Two jobs:
 *  1. the DOOR's strict check (`flowDocSchema`, `intakeDocSchema`): what is saved under `bank.flow` / `bank.intake` is exactly what the readers (`parseFlow`, `parseIntakeConfig`) understand, nothing dropped quietly, every size capped;
 *  2. the SCREEN's model (`formOfFlow` / `docOfForm`): the saved numbers as text fields, and back. An empty field on a layer (a country or a season) means «unchanged»; an empty field on the base means «not typed» (nothing is planned on it).
 * No number or rule of the owner's is written here: his starting values are `DEFAULT_FLOW` and `DEFAULT_INTAKE`.
 */
import { z } from "zod";
import { DEFAULT_INTAKE, NOT_TEXT, VIDEO_KINDS } from "./bank-intake";
import { CODE, MAX_COUNTRIES, MAX_PRODUCTS_PER_COUNTRY, MAX_SLOTS, validMd, type BankFlow, type Scalars } from "./bank-flow";

const count = z.number().int("اكتب عدد صحيح").min(0, "ما بيصير سالب").max(MAX_SLOTS, "الرقم كبير كتير");
const share = z.number().min(0, "النسبة من 0 لـ100").max(1, "النسبة من 0 لـ100");
const times = z.number().int("اكتب عدد صحيح").min(0).max(20, "الحد 20");
const country = z.string().regex(/^[A-Za-z]{2}$/, "رمز البلد حرفين مثل SY");
const md = z.string().refine(validMd, "اليوم لازم يكون شهر-يوم مثل 11-15");
/** one cap on the whole document: the rows of every slots table (base and seasons) together, so the page, the saved copy and its history stay small */
export const MAX_SLOT_ROWS = 2000;
const rowsIn = (slots: Record<string, Record<string, number>> | undefined): number => Object.values(slots ?? {}).reduce((n, per) => n + Object.keys(per).length, 0);
const uniqueUpper = (keys: string[]) => new Set(keys.map((k) => k.toUpperCase())).size === keys.length;

const slotsZ = z
  .record(country, z.record(z.string().regex(CODE, "رمز المنتج حروف إنجليزي وأرقام"), count).refine((o) => Object.keys(o).length <= MAX_PRODUCTS_PER_COUNTRY && uniqueUpper(Object.keys(o)), "منتج مكرر أو كتير منتجات"))
  .refine((o) => Object.keys(o).length <= MAX_COUNTRIES && uniqueUpper(Object.keys(o)), "بلد مكرر أو كتير بلدان");
const scalars = { firstWaveShare: share.nullable().optional(), wrongedSlots: count.nullable().optional(), maxWrongedTimes: times.optional(), successMinSales: count.nullable().optional() };
const countriesZ = z.record(country, z.strictObject(scalars)).refine((o) => Object.keys(o).length <= MAX_COUNTRIES && uniqueUpper(Object.keys(o)), "بلد مكرر أو كتير بلدان");

/** `bank.flow` as the door takes it (null = back to the owner's starting numbers). A key the reader does not know is refused, not ignored. */
export const flowDocSchema = z
  .strictObject({
    slots: slotsZ.optional(),
    ...scalars,
    countries: countriesZ.optional(),
    seasons: z
      .array(z.strictObject({ name: z.string().trim().min(1, "للموسم اسم").max(60, "اسم الموسم طويل"), from: md, to: md, slots: slotsZ.optional(), ...scalars, countries: countriesZ.optional() }))
      .max(24, "24 موسم بالكتير")
      .optional(),
  })
  .nullable()
  .refine((d) => !d || rowsIn(d.slots) + (d.seasons ?? []).reduce((n, x) => n + rowsIn(x.slots), 0) <= MAX_SLOT_ROWS, `خانات المنتجات كتيرة: ${MAX_SLOT_ROWS} سطر بالكتير بكل المواسم`);

const tag = z.string().trim().regex(/^[A-Za-z0-9]{2,12}$/, "علامة الصانع حروف إنجليزي وأرقام (2–12)");
const ext = z.string().trim().toLowerCase().regex(/^\.[a-z0-9]{1,8}$/, "الامتداد مثل .txt");
/** `bank.intake` as the door takes it. The tags may not repeat; a text list may not hold a picture, page, archive or video kind (the «no pictures» rule is not editable from here). */
export const intakeDocSchema = z
  .strictObject({
    tags: z.strictObject({ muse: tag, shabab: tag, test: tag }).partial().optional(),
    textExtensions: z.array(ext).min(1).max(12).optional(),
    videoExtensions: z.array(ext).min(1).max(12).optional(),
    maxEntries: z.number().int().min(1).max(2000).optional(),
    maxTextBytes: z.number().int().min(1_000).max(5_000_000).optional(),
    maxTotalTextBytes: z.number().int().min(1_000).max(20_000_000).optional(),
    maxPackBytes: z.number().int().min(1_000_000).max(100_000_000).optional(),
    maxPerRun: z.number().int().min(1).max(100).optional(),
    folderId: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z0-9_-]{10,100}$/, "رقم المجلد غلط (الجزء الأخير من رابط المجلد)")]).optional(),
    country: z.union([z.literal(""), z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "رمز البلد حرفين مثل SY")]).optional(),
    finalsEveryMin: z.number().int().min(5).max(180).optional(),
    statesEveryMin: z.number().int().min(10).max(1440).optional(),
    finalsMakers: z.record(z.string().regex(/^[A-Za-z0-9_-]{10,100}$/, "رقم المجلد غلط"), z.enum(["muse", "shabab", "test"])).refine((o) => Object.keys(o).length <= 6, "كتير مجلدات").optional(),
    finalsFolders: z.array(z.string().trim().regex(/^[A-Za-z0-9_-]{10,100}$/, "رقم المجلد غلط (الجزء الأخير من رابط المجلد)")).max(6).optional(),
  })
  .nullable()
  .superRefine((v, ctx) => {
    if (!v) return;
    const bad = (message: string) => ctx.addIssue({ code: "custom", message });
    // the tags as the reader will see them: what is not sent is the owner's starting tag, and no two makers may share one
    const tags = { ...DEFAULT_INTAKE.tags, ...(v.tags ?? {}) };
    if (!uniqueUpper(Object.values(tags))) bad("علامتين متشابهتين");
    const video = v.videoExtensions ?? DEFAULT_INTAKE.videoExtensions;
    if (v.videoExtensions?.some((e) => !VIDEO_KINDS.has(e))) bad("نوع الفيديو لازم يكون mp4 أو mov أو webm أو avi أو mkv أو m4v");
    if (v.textExtensions?.some((e) => NOT_TEXT.has(e) || video.includes(e))) bad("نوع النص ما بيكون صورة ولا صفحة ولا ملف مضغوط ولا فيديو");
    if ((v.maxTotalTextBytes ?? DEFAULT_INTAKE.maxTotalTextBytes) < (v.maxTextBytes ?? DEFAULT_INTAKE.maxTextBytes)) bad("حجم كل النصوص أصغر من حجم الملف الواحد");
  });

// ───────────────────────────── the screen's model ─────────────────────────────

export interface SlotRow {
  country: string;
  product: string;
  n: string;
}
export interface NumbersRow {
  /** a percent, 0..100 */
  share: string;
  wronged: string;
  times: string;
  /** the real orders a video needs to count as a success */
  sales?: string;
}
export interface CountryRow extends NumbersRow {
  country: string;
}
export interface SeasonForm extends NumbersRow {
  name: string;
  from: string;
  to: string;
  slots: SlotRow[];
  countries: CountryRow[];
}
export interface FlowForm {
  base: NumbersRow & { slots: SlotRow[] };
  countries: CountryRow[];
  seasons: SeasonForm[];
}

const text = (n: number | null | undefined): string => (n === null || n === undefined ? "" : String(n));
const pct = (n: number | null | undefined): string => (n === null || n === undefined ? "" : String(Math.round(n * 1e8) / 1e6));
/** on a layer a saved null («not typed here») shows as a dash, so saving again keeps it; on the base it is an empty field */
export const NULL_MARK = "—";
const numbers = (s: Scalars, layer: boolean): NumbersRow => ({
  share: layer && s.firstWaveShare === null ? NULL_MARK : pct(s.firstWaveShare),
  wronged: layer && s.wrongedSlots === null ? NULL_MARK : text(s.wrongedSlots),
  times: text(s.maxWrongedTimes),
  sales: layer && s.successMinSales === null ? NULL_MARK : text(s.successMinSales),
});
const slotRows = (slots: Record<string, Record<string, number>> | undefined): SlotRow[] =>
  Object.entries(slots ?? {}).flatMap(([c, per]) => Object.entries(per).map(([product, n]) => ({ country: c, product, n: String(n) })));

/** The saved flow as fields. */
export function formOfFlow(flow: BankFlow): FlowForm {
  return {
    base: { ...numbers({ firstWaveShare: flow.base.firstWaveShare, wrongedSlots: flow.base.wrongedSlots, maxWrongedTimes: flow.base.maxWrongedTimes, successMinSales: flow.base.successMinSales }, false), slots: slotRows(flow.base.slots) },
    countries: Object.entries(flow.countries).map(([c, s]) => ({ country: c, ...numbers(s, true) })),
    seasons: flow.seasons.map((s) => ({ name: s.name, from: s.from, to: s.to, ...numbers(s, true), slots: slotRows(s.slots), countries: Object.entries(s.countries ?? {}).map(([c, v]) => ({ country: c, ...numbers(v, true) })) })),
  };
}

export type Doc = { ok: true; doc: Record<string, unknown> } | { ok: false; reason: string };

const blank = (s: string) => s.trim() === "";
const western = (s: string): string => s.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
/** a whole number: digits only («1,000» and «5%» are refused, never read as 1 or 5) */
const num = (s: string): number => (/^\d{1,9}$/.test(western(s)) ? Number(western(s)) : NaN);
/** the share: digits with one decimal point or Arabic comma, and an optional % */
const pctNum = (s: string): number => {
  const t = western(s).replace(/%$/, "").trim().replace("٫", ".");
  return /^\d{1,3}(\.\d{1,6})?$/.test(t) ? Number(t) : NaN;
};

/** the layer's three numbers: an empty field is left out (unchanged); `nullable` (the base) makes an empty field an explicit «not typed» */
function scalarsDoc(r: NumbersRow, base: boolean): { ok: true; v: Record<string, unknown> } | { ok: false; reason: string } {
  const v: Record<string, unknown> = {};
  if (blank(r.share)) {
    if (base) v.firstWaveShare = null;
  } else if (!base && r.share.trim() === NULL_MARK) v.firstWaveShare = null;
  else {
    const p = pctNum(r.share);
    if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, reason: "نسبة الدفعة الأولى من 0 لـ100" };
    v.firstWaveShare = Math.round(p * 1e6) / 1e8;
  }
  if (blank(r.wronged)) {
    if (base) v.wrongedSlots = null;
  } else if (!base && r.wronged.trim() === NULL_MARK) v.wrongedSlots = null;
  else {
    const w = num(r.wronged);
    if (!Number.isSafeInteger(w) || w < 0) return { ok: false, reason: "خانات المظلوم عدد صحيح" };
    v.wrongedSlots = w;
  }
  if (!blank(r.times)) {
    const t = num(r.times);
    if (!Number.isSafeInteger(t) || t < 0) return { ok: false, reason: "مرات الظلم عدد صحيح" };
    v.maxWrongedTimes = t;
  } else if (base) return { ok: false, reason: "اكتب كم مرة بينظلم الفيديو قبل ما يفشل" };
  const sales = r.sales ?? "";
  if (blank(sales)) {
    if (base) v.successMinSales = null;
  } else if (!base && sales.trim() === NULL_MARK) v.successMinSales = null;
  else {
    const n = num(sales);
    if (!Number.isSafeInteger(n) || n < 0) return { ok: false, reason: "حد المبيعات للناجح عدد صحيح" };
    v.successMinSales = n;
  }
  return { ok: true, v };
}

function slotsDoc(rows: SlotRow[]): { ok: true; v: Record<string, Record<string, number>> } | { ok: false; reason: string } {
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    if (blank(r.country) && blank(r.product) && blank(r.n)) continue;
    const c = r.country.trim().toUpperCase();
    const p = r.product.trim().toUpperCase();
    const n = num(r.n);
    if (!/^[A-Z]{2}$/.test(c)) return { ok: false, reason: "اكتب رمز البلد (حرفين مثل SY) بكل سطر" };
    if (!CODE.test(p)) return { ok: false, reason: "اكتب رمز المنتج بكل سطر" };
    if (blank(r.n)) return { ok: false, reason: `اكتب عدد الخانات للمنتج ${p}` };
    if (!Number.isSafeInteger(n) || n < 0) return { ok: false, reason: "عدد الخانات عدد صحيح" };
    if (Object.hasOwn(out, c) && Object.hasOwn(out[c]!, p)) return { ok: false, reason: `المنتج ${p} مكرر للبلد ${c}` };
    (out[c] ??= {})[p] = n;
  }
  return { ok: true, v: out };
}

function countriesDoc(rows: CountryRow[]): { ok: true; v: Record<string, Record<string, unknown>> } | { ok: false; reason: string } {
  const out: Record<string, Record<string, unknown>> = {};
  for (const r of rows) {
    if (blank(r.country) && blank(r.share) && blank(r.wronged) && blank(r.times) && blank(r.sales ?? "")) continue;
    const c = r.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return { ok: false, reason: "اكتب رمز البلد (حرفين مثل SY)" };
    if (Object.hasOwn(out, c)) return { ok: false, reason: `البلد ${c} مكرر` };
    const s = scalarsDoc(r, false);
    if (!s.ok) return s;
    out[c] = s.v;
  }
  return { ok: true, v: out };
}

/** The fields as the saved document, or the first thing that does not hold, in words. The result also passes `flowDocSchema` (checked by the door again). */
export function docOfForm(f: FlowForm): Doc {
  const base = scalarsDoc(f.base, true);
  if (!base.ok) return base;
  const slots = slotsDoc(f.base.slots);
  if (!slots.ok) return slots;
  const countries = countriesDoc(f.countries);
  if (!countries.ok) return countries;
  const seasons: Record<string, unknown>[] = [];
  for (const s of f.seasons) {
    const name = s.name.trim();
    if (!name) return { ok: false, reason: "للموسم اسم" };
    if (!validMd(s.from) || !validMd(s.to)) return { ok: false, reason: `موسم «${name}»: اكتب اليوم شهر-يوم مثل 11-15` };
    const sc = scalarsDoc(s, false);
    if (!sc.ok) return sc;
    const ss = slotsDoc(s.slots);
    if (!ss.ok) return ss;
    const sct = countriesDoc(s.countries);
    if (!sct.ok) return sct;
    seasons.push({ name, from: s.from, to: s.to, ...sc.v, ...(Object.keys(ss.v).length ? { slots: ss.v } : {}), ...(Object.keys(sct.v).length ? { countries: sct.v } : {}) });
  }
  const doc = { slots: slots.v, ...base.v, ...(Object.keys(countries.v).length ? { countries: countries.v } : {}), ...(seasons.length ? { seasons } : {}) };
  const checked = flowDocSchema.safeParse(doc);
  if (!checked.success) return { ok: false, reason: checked.error.issues[0]?.message ?? "فيه رقم مش صحيح" };
  return { ok: true, doc };
}
