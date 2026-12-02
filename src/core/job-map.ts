/**
 * ONE MAP OF JOBS — pure (docs/rebuild-v6/01-model.md §12, W-23 · U-03). The site owns the map and the numbers: the agent's list is a hint.
 * Here is what needs no database: when two names are the same name, the next free number, the pairs that look like one job written twice, and the
 * reference a run keeps when it moves into another job. A job's number is its own for good (T6 · D156): nothing here renumbers the map.
 */

export const MAX_JOB_NUMBER = 999;

/** A name as it is compared: no marks, one kind of alef / ya / ha, no punctuation, no spaces, lower case. «جولة  الليل!» = «جولة الليل». */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export interface MapJob {
  key: string;
  name: string;
  number: number | null;
  domain?: string;
  schedule?: string | null;
  assigneeKey?: string | null;
  enabled?: boolean;
  /** how many runs it has: the job with more history is the one to keep */
  runs?: number;
  /** the labels of its steps (switched-on ones, no trigger): a job whose steps are all inside another job's is the same work written twice (T4 · D138) */
  steps?: readonly string[];
  createdAt?: string | Date;
}

/** The job (other than `except`) that already has this name, if any. */
export function findNameClash(jobs: readonly Pick<MapJob, "key" | "name">[], name: string, except?: string): Pick<MapJob, "key" | "name"> | null {
  const want = normalizeName(name);
  if (!want) return null;
  return jobs.find((j) => j.key !== except && normalizeName(j.name) === want) ?? null;
}

/** The next free number: one more than the biggest ever given (1 when the map is empty) — a number of a job that was put away or merged counts as given, it is never handed again — never above 999, and then the first gap. */
export function nextNumber(used: readonly (number | null | undefined)[]): number {
  const set = new Set(used.filter((n): n is number => typeof n === "number" && n >= 1));
  const top = set.size ? Math.max(...set) : 0;
  if (top < MAX_JOB_NUMBER) return top + 1;
  for (let n = 1; n <= MAX_JOB_NUMBER; n++) if (!set.has(n)) return n;
  throw new Error("الخريطة مليانة (999 مهمة)");
}

/** Every step of `a` (at least one) is also a step of `b`, by its label as a name is compared. A job with the same steps inside another is that job, or a part of it, written twice. */
function stepsInside(a: MapJob, b: MapJob): boolean {
  const mine = [...new Set((a.steps ?? []).map(normalizeName).filter(Boolean))];
  if (!mine.length) return false;
  const theirs = new Set((b.steps ?? []).map(normalizeName));
  return mine.every((s) => theirs.has(s));
}

export type DuplicateReason = "name" | "schedule" | "steps" | "linked";
export interface DuplicatePair {
  /** the one to keep */
  keep: string;
  /** the one that would join it */
  drop: string;
  reasons: DuplicateReason[];
}

const time = (v: string | Date | undefined): number => (v === undefined ? Number.MAX_SAFE_INTEGER : new Date(v).getTime());

/**
 * The pairs that look like one job twice: the same name once normalized, or the same cron for the same carrier. The owner decides each one («هاي هي»);
 * nothing is merged here. A group of three becomes two pairs against the one to keep, which is the one with the most history, then the lower number,
 * then the older one.
 */
export function suggestDuplicates(jobs: readonly MapJob[]): DuplicatePair[] {
  const list = [...jobs];
  const parent = new Map(list.map((j) => [j.key, j.key]));
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const link = (a: string, b: string) => {
    const x = find(a);
    const y = find(b);
    if (x !== y) parent.set(y, x);
  };
  const same = (a: MapJob, b: MapJob): DuplicateReason[] => {
    const why: DuplicateReason[] = [];
    const na = normalizeName(a.name);
    if (na && na === normalizeName(b.name)) why.push("name");
    if (a.schedule && a.schedule.trim() === b.schedule?.trim() && (a.assigneeKey ?? null) === (b.assigneeKey ?? null)) why.push("schedule");
    if (stepsInside(a, b) || stepsInside(b, a)) why.push("steps");
    return why;
  };
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (same(list[i]!, list[j]!).length) link(list[i]!.key, list[j]!.key);

  const groups = new Map<string, MapJob[]>();
  for (const j of list) groups.set(find(j.key), [...(groups.get(find(j.key)) ?? []), j]);
  const out: DuplicatePair[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // the job that holds the others' steps is the one to keep (when steps are known), then the one with the most history
    const covers = (j: MapJob) => g.filter((o) => o.key !== j.key && stepsInside(o, j)).length;
    const ranked = [...g].sort((a, b) => covers(b) - covers(a) || (b.runs ?? 0) - (a.runs ?? 0) || (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER) || time(a.createdAt) - time(b.createdAt) || a.key.localeCompare(b.key));
    const keep = ranked[0]!;
    for (const drop of ranked.slice(1)) {
      const reasons = same(keep, drop);
      out.push({ keep: keep.key, drop: drop.key, reasons: reasons.length ? reasons : ["linked"] });
    }
  }
  return out.sort((a, b) => a.keep.localeCompare(b.keep) || a.drop.localeCompare(b.drop));
}

/**
 * The reference a run keeps when it moves into another job: its own, unless that job already has one like it — then it takes a suffix
 * («…-m7», «…-m7-2»). `taken` is the set of references the job already has.
 */
export function mergedRef(ref: string, from: { number: number | null; key: string }, taken: ReadonlySet<string>): string {
  if (!taken.has(ref)) return ref;
  const tag = `m${from.number ?? from.key}`.slice(0, 20);
  const base = `${ref.slice(0, 80 - tag.length - 5)}-${tag}`;
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  throw new Error("ما قدرنا نلاقي ref فاضي");
}

/** The key a pushed key leads to: follows «merged into» (a short chain, never a loop). */
export function followMerged(key: string, mergedInto: ReadonlyMap<string, string | null>, maxHops = 5): string {
  let cur = key;
  const seen = new Set<string>([cur]);
  for (let i = 0; i < maxHops; i++) {
    const next = mergedInto.get(cur);
    if (!next || seen.has(next)) break;
    seen.add(next);
    cur = next;
  }
  return cur;
}

/** A job that was merged into another, as the list shows it: its own number stays, and the line says where it went. */
export interface MergedLine {
  key: string;
  number: number | null;
  name: string;
  /** the job it finally leads to (a short chain, never a loop) */
  intoKey: string;
  intoNumber: number | null;
  intoName: string;
  /** «مدموجة بـ#7» — or «مدموجة بـ«الاسم»» when the job it joined has no number */
  word: string;
}

export const mergedWord = (into: { number: number | null; name: string }): string => (into.number !== null ? `مدموجة بـ#${into.number}` : `مدموجة بـ«${into.name}»`);

/** The merged jobs of a list of rows (every row of the map, put away or not), in the order of their own numbers. A row whose target is not there is left out. */
export function mergedLines(rows: readonly { key: string; number: number | null; name: string; mergedInto: string | null }[]): MergedLine[] {
  const by = new Map(rows.map((r) => [r.key, r]));
  const out: MergedLine[] = [];
  for (const r of rows) {
    if (!r.mergedInto) continue;
    const into = by.get(followMerged(r.key, new Map(rows.map((x) => [x.key, x.mergedInto]))));
    if (!into || into.key === r.key) continue;
    out.push({ key: r.key, number: r.number, name: r.name, intoKey: into.key, intoNumber: into.number, intoName: into.name, word: mergedWord(into) });
  }
  return out.sort((a, b) => (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, "ar") || a.key.localeCompare(b.key));
}
