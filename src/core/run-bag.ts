/**
 * LEGO · L10 — WHAT PASSES BETWEEN PIECES OF A RUN: a short list of items (each a handful of short fields: a name, a score, a day) and the one number the last «احسب» found. The mechanical pieces — remove repeats, keep only,
 * pick top, count, compare, split, name — work on this and nothing else. Pure: no database, no clock but the one given. Nothing here ever holds a customer's data (the push that fills it is refused for that).
 */
export type ItemValue = string | number | boolean;
export type Item = Record<string, ItemValue>;
export interface Bag {
  items?: Item[];
  /** the last number a «احسب» found: its key and value (null: not known) */
  metric?: { key: string; value: number | null; label?: string };
  /** LEGO · L22: the pieces that already sent their words in this run (so a retry never sends twice) */
  sent?: string[];
  /** LEGO · L21: the text a piece before left for the pieces that send words (a message, a post, a summary): short, never a customer's data */
  text?: string;
  /** LEGO · L17: other lists a reader left for the pieces that compare against them («الشيت» · «البنك» · the name of an object) */
  lists?: Record<string, Item[]>;
  /** LEGO · L15: the piece held back by a rule's time window — the site lets it go when the window opens */
  hold?: { node: string; rule?: string };
}

export const MAX_ITEMS = 200;
export const MAX_FIELDS = 12;
export const MAX_TEXT = 1500;

/** Items as they may be kept: at most 200, each with at most 12 short fields (strings ≤120). Anything else is dropped. */
export function cleanItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return [];
  const out: Item[] = [];
  for (const r of raw.slice(0, MAX_ITEMS)) {
    if (!r || typeof r !== "object" || Array.isArray(r)) continue;
    const item: Item = {};
    for (const [k, v] of Object.entries(r as Record<string, unknown>).slice(0, MAX_FIELDS)) {
      if (!/^[A-Za-z_؀-ۿ][\w؀-ۿ ]{0,23}$/.test(k)) continue;
      if (typeof v === "string") item[k] = v.slice(0, 120);
      else if (typeof v === "number" && Number.isFinite(v)) item[k] = v;
      else if (typeof v === "boolean") item[k] = v;
    }
    if (Object.keys(item).length) out.push(item);
  }
  return out;
}

export const cleanBag = (raw: unknown): Bag => {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const m = b.metric as { key?: unknown; value?: unknown; label?: unknown } | undefined;
  const lists = b.lists && typeof b.lists === "object" && !Array.isArray(b.lists) ? Object.fromEntries(Object.entries(b.lists as Record<string, unknown>).slice(0, 6).map(([k, v]) => [k.slice(0, 60), cleanItems(v)])) : null;
  const sent = Array.isArray(b.sent) ? (b.sent as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 60).map((x) => x.slice(0, 40)) : [];
  const text = typeof b.text === "string" && b.text.trim() ? b.text.trim().slice(0, MAX_TEXT) : null;
  const hold = b.hold as { node?: unknown; rule?: unknown } | undefined;
  return { ...(Array.isArray(b.items) ? { items: cleanItems(b.items) } : {}), ...(lists ? { lists } : {}), ...(text ? { text } : {}), ...(sent.length ? { sent } : {}), ...(hold && typeof hold.node === "string" ? { hold: { node: hold.node.slice(0, 40), ...(typeof hold.rule === "string" ? { rule: hold.rule.slice(0, 200) } : {}) } } : {}), ...(m && typeof m.key === "string" ? { metric: { key: m.key, value: typeof m.value === "number" && Number.isFinite(m.value) ? m.value : null, ...(typeof m.label === "string" ? { label: m.label } : {}) } } : {}) };
};

/** What identifies an item: its `id`, else `key`, else its name/title/text, else all its fields. */
export const itemKey = (i: Item): string => String(i.id ?? i.key ?? i["اسم"] ?? i.name ?? i.title ?? i.text ?? JSON.stringify(i)).trim().toLowerCase();

const num = (v: ItemValue | undefined): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export type Out = { ok: true; items?: Item[]; note: string } | { ok: false; error: string };

/** «شيل المكرر»: the repeats inside the list go, and so does what was done before (`seen`: the keys of earlier runs). */
export function dedupeItems(items: readonly Item[], seen: ReadonlySet<string> = new Set()): Out {
  const keep = new Set<string>();
  const out: Item[] = [];
  for (const i of items) {
    const k = itemKey(i);
    if (keep.has(k) || seen.has(k)) continue;
    keep.add(k);
    out.push(i);
  }
  return { ok: true, items: out, note: out.length === items.length ? `ما في مكرر — ${out.length} عنصر` : `بقي ${out.length} من ${items.length} (شلنا ${items.length - out.length} مكرر)` };
}

const BY: Record<string, { fields: string[]; desc: boolean }> = {
  "التقييم": { fields: ["score", "rating", "تقييم"], desc: true },
  "المبيعات": { fields: ["sales", "orders", "مبيعات"], desc: true },
  "الأحدث": { fields: ["at", "date", "day", "created"], desc: true },
  "الأرخص": { fields: ["price", "cost", "سعر"], desc: false },
};
/** Does the site know how to order by this word? */
export const topBySupported = (by: string | undefined): boolean => !!by && by in BY;

/** «اختار أقوى N حسب …»: ordered by the first field of that kind the items have; an item without it comes last (never guessed). */
export function topItems(items: readonly Item[], n: number, by: string): Out {
  const spec = BY[by];
  if (!spec) return { ok: false, error: `ما بعرف أرتّب حسب «${by}»` };
  const field = spec.fields.find((f) => items.some((i) => i[f] !== undefined));
  if (!field) return { ok: false, error: `ما في عنصر فيه ${spec.fields[0]} — ما بقدر أرتّب` };
  const sortable = (v: ItemValue | undefined) => num(v) ?? (typeof v === "string" ? Date.parse(v) : NaN);
  const ranked = [...items].sort((a, b) => {
    const x = sortable(a[field]);
    const y = sortable(b[field]);
    if (Number.isNaN(x) && Number.isNaN(y)) return 0;
    if (Number.isNaN(x)) return 1;
    if (Number.isNaN(y)) return -1;
    return spec.desc ? y - x : x - y;
  });
  const out = ranked.slice(0, Math.max(1, Math.min(n, MAX_ITEMS)));
  return { ok: true, items: out, note: `اخترنا ${out.length} من ${items.length} حسب ${by}` };
}

const PER_FIELD: Record<string, string[]> = { "شخص": ["person", "owner", "شخص"], "منتج": ["product", "منتج"], "صفحة": ["page", "صفحة"], "يوم": ["day", "date", "at"], "سبب": ["reason", "سبب"] };
export const countPerSupported = (per: string | undefined): boolean => !!per && per in PER_FIELD;

/** «عدّ لكل …»: a count per value of that field; the note says the top few. */
export function countItems(items: readonly Item[], per: string): Out {
  const fields = PER_FIELD[per];
  if (!fields) return { ok: false, error: `ما بعرف أعدّ لكل «${per}»` };
  const field = fields.find((f) => items.some((i) => i[f] !== undefined));
  if (!field) return { ok: false, error: `ما في عنصر فيه ${fields[0]}` };
  const by = new Map<string, number>();
  for (const i of items) {
    const v = i[field];
    if (v === undefined) continue;
    by.set(String(v), (by.get(String(v)) ?? 0) + 1);
  }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { ok: true, note: `${by.size} ${per}: ${top.map(([k, n]) => `${k} ${n}`).join("، ")}${by.size > top.length ? "…" : ""}`.slice(0, 200) };
}

/** «وزّع على … بالتساوي / بالدور»: each item gets an `owner`. «حسب الأداء» needs the doers' own numbers, which the site does not have: it is not supported here. */
export function splitItems(items: readonly Item[], actors: readonly string[], how: string): Out {
  if (how !== "بالتساوي" && how !== "بالدور") return { ok: false, error: "التوزيع حسب الأداء بدو حدا يقرّر" };
  if (!actors.length) return { ok: false, error: "ما في أسماء نوزّع عليها" };
  const out = items.map((i, n) => ({ ...i, owner: actors[n % actors.length]! }));
  const per = actors.map((a) => `${a} ${out.filter((i) => i.owner === a).length}`);
  return { ok: true, items: out, note: `وزّعنا ${out.length}: ${per.join("، ")}`.slice(0, 200) };
}

/** «سمّي ورقّم»: `<pattern> <n>` for each item, counting from `from` (the site's own naming pattern is the owner's: the number is the only thing the site adds). */
export function nameItems(items: readonly Item[], pattern: string, from = 1): Out {
  const out = items.map((i, n) => ({ ...i, name: `${pattern} ${from + n}` }));
  return { ok: true, items: out, note: `سمّينا ${out.length}: من ${pattern} ${from} لـ ${pattern} ${from + out.length - 1}`.slice(0, 200) };
}

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
/** «قارن مع …»: the number now against the number then — both known or nothing is said. */
export function compareNumbers(label: string, now: number | null, then: number | null, against: string): Out {
  if (now === null || then === null) return { ok: true, note: `${label}: ${now === null ? "—" : nf.format(now)} مقابل ${then === null ? "—" : nf.format(then)} ${against} (ناقص رقم، ما بنحسب فرق)` };
  const diff = then === 0 ? null : ((now - then) / Math.abs(then)) * 100;
  return { ok: true, note: `${label}: ${nf.format(now)} مقابل ${nf.format(then)} ${against}${diff === null ? "" : ` (${diff >= 0 ? "+" : "−"}${nf.format(Math.abs(Math.round(diff * 10) / 10))}٪)`}` };
}

// ───────────────────────────── LEGO · L17: keep only · match · split by performance ─────────────────────────────

export interface ItemCond {
  field: string;
  op: ">" | "<" | ">=" | "<=" | "=" | "has";
  value: string;
}

const WORD_OPS: Record<string, ItemCond["op"]> = { "أكتر من": ">", "أقل من": "<", "يساوي": "=", "فيه": "has", "بيحتوي": "has" };

/** «score > 7» · «السعر أقل من 5» · «البلد = الأردن» · «الاسم فيه كلمة»: a test on a field of each item. `null` when it is not one (a metric test «set:…» is about a number of the site, not a field). */
export function parseItemCond(raw: string | undefined): ItemCond | null {
  const s = (raw ?? "").trim();
  if (!s || /^(set|counter):/.test(s)) return null;
  const sym = /^(.+?)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(s);
  if (sym) return { field: sym[1]!.trim(), op: sym[2] as ItemCond["op"], value: sym[3]!.trim() };
  const word = /^(.+?)\s+(أكتر من|أقل من|يساوي|فيه|بيحتوي)\s+(.+)$/.exec(s);
  if (word) return { field: word[1]!.trim(), op: WORD_OPS[word[2]!]!, value: word[3]!.trim() };
  return null;
}

/** «خلّي بس اللي …»: the items that pass; an item without the field does not pass (it is never guessed). The note says how many had no field. */
export function filterItems(items: readonly Item[], cond: ItemCond): Out {
  const want = num(cond.value);
  let nofield = 0;
  const out = items.filter((i) => {
    const v = i[cond.field];
    if (v === undefined) {
      nofield++;
      return false;
    }
    if (cond.op === "has") return String(v).toLowerCase().includes(cond.value.toLowerCase());
    if (cond.op === "=") return want !== null && num(v) !== null ? num(v) === want : String(v).trim().toLowerCase() === cond.value.toLowerCase();
    const x = num(v);
    if (x === null || want === null) return false;
    return cond.op === ">" ? x > want : cond.op === "<" ? x < want : cond.op === ">=" ? x >= want : x <= want;
  });
  return { ok: true, items: out, note: `بقي ${out.length} من ${items.length}${nofield ? ` (${nofield} بلا «${cond.field}»)` : ""}` };
}

/** «طابق مع …»: each item is marked `matched` when the other list has the same key; the note says how many did not. */
export function matchItems(items: readonly Item[], other: readonly Item[]): Out {
  const keys = new Set(other.map(itemKey));
  const out = items.map((i) => ({ ...i, matched: keys.has(itemKey(i)) }));
  const yes = out.filter((i) => i.matched).length;
  return { ok: true, items: out, note: `طابق ${yes} من ${out.length}${out.length - yes ? `، وما طابق ${out.length - yes}` : ""}` };
}

/** Largest-remainder shares of `total` by weight: the shares add up to `total`, and nobody with a bigger weight gets less. */
export function shares(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const base = raw.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || weights[b.i]! - weights[a.i]!);
  for (const o of order) {
    if (left <= 0) break;
    base[o.i]! += 1;
    left--;
  }
  return base;
}

/**
 * «وزّع حسب الأداء»: more to who finished more (`weights`: what each one finished in the last thirty days, from the site's own records). With nothing known for anyone, or nothing finished by anyone, it is «بالتساوي» and
 * the note says so. A person with nothing finished still gets a share by the plain turn rule below the others (never none).
 */
export function splitByPerformance(items: readonly Item[], actors: readonly string[], weights: Readonly<Record<string, number | null>>): Out {
  if (!actors.length) return { ok: false, error: "ما في أسماء نوزّع عليها" };
  const known = actors.map((a) => weights[a] ?? null);
  if (known.every((w) => w === null || w === 0)) {
    const r = splitItems(items, actors, "بالتساوي");
    return r.ok ? { ...r, note: `ما في أداء مسجّل — وزّعنا بالتساوي. ${r.note}`.slice(0, 200) } : r;
  }
  const w = known.map((x) => (x ?? 0) + 1);
  const quota = shares(items.length, w);
  const out: Item[] = [];
  let at = 0;
  actors.forEach((a, k) => {
    for (let j = 0; j < quota[k]!; j++) out.push({ ...items[at++]!, owner: a });
  });
  return { ok: true, items: out, note: `وزّعنا حسب الأداء: ${actors.map((a, k) => `${a} ${quota[k]}`).join("، ")}`.slice(0, 200) };
}
