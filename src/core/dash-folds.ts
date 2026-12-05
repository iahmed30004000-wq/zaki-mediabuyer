/**
 * THE FOLDS OF «لوحة التحكم» (D199) — pure. The first screen is short: a status line, what waits, four numbers and the next three moments. Everything else is a folded section that is NOT read until it is opened
 * (an opened one is `?open=numbers,goals`, so the page works with no script, the back button and a shared link keep what was open). The old addresses still open what they always opened:
 * `?tab=ads` opens the ads, `?tab=numbers` or a period (`p` · `from` · `to`) opens the numbers, and a chip of the tasks' table (`t…`) opens the table.
 */

export const FOLDS = ["goals", "results", "runs", "numbers", "ads"] as const;
export type FoldId = (typeof FOLDS)[number];

export type DashSearch = Record<string, string | string[] | undefined>;

const str = (v: string | string[] | undefined): string | null => (typeof v === "string" && v !== "" ? v : null);
const isFold = (s: string): s is FoldId => (FOLDS as readonly string[]).includes(s);

/** the folds named in `?open=` */
function named(search: DashSearch): FoldId[] {
  return (str(search.open) ?? "").split(",").map((s) => s.trim()).filter(isFold);
}

/** the chips of the tasks' table (src/lib/run-table.ts `RunTableQuery`). Not «anything that starts with t»: `to` (the numbers' period) and `tab` start with it too. */
export const TABLE_CHIPS = ["tr", "tfrom", "tto", "tj", "tw", "ts"] as const;
export const isChip = (k: string) => (TABLE_CHIPS as readonly string[]).includes(k);

/** What an older address already says is open (the keys that say it are listed so closing can clear them). */
function implied(search: DashSearch): { id: FoldId; keys: string[] }[] {
  const out: { id: FoldId; keys: string[] }[] = [];
  const tab = str(search.tab);
  if (tab === "ads") out.push({ id: "ads", keys: ["tab"] });
  const period = ["p", "from", "to"].filter((k) => str(search[k]) !== null);
  if (tab === "numbers" || period.length) out.push({ id: "numbers", keys: [...(tab === "numbers" ? ["tab"] : []), ...period] });
  const chips = Object.keys(search).filter((k) => isChip(k) && str(search[k]) !== null);
  if (chips.length) out.push({ id: "runs", keys: chips });
  return out;
}

/** Which folds are open, among the ones this role is given. */
export function openFolds(search: DashSearch, allowed: readonly FoldId[] = FOLDS): Set<FoldId> {
  const open = new Set<FoldId>([...named(search), ...implied(search).map((i) => i.id)]);
  for (const id of [...open]) if (!allowed.includes(id)) open.delete(id);
  return open;
}

/** The address that opens or closes one fold and keeps everything else (the market, the period, the chips…). */
export function foldHref(search: DashSearch, id: FoldId, path = "/dashboard"): string {
  const now = openFolds(search);
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) if (typeof v === "string" && k !== "open") q.set(k, v);
  const names = new Set(named(search));
  if (now.has(id)) {
    // closing: the name goes, and so does whatever older key had it open
    names.delete(id);
    for (const i of implied(search)) if (i.id === id) for (const k of i.keys) q.delete(k);
  } else {
    names.add(id);
  }
  // an older key that keeps another fold open stays open when this one is toggled: it is written down by name first
  for (const i of implied(search)) if (i.id !== id && now.has(i.id)) names.add(i.id);
  if (names.size) q.set("open", [...names].join(","));
  const s = q.toString();
  return s ? `${path}?${s}#${id}` : `${path}#${id}`;
}

/** The folds in their order on the page, each with the word on its bar. */
export const FOLD_TITLE: Record<FoldId, string> = {
  goals: "الأهداف",
  results: "آخر النتائج",
  runs: "جدول المهام",
  numbers: "الأرقام بالتفصيل والمنتجات",
  ads: "الإعلانات والحملات",
};
