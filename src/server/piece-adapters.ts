/**
 * WHAT THE SITE RUNS BY ITSELF (LEGO · L9/L10): a piece whose doer is the site and that has an adapter here is run in the worker; any other piece goes to its agent or person through the handoff queue. An adapter never
 * throws — a failure is a result — and what it leaves is one short line (`shortResult`) and, for the mechanical ones, the list of items the next piece works on (`Bag`). Never a customer's data.
 * L9 brought the engine and «نبّهني»; L10 brings the mechanical pieces that need no outside system: احسب · قارن · شيل المكرر · اختار أقوى · عدّ · وزّع · سمّي. Pieces that need a system (a sheet, a folder, a bank) wait for
 * their own adapter (docs/lego/GAPS.md) and are handed over meanwhile.
 */
import { addDays, ammanKey } from "@/core/dates";
import { SET_KEYS } from "@/core/numbers";
import { isMoneyKey } from "@/core/redact-money";
import { compareNumbers, countItems, countPerSupported, dedupeItems, filterItems, matchItems, nameItems, parseItemCond, splitByPerformance, splitItems, topBySupported, topItems, type Bag } from "@/core/run-bag";
import { getRules } from "./rules";
import { guardOutgoing } from "./run-rules";
import { shortResult } from "@/core/piece-run";
import type { Slots } from "@/core/pieces";
import type { WfNode } from "@/core/workflow";
import { loadNumbers } from "@/lib/numbers-view";
import { metricLabel } from "@/lib/glossary";
import { connectedFrom, missingConnection, missingKeySentence, type ConnKey } from "@/core/connected";
import { createTextFile, driveFromEnv, listNewFiles } from "@/adapters/drive";
import { allowedChats, sendTelegram, telegramFromEnv } from "@/adapters/telegram";
import { isPrivateIp, replyNote, resolveTarget, signBody, siteConfigFrom, type SiteConfig } from "@/core/step-exec";
import { SheetsError, appendRows, parseRef, readRows } from "@/adapters/sheets";
import { SHEETS_OFF_WORDS, sheetsOff } from "./sheets-switch";
import { refuseIfPrivate } from "@/core/push-rows";
import { cleanItems, type Item } from "@/core/run-bag";
import type { Breach } from "@/core/run-rules";
import type { RuleLike } from "@/core/sentence-rules";
import { db } from "./db";
import { createNotification } from "./notify";
import { knownTopic, nameKey, TOPIC_CATALOG } from "@/core/telegram-topics";
import { loadBook, sendReport } from "./topics";
import { OmsError, readOrders as readOmsOrders, type OmsOrder } from "@/adapters/oms";
import { groupPages, withCost } from "@/core/page-orders";
import { keyMs } from "@/core/dates";
import { omsBaseUrl, omsToken } from "./env";

export interface AdapterCtx {
  workflow: string;
  workflowId: string;
  workflowName: string;
  runRef: string;
  node: WfNode;
  /** the short result of the piece before this one */
  prev: string | null;
  /** what passes between the pieces of this run */
  bag: Bag;
  now: Date;
  /** LEGO · L23: the way out to the network — the same one the old steps use (a name that points to a private address is refused) */
  deps?: { fetch: typeof fetch; resolve: (host: string) => Promise<string[]>; cfg: SiteConfig };
}
export type AdapterResult = { ok: true; note: string; bag?: Bag } | { ok: false; error: string; retryable: boolean; /** LEGO · L21: a rule was broken — what its «وإذا انكسرت» says happens to the run (instead of the plain fallback) */ breach?: Breach; rule?: RuleLike };
export type Adapter = (c: AdapterCtx) => Promise<AdapterResult>;
export interface AdapterDef {
  run: Adapter;
  /** the connection this piece needs (a system the owner links in «الإعدادات ← الربط») — when it is not made the piece says «ناقصها ربط» and goes to its fallback */
  needs?: (slots: Slots) => ConnKey | null;
  /** can the site carry out THIS piece with these words? (default yes) */
  supports?: (slots: Slots) => boolean;
}

const refuse = (error: string): AdapterResult => ({ ok: false, error, retryable: false });
const URGENCY = { "بصمت": "yellow", "برنّة": "orange", "برنّة عالية": "red" } as const;

/** «نبّهني»: a notice to the owner — once per run and piece (its key), with what the piece before it found. */
const notify: AdapterDef = {
  run: async (c) => {
    const how = c.node.slots?.how ?? "برنّة";
    const urgency = URGENCY[how as keyof typeof URGENCY] ?? "orange";
    const body = shortResult(c.prev) ?? undefined;
    // T9 · D168: the task's own message goes to the Telegram topic the task chose (none chosen: the site says «ناقص» once and the message stays on the phone and the bell)
    const wf = await db.workflow.findUnique({ where: { id: c.workflowId }, select: { resultTopic: true } }).catch(() => null);
    const r = await createNotification({ urgency, title: c.workflowName.slice(0, 200), ...(body ? { body } : {}), href: `/tasks/${c.workflow}`, source: "workflow", key: `run:${c.runRef}:${c.node.id}`, ...(wf?.resultTopic ? { topic: wf.resultTopic } : {}) });
    return { ok: true, note: r.created ? "انبعت إشعار للمالك" : "الإشعار انبعت قبل" };
  },
};

// ───────────────────────────── numbers ─────────────────────────────

const isSet = (k: string): k is (typeof SET_KEYS)[number] => (SET_KEYS as readonly string[]).includes(k);
/** The site's own number for a key over a day-range (Amman keys). Money (profit, margin …) is never put on a run's lines. */
export async function numberOf(key: string, from: string, to: string, now: Date, which: "current" | "avg7" | "prev" = "current"): Promise<number | null> {
  if (key.startsWith("counter:")) {
    const rows = await db.counterDay.findMany({ where: { key: key.slice(8), day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } } });
    return rows.length ? rows.reduce((s, r) => s + Number(r.value), 0) : null;
  }
  if (!isSet(key)) return null;
  const n = await loadNumbers({ d: "custom", from, to }, now);
  if (n.demo) return null;
  const v = n.totals[which][key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
const metricOk = (m: string | undefined): boolean => !!m && !isMoneyKey(m) && (isSet(m) || /^counter:[a-z][a-z0-9_-]{1,39}$/.test(m));
const labelOf = (key: string) => (key.startsWith("counter:") ? key.slice(8) : metricLabel(key));

/** «احسب …»: the site's own number for today, by code. A number it does not know is said so («—»), never zero. */
const calc: AdapterDef = {
  supports: (s) => metricOk(s.metric),
  run: async (c) => {
    const key = c.node.slots?.metric ?? "";
    const today = ammanKey(c.now);
    const v = await numberOf(key, today, today, c.now);
    const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
    return { ok: true, note: `${labelOf(key)} اليوم: ${v === null ? "— (مش معروف هلق)" : nf.format(v)}`, bag: { ...c.bag, metric: { key, value: v, label: labelOf(key) } } };
  },
};

const COMPARE = ["مبارح", "آخر 7 أيام", "الأسبوع الماضي", "مرجع القواعد"];
/** The number of the owner's campaign rules a metric is compared with («مرجع القواعد»): only the ones that mean the same thing. */
const RULE_OF_METRIC: Record<string, (r: Awaited<ReturnType<typeof getRules>>["rules"]) => number | null> = {
  costPerOrder: (r) => r.targetCost,
  costPerConfirmed: (r) => r.scale.maxCost,
};
/** «قارن مع …»: the number «احسب» just found against yesterday, the average of the last 7 days, or the same day last week. Needs that number. */
const compare: AdapterDef = {
  // «مرجع القواعد» only for the numbers that have one (a metric with no rule number goes to someone)
  supports: (s) => COMPARE.includes(s.with ?? ""),
  run: async (c) => {
    const m = c.bag.metric;
    const against = c.node.slots?.with ?? "";
    // T8 · D161: a list of pages (each with the real cost of an order) is compared with the owner's target cost: every line says whether it is above it
    if (!m && against === "مرجع القواعد" && c.bag.items?.some((i) => typeof i.costPerOrder === "number")) {
      const target = (await getRules()).rules.targetCost;
      if (target === null || target === undefined) return refuse("ناقص: رقم الهدف لتكلفة الطلب — اكتبه من «القواعد»");
      const items = c.bag.items.map((i) => (typeof i.costPerOrder === "number" ? { ...i, targetCost: target, aboveTarget: i.costPerOrder > target ? 1 : 0 } : i));
      const known = items.filter((i) => typeof i.costPerOrder === "number");
      return { ok: true, note: `${known.filter((i) => i.aboveTarget === 1).length} صفحة فوق الهدف (${target}) من ${known.length} صفحة تكلفتها معروفة`, bag: { ...c.bag, items } };
    }
    if (!m) return refuse("ما في رقم نقارنه — حط «احسب» قبلها");
    const today = ammanKey(c.now);
    if (against === "مرجع القواعد") {
      const pick = RULE_OF_METRIC[m.key];
      if (!pick) return refuse(`«${m.label ?? m.key}» ما إلها رقم بقواعد الحملات — قارنها بغير مرجع`);
      const ref = pick((await getRules()).rules);
      const out = compareNumbers(m.label ?? labelOf(m.key), m.value, ref, "مرجع القواعد");
      return out.ok ? { ok: true, note: ref === null ? `${out.note.replace(/\(ناقص رقم.*\)/, "")}(المرجع مش مكتوب بقواعد الحملات)`.slice(0, 200) : out.note } : refuse(out.error);
    }
    const then =
      against === "مبارح" ? await numberOf(m.key, addDays(today, -1), addDays(today, -1), c.now)
      : against === "الأسبوع الماضي" ? await numberOf(m.key, addDays(today, -7), addDays(today, -7), c.now)
      : await numberOf(m.key, addDays(today, -7), addDays(today, -1), c.now, "current");
    // the last 7 days is a total: as a daily average for the numbers that add up across days
    const per = against === "آخر 7 أيام" && then !== null && !m.key.startsWith("counter:") && isSet(m.key) && FLOW_ADD.has(m.key) ? then / 7 : then;
    const out = compareNumbers(m.label ?? labelOf(m.key), m.value, per, against === "آخر 7 أيام" ? "معدّل آخر 7 أيام" : against);
    return out.ok ? { ok: true, note: out.note } : refuse(out.error);
  },
};
const FLOW_ADD = new Set(["spend", "pixelPurchases", "ordersIn", "uniqueCustomers", "confirmed", "rejected", "cancelled", "shippedOrders", "shippedPieces", "delivered", "returned"]);

// ───────────────────────────── lists ─────────────────────────────

const itemKeyOf = (i: import("@/core/run-bag").Item): string => String(i.id ?? i.key ?? i["اسم"] ?? i.name ?? i.title ?? i.text ?? JSON.stringify(i)).trim().toLowerCase();
const needItems = (c: AdapterCtx) => (c.bag.items?.length ? null : refuse("ما في قائمة من القطعة اللي قبل"));

const dedupe: AdapterDef = {
  supports: (s) => ["السجل", "آخر 30 يوم", "الشيت", "البنك"].includes(s.against ?? ""),
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    // against a list a reader left (the sheet, the bank): its keys are what was done
    const against = c.node.slots?.against ?? "";
    if (against === "الشيت" || against === "البنك") {
      const list = c.bag.lists?.[against];
      if (!list) return refuse(`ما في قائمة «${against}» — اقراها بقطعة قبل هاي`);
      const r = dedupeItems(c.bag.items!, new Set(list.map((i) => itemKeyOf(i))));
      return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
    }
    const since = new Date(c.now.getTime() - (c.node.slots?.against === "آخر 30 يوم" ? 30 : 365) * 86_400_000);
    const past = await db.workflowRun.findMany({ where: { workflowId: c.workflowId, ref: { not: c.runRef }, startedAt: { gte: since } }, select: { bag: true }, take: 200 });
    const itemKey = itemKeyOf;
    const seen = new Set<string>();
    for (const r of past) for (const i of (r.bag as Bag | null)?.items ?? []) seen.add(itemKey(i));
    const r = dedupeItems(c.bag.items!, seen);
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

const top: AdapterDef = {
  supports: (s) => topBySupported(s.by),
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const r = topItems(c.bag.items!, Number(c.node.slots?.n ?? 5) || 5, c.node.slots?.by ?? "");
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

const count: AdapterDef = {
  supports: (s) => countPerSupported(s.per),
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const r = countItems(c.bag.items!, c.node.slots?.per ?? "");
    return r.ok ? { ok: true, note: r.note } : refuse(r.error);
  },
};

/** What each one finished in the last thirty days, from the site's own records: the runs an agent logged as done, the tasks a person finished. Nobody on the list with nothing recorded is `null` (not known). */
async function performanceOf(actors: readonly string[], now: Date): Promise<Record<string, number | null>> {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [runs, tasks] = await Promise.all([db.workflowRun.findMany({ where: { status: "ok", startedAt: { gte: since } }, select: { doneBy: true }, take: 2000 }), db.task.findMany({ where: { status: "done", updatedAt: { gte: since } }, select: { assignee: true }, take: 2000 })]);
  const out: Record<string, number | null> = {};
  for (const a of actors) {
    const n = runs.filter((r) => r.doneBy === a).length + tasks.filter((t) => t.assignee === a).length;
    out[a] = n > 0 ? n : null;
  }
  return out;
}

const split: AdapterDef = {
  supports: (s) => ["بالتساوي", "بالدور", "حسب الأداء"].includes(s.how ?? ""),
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const who = (c.node.slots?.actors ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    if (c.node.slots?.how === "حسب الأداء") {
      const p = splitByPerformance(c.bag.items!, who, await performanceOf(who, c.now));
      return p.ok ? { ok: true, note: p.note, bag: { ...c.bag, items: p.items! } } : refuse(p.error);
    }
    const r = splitItems(c.bag.items!, who, c.node.slots?.how ?? "");
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

const name: AdapterDef = {
  supports: (s) => !!s.pattern,
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const r = nameItems(c.bag.items!, c.node.slots?.pattern ?? "");
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

/** «خلّي بس اللي {شرط}» on the fields of the items the piece before left («score > 7», «السعر أقل من 5»). */
const filter: AdapterDef = {
  supports: (s) => parseItemCond(s.cond) !== null,
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const cond = parseItemCond(c.node.slots?.cond);
    if (!cond) return refuse("الشرط مش مفهوم");
    const r = filterItems(c.bag.items!, cond);
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

/** «طابق مع {what}»: the items against the list a reader left under that name; each item is marked `matched`. */
const match: AdapterDef = {
  supports: (s) => !!s.what?.trim(),
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const what = c.node.slots?.what ?? "";
    const other = c.bag.lists?.[what] ?? c.bag.lists?.[Object.keys(c.bag.lists ?? {}).find((k) => k.toLowerCase() === what.toLowerCase()) ?? ""];
    if (!other) return refuse(`ما في قائمة باسم «${what}» — اقراها بقطعة قبل هاي`);
    const r = matchItems(c.bag.items!, other);
    return r.ok ? { ok: true, note: r.note, bag: { ...c.bag, items: r.items! } } : refuse(r.error);
  },
};

// ───────────────────────────── Google Sheets (L18) ─────────────────────────────

const onSheets = (s: Slots) => s.sys === "sheets";
/** The ref of an object of a system for a capability (a sheet's id): what the owner named it, or an id he typed himself. */
async function refOf(system: string, capability: string, what: string): Promise<string | null> {
  const row = await db.systemObject.findFirst({ where: { system, capability, label: what, active: true } });
  if (row?.ref) return row.ref;
  return parseRef(what) ? what : null;
}
const numeric = (v: string): string | number => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);

/** «اقرا {what} من الشيت»: the rows of the sheet become items (the first row is the header) — and a list under its name, for the pieces that match against it. */
const readSheet: AdapterDef = {
  needs: (s) => (onSheets(s) ? "sheets" : null),
  supports: (s) => onSheets(s) && !!s.what?.trim(),
  run: async (c) => {
    if (await sheetsOff()) return refuse(SHEETS_OFF_WORDS);
    const o = driveFromEnv();
    if (!o) return refuse(missingConnection("sheets"));
    const what = c.node.slots?.what ?? "";
    const ref = await refOf("sheets", "read", what);
    if (!ref) return refuse(`ناقص: رابط «${what}» — ضيفه بأغراض النظام «Google Sheets»`);
    try {
      const { rows } = await readRows(o, ref);
      const items: Item[] = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, numeric(v)])));
      // a sheet with a customer's name or phone in it is not read: the rows go to a model and to other people
      const priv = refuseIfPrivate(JSON.stringify(items));
      if (priv) return refuse(`الشيت «${what}» فيه بيانات زبون أو مفاتيح — ما بنقراه`);
      return { ok: true, note: `قرينا ${items.length} صف من «${what}»`, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items, "الشيت": items } } };
    } catch (e) {
      return e instanceof SheetsError ? { ok: false, error: e.message, retryable: e.status === 429 || e.status >= 500 } : { ok: false, error: "ما قدرنا نقرا الشيت", retryable: true };
    }
  },
};

/** «سجّل {what} على الشيت»: the items are added as rows, in the order of the sheet's own header row (nothing is overwritten). */
const rowsToSheet: AdapterDef = {
  needs: (s) => (onSheets(s) ? "sheets" : null),
  supports: (s) => onSheets(s) && !!s.what?.trim(),
  run: async (c) => {
    if (await sheetsOff()) return refuse(SHEETS_OFF_WORDS);
    const o = driveFromEnv();
    if (!o) return refuse(missingConnection("sheets"));
    const bad = needItems(c);
    if (bad) return bad;
    const what = c.node.slots?.what ?? "";
    const ref = await refOf("sheets", "rows", what);
    if (!ref) return refuse(`ناقص: رابط «${what}» — ضيفه بأغراض النظام «Google Sheets»`);
    const items = c.bag.items!;
    const priv = refuseIfPrivate(JSON.stringify(items));
    if (priv) return refuse(priv);
    try {
      const { headers } = await readRows(o, ref).catch(() => ({ headers: [] as string[] }));
      const cols = headers.length ? headers : [...new Set(items.flatMap((i) => Object.keys(i)))].slice(0, 12);
      const n = await appendRows(o, ref, items.map((i) => cols.map((h) => i[h] ?? "")));
      return { ok: true, note: `سجّلنا ${n} صف بـ«${what}»` };
    } catch (e) {
      return e instanceof SheetsError ? { ok: false, error: e.message, retryable: e.status === 429 || e.status >= 500 } : { ok: false, error: "ما قدرنا نسجّل بالشيت", retryable: true };
    }
  },
};

// ───────────────────────────── Google Drive (L19) ─────────────────────────────

const onDrive = (s: Slots) => s.sys === "drive";
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
/** A list as CSV (a cell that starts like a formula is made plain text so opening it in a sheet runs nothing). */
export function toCsv(items: readonly Item[]): string {
  const cols = [...new Set(items.flatMap((i) => Object.keys(i)))].slice(0, 12);
  return [cols.map(csvCell).join(","), ...items.map((i) => cols.map((c) => csvCell(i[c])).join(","))].join("\n");
}

/** «راقب {what} على Drive»: the files that arrived in the folder since the last time this task looked (the first time: the last day). Names and kinds only — never a file's content. */
const watchDrive: AdapterDef = {
  needs: (s) => (onDrive(s) ? "drive" : null),
  supports: (s) => onDrive(s) && !!s.what?.trim(),
  run: async (c) => {
    const o = driveFromEnv();
    if (!o) return refuse(missingConnection("drive"));
    const what = c.node.slots?.what ?? "";
    const ref = await refOf("drive", "watch", what);
    if (!ref) return refuse(`ناقص: رابط المجلد «${what}» — ضيفه بأغراض النظام «Google Drive»`);
    const last = await db.workflowRun.findFirst({ where: { workflowId: c.workflowId, status: "ok", ref: { not: c.runRef } }, orderBy: { startedAt: "desc" } });
    const since = last ? last.startedAt : new Date(c.now.getTime() - 86_400_000);
    try {
      const files = await listNewFiles(o, ref, since);
      // a file named with a phone or an e-mail is not carried further
      const items: Item[] = files.map((f) => ({ id: f.id, name: f.name.slice(0, 120), kind: f.mimeType.split("/").pop()!.slice(0, 40), at: f.createdTime })).filter((i) => !refuseIfPrivate(String(i.name)));
      const left = files.length - items.length;
      return { ok: true, note: `${items.length} ملف جديد بـ«${what}»${left ? ` (${left} اسمه فيه بيانات زبون — انتركوا)` : ""}`, bag: { ...c.bag, items } };
    } catch {
      return { ok: false, error: "ما قدرنا نقرا المجلد من درايف", retryable: true };
    }
  },
};

/** «احفظ {what} على Drive»: the list is saved as a CSV file in the folder (a new file; nothing is replaced or deleted). */
const saveToDrive: AdapterDef = {
  needs: (s) => (onDrive(s) ? "drive" : null),
  supports: (s) => onDrive(s) && !!s.what?.trim(),
  run: async (c) => {
    const o = driveFromEnv();
    if (!o) return refuse(missingConnection("drive"));
    const bad = needItems(c);
    if (bad) return bad;
    const what = c.node.slots?.what ?? "";
    const ref = await refOf("drive", "save", what);
    if (!ref) return refuse(`ناقص: رابط المجلد «${what}» — ضيفه بأغراض النظام «Google Drive»`);
    const csv = toCsv(c.bag.items!);
    const priv = refuseIfPrivate(csv);
    if (priv) return refuse(priv);
    try {
      await createTextFile(o, ref, `${c.workflowName.slice(0, 60)} ${ammanKey(c.now)}.csv`, csv);
      return { ok: true, note: `حفظنا ${c.bag.items!.length} عنصر بملف بمجلد «${what}»` };
    } catch {
      return { ok: false, error: "ما قدرنا نحفظ الملف بدرايف", retryable: true };
    }
  },
};

// ───────────────────────────── the orders system (L20) ─────────────────────────────

const onOrders = (s: Slots) => s.sys === "orders";
/** The words a view of the orders is asked for in: today · yesterday · the last 7 days (the object's own `ref` says it, else its name does). */
export function ordersView(label: string, ref?: string | null): "today" | "yesterday" | "7d" | null {
  const w = `${ref ?? ""} ${label}`;
  if (/\b7d\b|7 أيام|اسبوع|أسبوع/.test(w)) return "7d";
  if (/yesterday|مبارح|امبارح/.test(w)) return "yesterday";
  if (/today|اليوم|هلق/.test(w)) return "today";
  return null;
}

/** What a view of the orders is about: the numbers of each product (the default), or each landing page of each product (T8 · D161). */
export function ordersKind(label: string, ref?: string | null): "products" | "pages" | "queue" {
  const text = `${ref ?? ""} ${label}`;
  if (/\bqueue\b|طابور/.test(text)) return "queue";
  return /\bpages\b|صفحات/.test(text) ? "pages" : "products";
}
/** The window of a view as instants on the Amman clock (UTC+3): today, yesterday, or the last 7 days up to now. */
export function viewWindow(view: "today" | "yesterday" | "7d", now: Date): { from: Date; to: Date } {
  const today = ammanKey(now);
  const start = (key: string) => new Date(keyMs(key) - 3 * 3_600_000);
  if (view === "today") return { from: start(today), to: new Date(start(today).getTime() + 86_400_000) };
  if (view === "yesterday") return { from: start(addDays(today, -1)), to: start(today) };
  return { from: start(addDays(today, -6)), to: new Date(start(today).getTime() + 86_400_000) };
}

/** The orders of a window straight from the OMS, with the key saved on the site (the network is the one the run was handed: a test hands in its own). Never a name, phone or address — the OMS door has none. */
async function liveOrders(c: AdapterCtx, from: Date): Promise<{ ok: true; orders: OmsOrder[] } | { ok: false; error: string; retryable: boolean }> {
  const baseUrl = omsBaseUrl();
  const token = omsToken();
  if (!baseUrl || !token) return { ok: false, error: missingConnection("oms"), retryable: false };
  try {
    return { ok: true, orders: await readOmsOrders({ baseUrl, token, fetch: c.deps?.fetch, sleep: async () => {} }, from) };
  } catch (e) {
    if (e instanceof OmsError) return { ok: false, error: e.status === 401 || e.status === 403 ? `نظام الطلبات رفض المفتاح (${e.status}) — راجعه من الربط ← الـOMS` : `نظام الطلبات ردّ ${e.status}`, retryable: e.status >= 500 || e.status === 429 };
    return { ok: false, error: "ما قدرنا نقرا من نظام الطلبات (انقطع الاتصال أو الرد مش بالشكل المتفق عليه)", retryable: true };
  }
}

/** «اقرا {طلبات صفحات الهبوط} من نظام الطلبات»: one line per product and landing page with its orders, confirmed, cancelled and — when the ads' spend is known — the real cost of an order (T8 · D161). */
async function readOrderPages(c: AdapterCtx, what: string, view: "today" | "yesterday" | "7d"): Promise<AdapterResult> {
  const { from, to } = viewWindow(view, c.now);
  const r = await liveOrders(c, from);
  if (!r.ok) return r;
  const { loadPageSpend } = await import("./page-numbers");
  const money = await loadPageSpend(from, to).catch(() => null);
  const grouped = groupPages(r.orders, money?.landing ?? [], from, to);
  const rows = money ? withCost(grouped, money.spend, money.fx) : grouped;
  const items: Item[] = rows.slice(0, 200).map((x) => {
    const item: Item = { product: x.product, page: x.page, orders: x.orders, confirmed: x.confirmed, cancelled: x.cancelled };
    if (x.lp) item.lp = x.lp;
    if (x.costPerOrder !== null) item.costPerOrder = x.costPerOrder;
    return item;
  });
  const known = rows.filter((x) => x.costPerOrder !== null).length;
  const note = `${items.length} صفحة بـ«${what}»${items.length ? ` — تكلفة الطلب معروفة لـ${known} منها${money ? "" : " (أرقام الصرف مش متوفرة هلق)"}` : " (ما في طلبات بهالفترة)"}`;
  return { ok: true, note, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items } } };
}

/** How far back the orders door is asked for the queue (the door's own limit is 31 days of updates). */
const QUEUE_DAYS = 30;

/**
 * «اقرا {عدد الطلبات بطابور الجديد} من نظام الطلبات» (T8 · D165): how many orders are in the «new» state right now — a count, straight from the OMS with the site's key. Only the «new» queue is known (the door has
 * no other queue); an order that has not been touched for more than the window is not seen, and the note says so. Never an order, a name, a phone or an address.
 */
async function readQueue(c: AdapterCtx, what: string): Promise<AdapterResult> {
  if (!/جديد|new/i.test(what)) return refuse(`«${what}»: الطابور الوحيد اللي بعرفه هو «الجديد»`);
  const r = await liveOrders(c, new Date(c.now.getTime() - QUEUE_DAYS * 86_400_000));
  if (!r.ok) return r;
  const n = r.orders.filter((o) => o.status === "new" && !o.is_fake).length;
  const items: Item[] = [{ queue: "جديد", orders: n }];
  return { ok: true, note: `${n} طلب بطابور الجديد (آخر ${QUEUE_DAYS} يوم)`, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items } } };
}

/**
 * «اقرا {طلبات} من نظام الطلبات»: COUNTS AND TOTALS ONLY — a line per product with its orders, confirmed, rejected, cancelled, shipped, delivered, returned and the confirmation rate, from the numbers the site already holds of that system
 * (`loadNumbers`). No order, no customer, no phone, no address, no money figure ever leaves it.
 */
const readOrders: AdapterDef = {
  needs: (s) => (onOrders(s) ? "oms" : null),
  supports: (s) => onOrders(s) && !!s.what?.trim(),
  run: async (c) => {
    if (!connectedFrom(process.env).oms) return refuse(missingConnection("oms"));
    const what = c.node.slots?.what ?? "";
    const row = await db.systemObject.findFirst({ where: { system: "orders", capability: "read", label: what, active: true } });
    if (ordersKind(what, row?.ref) === "queue") return readQueue(c, what);
    const view = ordersView(what, row?.ref);
    if (!view) return refuse(`«${what}» مش عرض بعرفه: اليوم · مبارح · آخر 7 أيام`);
    if (ordersKind(what, row?.ref) === "pages") return readOrderPages(c, what, view);
    const n = await loadNumbers({ d: view }, c.now);
    if (n.demo) return refuse("نظام الطلبات مش مربوط بأرقام حقيقية");
    const items: Item[] = [];
    for (const p of n.products.slice(0, 200)) {
      const x = p.current;
      const item: Item = { product: p.name.slice(0, 80) };
      for (const [k, v] of Object.entries({ orders: x.ordersIn, confirmed: x.confirmed, rejected: x.rejected, cancelled: x.cancelled, shipped: x.shippedOrders, delivered: x.delivered, returned: x.returned, confirmRate: x.confirmRate })) if (typeof v === "number" && Number.isFinite(v)) item[k] = v;
      items.push(item);
    }
    return { ok: true, note: `${items.length} منتج بـ«${what}» من نظام الطلبات`, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items } } };
  },
};



// ───────────────────────────── the words that go out, and the Workspace (L21) ─────────────────────────────

/** The text a piece sends: the one an earlier piece left (`Bag.text`), checked against the rules that are on (no customer data, what a rule says it must hold, the mention alone on the last line). A broken rule does what its «وإذا انكسرت» says. */
async function textToSend(c: AdapterCtx): Promise<{ text: string } | AdapterResult> {
  const text = (c.bag.text ?? "").trim();
  if (!text) return refuse("ما في نص جاهز — اكتبه بقطعة قبل هاي");
  const g = await guardOutgoing(text, c.node, c.workflow);
  if (!g.ok) return { ok: false, error: g.why ?? "الرسالة ما مرّت", retryable: false, ...(g.breach ? { breach: g.breach } : {}), ...(g.rule ? { rule: g.rule } : {}) };
  return { text };
}
const isResult = (x: { text: string } | AdapterResult): x is AdapterResult => "ok" in x;

const onWorkspace = (s: Slots) => s.sys === "workspace";
/** «انشر بـ{what} على الورك سبيس»: a card for the person named in «المنشن» — made as a task of the team's board; the site's own door to the Workspace sends it within minutes (once). */
const postWorkspace: AdapterDef = {
  needs: (s) => (onWorkspace(s) ? "workspace" : null),
  supports: (s) => onWorkspace(s) && !!s.what?.trim(),
  run: async (c) => {
    if (!connectedFrom(process.env).workspace) return refuse(missingConnection("workspace"));
    const who = c.node.slots?.mention?.trim();
    if (!who || who === "none") return refuse("اختار الشخص بالمنشن — الكرت بينعمل إله");
    const t = await textToSend(c);
    if (isResult(t)) return t;
    const what = c.node.slots?.what ?? "";
    const linkId = `${c.workflow}:${c.runRef}:${c.node.id}`.slice(0, 120);
    if (await db.task.findFirst({ where: { linkType: "workflow", linkId } })) return { ok: true, note: "الكرت انعمل قبل" };
    const first = t.text.split("\n")[0]!.trim();
    await db.task.create({ data: { title: `${what}: ${first}`.slice(0, 160), note: t.text.slice(0, 1500), assignee: who, executor: "person", status: "new", board: "main", source: "workflow", linkType: "workflow", linkId } });
    return { ok: true, note: `جهّزنا كرت لـ${who} بالورك سبيس` };
  },
};

// ───────────────────────────── Telegram (L22) ─────────────────────────────

const onTelegram = (s: Slots) => s.sys === "telegram";

/** Sends the text to a chat the bot may talk to — once for this piece in this run. */
async function sendToChat(c: AdapterCtx, chat: string, text: string, said: string): Promise<AdapterResult> {
  const o = telegramFromEnv();
  if (!o) return refuse(missingConnection("telegram"));
  if (!allowedChats().has(chat)) return refuse("المحادثة مش من المسموحات للبوت");
  if (c.bag.sent?.includes(c.node.id)) return { ok: true, note: "الرسالة انبعتت قبل" };
  try {
    await sendTelegram({ ...o, chatId: chat }, text);
  } catch (e) {
    // the token is part of Telegram's address: only the status is said, never the error
    return { ok: false, error: e instanceof Error && /answered (\d+)/.test(e.message) ? `تيليجرام ردّ ${e.message.match(/answered (\d+)/)![1]}` : "تيليجرام ما ردّ", retryable: true };
  }
  return { ok: true, note: said, bag: { ...c.bag, sent: [...(c.bag.sent ?? []), c.node.id] } };
}

/** «ابعت رسالة لـ{شخص} على تيليجرام»: to the owner (his own chat) or to a person whose chat was linked as an object of the system (`ref` = the chat). Only chats the bot is allowed to talk to. */
const msgTelegram: AdapterDef = {
  needs: (s) => (onTelegram(s) ? "telegram" : null),
  supports: (s) => onTelegram(s) && !!s.actor?.trim() && s.actor !== "all",
  run: async (c) => {
    if (!telegramFromEnv()) return refuse(missingConnection("telegram"));
    const who = c.node.slots?.actor?.trim() ?? "";
    let chat: string | null = who === "owner" ? (telegramFromEnv()?.chatId ?? null) : null;
    if (!chat) {
      const a = await db.actor.findUnique({ where: { key: who }, select: { name: true } });
      const row = (await db.systemObject.findMany({ where: { system: "telegram", capability: "msg", active: true } })).find((o) => o.label === who || (!!a && o.label === a.name));
      chat = row?.ref ?? null;
    }
    if (!chat) return refuse(`ما في محادثة تيليجرام مربوطة لـ«${who}» — ضيفها بأغراض النظام «تيليجرام»`);
    const t = await textToSend(c);
    if (isResult(t)) return t;
    return sendToChat(c, chat, t.text, `بعتنا رسالة لـ${who} على تيليجرام`);
  },
};

/** «انشر بـ{what} على تيليجرام»: to the chat or channel the object stands for. */
const postTelegram: AdapterDef = {
  // T9 · D168: a topic of the register needs only the bot's key (its group comes from the register, not from the owner's own chat)
  needs: (s) => (onTelegram(s) && !TOPIC_CATALOG.some((t) => nameKey(t.name) === nameKey(s.what ?? "")) ? "telegram" : null),
  supports: (s) => onTelegram(s) && !!s.what?.trim(),
  run: async (c) => {
    const what = c.node.slots?.what ?? "";
    // T9 · D168: «انشر بـ«المشاكل» على تيليجرام» — a name the topics register knows goes to that topic (its group and number are the owner's data); a topic that is not set stops with «ناقص» and goes nowhere else
    if (knownTopic(await loadBook(), what)) {
      const t = await textToSend(c);
      if (isResult(t)) return t;
      if (c.bag.sent?.includes(c.node.id)) return { ok: true, note: "الرسالة انبعتت قبل" };
      const r = await sendReport(what, t.text);
      if (!r.ok) return { ok: false, error: r.error, retryable: r.retryable };
      return { ok: true, note: `نشرنا بتوبيك «${r.topic}» على تيليجرام`, bag: { ...c.bag, sent: [...(c.bag.sent ?? []), c.node.id] } };
    }
    if (!telegramFromEnv()) return refuse(missingConnection("telegram"));
    const chat = await refOf("telegram", "post", what);
    if (!chat) return refuse(`«${what}» ما إله محادثة — ضيفه بأغراض النظام «تيليجرام»`);
    const t = await textToSend(c);
    if (isResult(t)) return t;
    return sendToChat(c, chat, t.text, `نشرنا بـ«${what}» على تيليجرام`);
  },
};

/** `post` is carried out by the system the piece is for: the Workspace (a card) or Telegram (a message). */
const postAny: AdapterDef = {
  needs: (s) => postWorkspace.needs!(s) ?? postTelegram.needs!(s),
  supports: (s) => postWorkspace.supports!(s) || postTelegram.supports!(s),
  run: (c) => (onTelegram(c.node.slots ?? {}) ? postTelegram.run(c) : postWorkspace.run(c)),
};

const onSite = (s: Slots) => s.sys === "mediabuyer";
/**
 * «اقرا {…} من الميديا باير» (T8 · D166): the site's own views for the day's report — «جدول تشغيل مهام اليوم» (counts and the tasks that broke), «أرقام اليوم» (the site's own spend · orders · confirmed · delivered, «—» when
 * unknown) and «قدرة الرد» (the replies system's last reading; with no replies key saved it stops with the exact key sentence). Words and counts only, no customer data, nothing written.
 */
const readSite: AdapterDef = {
  supports: (s) => onSite(s) && /جدول|أرقام|ارقام|قدرة/.test(s.what ?? ""),
  run: async (c) => {
    const what = c.node.slots?.what ?? "";
    const reads = await import("./site-reads");
    const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
    if (/جدول/.test(what)) {
      const t = await reads.readRunTableToday(c.now, /مبارح/.test(what) ? "yesterday" : "today");
      if (!t) return refuse("جدول التشغيل مش متوفر هلق (الموقع بلا تشغيلات حقيقية)");
      const items: Item[] = t.problems.map((p) => ({ task: p.task, state: p.state, ...(p.why ? { why: p.why } : {}) }));
      const w = (k: string, label: string) => (t.counts[k as keyof typeof t.counts] ? `${label} ${t.counts[k as keyof typeof t.counts]}` : null);
      const line = [w("done", "تمت"), w("broke", "تعطّلت"), w("missed", "فاتت"), w("decision", "بانتظار قرارك"), w("wait", "واقفة"), w("run", "شغّالة")].filter(Boolean).join(" · ") || "ما في تشغيلات اليوم";
      return { ok: true, note: `جدول ${/مبارح/.test(what) ? "مبارح" : "اليوم"}: ${line}`, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items } } };
    }
    if (/أرقام|ارقام/.test(what)) {
      const yday = /مبارح/.test(what);
      const today = yday ? addDays(reads.todayKey(c.now), -1) : reads.todayKey(c.now);
      const items: Item[] = [];
      for (const [key, label] of reads.DAY_NUMBERS) {
        const v = await numberOf(key, today, today, c.now);
        items.push(v === null ? { number: label, value: "—" } : { number: label, value: v });
      }
      const line = items.map((i) => `${i.number} ${typeof i.value === "number" ? nf.format(i.value) : "—"}`).join(" · ");
      return { ok: true, note: `أرقام ${yday ? "مبارح" : "اليوم"}: ${line}`, bag: { ...c.bag, lists: { ...(c.bag.lists ?? {}), [what]: items } } };
    }
    if (!process.env.REPLIES_BASE_URL?.trim() || !process.env.REPLIES_TOKEN?.trim()) return refuse(missingKeySentence("مفتاح نظام الردود", "نظام الردود"));
    const r = await reads.readRepliesLast();
    if (!r) return { ok: true, note: "قدرة الرد: — (لسا ما انقرت، القراءة كل ربع ساعة)", bag: c.bag };
    const items: Item[] = [{ waiting: r.unanswered ?? "—", firstAnswerMin: r.firstResponseMin ?? "—" }];
    return { ok: true, note: `قدرة الرد: ${r.unanswered ?? "—"} منتظر، أول رد ${r.firstResponseMin === null ? "—" : `${nf.format(r.firstResponseMin)} دقيقة`}`, bag: { ...c.bag, lists: { ...(c.bag.lists ?? {}), [what]: items } } };
  },
};

/** `read` is carried out by the system the piece is for: a sheet, the orders system, a web address or the site's own numbers. */
const readAny: AdapterDef = {
  needs: (s) => readSheet.needs!(s) ?? readOrders.needs!(s) ?? readWeb.needs!(s),
  supports: (s) => readSheet.supports!(s) || readOrders.supports!(s) || readWeb.supports!(s) || readSite.supports!(s),
  run: (c) => (onOrders(c.node.slots ?? {}) ? readOrders.run(c) : onWeb(c.node.slots ?? {}) ? readWeb.run(c) : onSite(c.node.slots ?? {}) ? readSite.run(c) : readSheet.run(c)),
};

// ───────────────────────────── a web address and n8n (L23) ─────────────────────────────

const onWeb = (s: Slots) => s.sys === "web";
const onN8n = (s: Slots) => s.sys === "n8n";
const netOf = (c: AdapterCtx) => c.deps ?? { fetch, resolve: async () => [] as string[], cfg: siteConfigFrom(process.env) };
const retryable = (status: number) => status >= 500 || status === 429 || status === 408;

/**
 * «اقرا {عنوان} من الويب»: one GET to an address the owner listed himself (`STEP_HTTP_ALLOW`), https only, no redirect followed, and a name that points to a private address is refused. A JSON list of objects becomes the items, a JSON object one item,
 * plain text the text for the pieces that send words. Anything with a customer's data in it is not kept.
 */
const readWeb: AdapterDef = {
  needs: (s) => (onWeb(s) ? "web" : null),
  supports: (s) => onWeb(s) && !!s.what?.trim(),
  run: async (c) => {
    const net = netOf(c);
    if (!connectedFrom(process.env).web) return refuse(missingConnection("web"));
    const what = c.node.slots?.what ?? "";
    const row = await db.systemObject.findFirst({ where: { system: "web", capability: "read", label: what, active: true } });
    if (!row?.ref) return refuse(`«${what}» ما إله عنوان — ضيفه بأغراض النظام «الويب»`);
    const target = resolveTarget({ executor: "http", target: row.ref }, net.cfg);
    if (!target.ok) return refuse(target.why);
    const url = new URL(target.url!);
    let addrs: string[];
    try {
      addrs = await net.resolve(url.hostname);
    } catch {
      return { ok: false, error: "ما انحلّ اسم الموقع", retryable: true };
    }
    if (!addrs.length || addrs.some(isPrivateIp)) return refuse("الاسم بيدلّ على عنوان داخلي — ممنوع");
    try {
      const res = await net.fetch(url, { method: "GET", headers: { accept: "application/json, text/plain", "user-agent": "ZakiMediaBuyer/1" }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
      if (res.status >= 300 && res.status < 400) return refuse(`الرد تحويل (${res.status}) — ما بنتّبع التحويلات`);
      if (!res.ok) return { ok: false, error: `ردّ ${res.status}`, retryable: retryable(res.status) };
      const raw = (await res.text()).slice(0, 200_000);
      const priv = refuseIfPrivate(raw);
      if (priv) return refuse(`الرد فيه بيانات زبون أو مفاتيح — ما بنخزّنه`);
      let json: unknown = null;
      try {
        json = JSON.parse(raw);
      } catch {
        json = null;
      }
      const list = Array.isArray(json) ? json : json && typeof json === "object" ? [json] : null;
      if (list) {
        const items = cleanItems(list);
        return { ok: true, note: `قرينا ${items.length} عنصر من «${what}»`, bag: { ...c.bag, ...(c.bag.items?.length ? {} : { items }), lists: { ...(c.bag.lists ?? {}), [what]: items } } };
      }
      const text = raw.trim().slice(0, 1500);
      return { ok: true, note: `قرينا نص من «${what}»`, bag: { ...c.bag, text } };
    } catch {
      return { ok: false, error: "ما ردّ بوقته أو انقطع الاتصال", retryable: true };
    }
  },
};

/** «نفّذ {what} بـn8n»: a signed call to a webhook the owner listed (`N8N_ALLOWED_PATHS`), with the text and the first items of the run (short, no customer data); once per piece in a run. A yellow piece: after an approval. */
const actN8n: AdapterDef = {
  needs: (s) => (onN8n(s) ? "n8n" : null),
  supports: (s) => onN8n(s) && !!s.what?.trim(),
  run: async (c) => {
    const net = netOf(c);
    if (!connectedFrom(process.env).n8n) return refuse(missingConnection("n8n"));
    const what = c.node.slots?.what ?? "";
    const row = await db.systemObject.findFirst({ where: { system: "n8n", capability: "act", label: what, active: true } });
    if (!row?.ref) return refuse(`«${what}» ما إله webhook — ضيفه بأغراض النظام «n8n»`);
    const target = resolveTarget({ executor: "n8n", target: row.ref }, net.cfg);
    if (!target.ok) return refuse(target.why);
    if (c.bag.sent?.includes(c.node.id)) return { ok: true, note: "النداء انبعت قبل" };
    const body = JSON.stringify({ workflow: c.workflow, run_ref: c.runRef, node: { id: c.node.id, label: c.node.label }, text: c.bag.text ?? "", items: (c.bag.items ?? []).slice(0, 20), sent_at: c.now.toISOString() });
    const priv = refuseIfPrivate(body);
    if (priv) return refuse(priv);
    if (body.length > 4000) return refuse(`الحمولة ${body.length} حرف — الحد 4000`);
    const ts = String(Math.floor(c.now.getTime() / 1000));
    try {
      const res = await net.fetch(new URL(target.url!), { method: "POST", headers: { "content-type": "application/json", "user-agent": "ZakiMediaBuyer/1", "x-mb-run-ref": c.runRef, "x-mb-timestamp": ts, "x-mb-signature": signBody(net.cfg.n8nSecret!, ts, body) }, body, redirect: "manual", signal: AbortSignal.timeout(30_000) });
      const text = (await res.text().catch(() => "")).slice(0, 2000);
      if (res.status >= 200 && res.status < 300) return { ok: true, note: replyNote(res.status, text), bag: { ...c.bag, sent: [...(c.bag.sent ?? []), c.node.id] } };
      if (res.status >= 300 && res.status < 400) return refuse(`الرد تحويل (${res.status}) — ما بنتّبع التحويلات`);
      return { ok: false, error: `ردّ ${res.status}`, retryable: retryable(res.status) };
    } catch {
      return { ok: false, error: "ما ردّ بوقته أو انقطع الاتصال", retryable: true };
    }
  },
};

export const ADAPTERS: Readonly<Record<string, AdapterDef>> = { notify, calc, compare, dedupe, top, count, split, name, filter, match, read: readAny, rows: rowsToSheet, watch: watchDrive, save: saveToDrive, post: postAny, msg: msgTelegram, act: actN8n };

/** Why the site cannot run this piece yet because a connection is not made («ناقصها ربط: …»); null when nothing is missing. */
export const adapterMissing = (piece: string, slots?: Slots): string | null => {
  const k = ADAPTERS[piece]?.needs?.(slots ?? {});
  return k && !connectedFrom(process.env)[k] ? missingConnection(k) : null;
};
/** Can the site carry out this piece with these words? (An adapter exists and supports them.) */
export const adapterSupports = (piece: string, slots?: Slots): boolean => {
  const a = ADAPTERS[piece];
  return !!a && (a.supports ? a.supports(slots ?? {}) : true);
};
