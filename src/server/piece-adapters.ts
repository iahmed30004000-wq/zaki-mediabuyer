/**
 * WHAT THE SITE RUNS BY ITSELF (LEGO · L9/L10): a piece whose doer is the site and that has an adapter here is run in the worker; any other piece goes to its agent or person through the handoff queue. An adapter never
 * throws — a failure is a result — and what it leaves is one short line (`shortResult`) and, for the mechanical ones, the list of items the next piece works on (`Bag`). Never a customer's data.
 * L9 brought the engine and «نبّهني»; L10 brings the mechanical pieces that need no outside system: احسب · قارن · شيل المكرر · اختار أقوى · عدّ · وزّع · سمّي. Pieces that need a system (a sheet, a folder, a bank) wait for
 * their own adapter (docs/lego/GAPS.md) and are handed over meanwhile.
 */
import { addDays, ammanKey } from "@/core/dates";
import { SET_KEYS } from "@/core/numbers";
import { isMoneyKey } from "@/core/redact-money";
import { compareNumbers, countItems, countPerSupported, dedupeItems, nameItems, splitItems, topBySupported, topItems, type Bag } from "@/core/run-bag";
import { shortResult } from "@/core/piece-run";
import type { Slots } from "@/core/pieces";
import type { WfNode } from "@/core/workflow";
import { loadNumbers } from "@/lib/numbers-view";
import { metricLabel } from "@/lib/glossary";
import { db } from "./db";
import { createNotification } from "./notify";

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
}
export type AdapterResult = { ok: true; note: string; bag?: Bag } | { ok: false; error: string; retryable: boolean };
export type Adapter = (c: AdapterCtx) => Promise<AdapterResult>;
export interface AdapterDef {
  run: Adapter;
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
    const r = await createNotification({ urgency, title: c.workflowName.slice(0, 200), ...(body ? { body } : {}), href: `/tasks/${c.workflow}`, source: "workflow", key: `run:${c.runRef}:${c.node.id}` });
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

const COMPARE = ["مبارح", "آخر 7 أيام", "الأسبوع الماضي"];
/** «قارن مع …»: the number «احسب» just found against yesterday, the average of the last 7 days, or the same day last week. Needs that number. */
const compare: AdapterDef = {
  supports: (s) => COMPARE.includes(s.with ?? ""),
  run: async (c) => {
    const m = c.bag.metric;
    if (!m) return refuse("ما في رقم نقارنه — حط «احسب» قبلها");
    const today = ammanKey(c.now);
    const against = c.node.slots?.with ?? "";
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

const needItems = (c: AdapterCtx) => (c.bag.items?.length ? null : refuse("ما في قائمة من القطعة اللي قبل"));

const dedupe: AdapterDef = {
  supports: (s) => s.against === "السجل" || s.against === "آخر 30 يوم",
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const since = new Date(c.now.getTime() - (c.node.slots?.against === "آخر 30 يوم" ? 30 : 365) * 86_400_000);
    const past = await db.workflowRun.findMany({ where: { workflowId: c.workflowId, ref: { not: c.runRef }, startedAt: { gte: since } }, select: { bag: true }, take: 200 });
    const { itemKey } = await import("@/core/run-bag");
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

const split: AdapterDef = {
  supports: (s) => s.how === "بالتساوي" || s.how === "بالدور",
  run: async (c) => {
    const bad = needItems(c);
    if (bad) return bad;
    const r = splitItems(c.bag.items!, (c.node.slots?.actors ?? "").split(",").map((x) => x.trim()).filter(Boolean), c.node.slots?.how ?? "");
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

export const ADAPTERS: Readonly<Record<string, AdapterDef>> = { notify, calc, compare, dedupe, top, count, split, name };
/** Can the site carry out this piece with these words? (An adapter exists and supports them.) */
export const adapterSupports = (piece: string, slots?: Slots): boolean => {
  const a = ADAPTERS[piece];
  return !!a && (a.supports ? a.supports(slots ?? {}) : true);
};
