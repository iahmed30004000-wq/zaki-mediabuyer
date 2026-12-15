/**
 * THE WORK LOG OF EACH EXECUTOR (owner request 13/12, item 14, D271) — pure. At the end of each doer's window (the clock time the owner typed for the video registration, three a day) the site writes ONE entry for that doer:
 * what its runs did that day (counts by status, the names of the workflows) and what the registration of finished videos found (every kind of piece with how many, and the final videos' numbers). It is built from rows the site
 * already keeps — nothing is asked of an agent and nothing is invented: a count the site could not read is null («—»). Display only. The final videos' numbers also go to the bank's two sheets (rows below).
 */
import { PIECE_KINDS, PULL_DOERS, type PieceKind, type PullDoer } from "./video-pull";
import { videoNumber, type BankColumns } from "./bank-table";

/** how many entries the site keeps (30 days × 3 doers) */
export const WORK_LOG_KEEP = 90;
export const MAX_NAMES = 8;

export interface RunTally {
  ok: number;
  failed: number;
  /** missed · lost (the schedule says it did not happen) */
  missed: number;
  skipped: number;
  /** queued · running · waiting */
  open: number;
}

export interface WorkLogEntry {
  /** the Amman day */
  day: string;
  doer: PullDoer;
  /** ISO of the moment the entry was written */
  at: string;
  /** null = the runs could not be read */
  runs: RunTally | null;
  /** the workflows the doer's runs belong to, by name (a site name, never free text from an agent) */
  workflows: string[];
  /** the registration's reading: pieces by kind; null = «المشهد»'s door did not answer (or has not been built) */
  pieces: Record<PieceKind, number> | null;
  /** final videos the registration put in the bank this time; null = no registration happened */
  registered: number | null;
  /** final videos appended to each country's sheet; null (or a null country) = nothing was written there (no sheet, no word, a sheet that was not touched) */
  appended: { SY: number | null; JO: number | null } | null;
  /** one sentence when something stopped the sheets part (never an address or a name) */
  note: string | null;
}

/** the workflow `executor` values that belong to a doer */
export const executorMatches = (doer: PullDoer, executor: string): boolean => (doer === "claude" ? executor.startsWith("claude") : executor === doer);

const STATUS_BUCKET: Record<string, keyof RunTally> = { ok: "ok", failed: "failed", missed: "missed", lost: "missed", skipped: "skipped", queued: "open", running: "open", waiting: "open" };

export function tallyRuns(statuses: readonly string[]): RunTally {
  const t: RunTally = { ok: 0, failed: 0, missed: 0, skipped: 0, open: 0 };
  for (const s of statuses) {
    const b = STATUS_BUCKET[s];
    if (b) t[b]++;
  }
  return t;
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** the stored list, cleaned: only entries of the shape above, newest last, at most WORK_LOG_KEEP */
export function workLogOf(raw: unknown): WorkLogEntry[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { entries?: unknown }).entries) ? ((raw as { entries: unknown[] }).entries) : [];
  const out: WorkLogEntry[] = [];
  for (const e of list) {
    const o = e && typeof e === "object" ? (e as Record<string, unknown>) : null;
    if (!o || typeof o.day !== "string" || !DAY.test(o.day) || !PULL_DOERS.includes(o.doer as PullDoer) || typeof o.at !== "string" || Number.isNaN(Date.parse(o.at))) continue;
    const r = o.runs && typeof o.runs === "object" ? (o.runs as Record<string, unknown>) : null;
    const p = o.pieces && typeof o.pieces === "object" ? (o.pieces as Record<string, unknown>) : null;
    const a = o.appended && typeof o.appended === "object" ? (o.appended as Record<string, unknown>) : null;
    out.push({
      day: o.day,
      doer: o.doer as PullDoer,
      at: o.at,
      runs: r ? { ok: n(r.ok), failed: n(r.failed), missed: n(r.missed), skipped: n(r.skipped), open: n(r.open) } : null,
      workflows: Array.isArray(o.workflows) ? o.workflows.filter((w): w is string => typeof w === "string").map((w) => w.slice(0, 60)).slice(0, MAX_NAMES) : [],
      pieces: p && PIECE_KINDS.every((k) => typeof p[k] === "number") ? (Object.fromEntries(PIECE_KINDS.map((k) => [k, n(p[k])])) as Record<PieceKind, number>) : null,
      registered: typeof o.registered === "number" ? n(o.registered) : null,
      appended: a ? { SY: typeof a.SY === "number" ? n(a.SY) : null, JO: typeof a.JO === "number" ? n(a.JO) : null } : null,
      note: typeof o.note === "string" ? o.note.slice(0, 160) : null,
    });
  }
  return out.slice(-WORK_LOG_KEEP);
}

/** The list with this entry in: the same doer on the same day is written once more (a re-run replaces it), the oldest fall off. */
export function withEntry(list: readonly WorkLogEntry[], entry: WorkLogEntry): WorkLogEntry[] {
  return [...list.filter((e) => !(e.day === entry.day && e.doer === entry.doer)), entry].sort((a, b) => a.at.localeCompare(b.at)).slice(-WORK_LOG_KEEP);
}

/** One sentence for the owner: what the doer did. «—» for what could not be read. */
export function entryText(e: WorkLogEntry, doerAr: string): string {
  const runs = e.runs ? `${e.runs.ok} تشغيلة خلصت${e.runs.failed ? ` · ${e.runs.failed} فشلت` : ""}${e.runs.missed ? ` · ${e.runs.missed} فاتت` : ""}${e.runs.open ? ` · ${e.runs.open} لسا شغّالة` : ""}` : "التشغيلات —";
  const pieces = e.pieces ? `قطع: ${e.pieces.clip} مقطع · ${e.pieces.hook} هوك · ${e.pieces.voice} صوت · ${e.pieces.scenario} سيناريو · ${e.pieces.video} فيديو نهائي` : "قطع —";
  return `${doerAr} ${e.day}: ${runs}. ${pieces}.${e.appended ? ` انكتبوا بالشيت: سوريا ${e.appended.SY ?? "—"} · الأردن ${e.appended.JO ?? "—"}.` : ""}${e.note ? ` ${e.note}` : ""}`;
}

/** a header cell is the column the owner named (same comparison the bank table uses: letters and digits only, no case) */
const key = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface SheetPiece {
  number: string;
  productCode: string;
}

/**
 * The rows to add to ONE country's sheet: a final video whose number the sheet does not carry yet, in the sheet's own columns (number · product · status = the owner's «new» word); every other column stays empty.
 * Returns null when the sheet lacks one of the three columns (nothing is guessed into a column that is not there). `have` = the numbers the sheet already carries (any shape the sheet writes them).
 */
export function rowsForSheet(headers: readonly string[], cols: BankColumns, freshWord: string, pieces: readonly SheetPiece[], have: ReadonlySet<string>): string[][] | null {
  const at = (name: string) => headers.findIndex((h) => key(h) === key(name));
  const iNum = at(cols.number);
  const iProd = at(cols.product);
  // the status column may hold several names («الحالة، الحالة بالأردن»): the first one this sheet has
  const iStat = cols.status.split(/[،,]/).reduce((found, n) => (found >= 0 || !n.trim() ? found : at(n.trim())), -1);
  if (iNum < 0 || iProd < 0 || iStat < 0 || !freshWord.trim()) return null;
  const rows: string[][] = [];
  const seen = new Set<string>();
  for (const p of pieces) {
    const num = videoNumber(p.number);
    // only what the bank table can read back (a product of letters and digits, a number it can parse, nothing that starts like a formula): otherwise the same row would be added at every registration
    if (num === null || !/^[A-Za-z0-9]{1,12}$/.test(p.productCode) || !/^[A-Za-z0-9]/.test(p.number)) continue;
    const id = `${p.productCode.toUpperCase()}|${num ?? p.number}`;
    if (have.has(id) || seen.has(id)) continue;
    seen.add(id);
    const row = headers.map(() => "");
    row[iNum] = p.number;
    row[iProd] = p.productCode;
    row[iStat] = freshWord.trim();
    rows.push(row);
  }
  return rows;
}
