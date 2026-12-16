/**
 * THE WORK LOG AND THE SHEETS PART OF THE REGISTRATION (owner request 13/12, item 14, D271).
 *  · `appendFinalsToSheets`: the final videos a registration read go to the bank's two sheets (Syria and Jordan, the links the owner typed in «جدول البنك») when the sheet does not carry their number yet, in the sheet's own
 *    columns, with the owner's «new» word. Append only — nothing is edited or deleted, and a sheet that carries customer data is not touched. Nothing is written without a typed link, a typed word and the three columns.
 *  · `writeWorkLog`: one entry per doer at the end of its window, from rows the site keeps (workflow runs of that day, the registration's own run). Display only.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { driveFromEnv } from "@/adapters/drive";
import { MAX_ROWS, SheetsError, appendRows, parseRef, readRowsPaged } from "@/adapters/sheets";
import { SHEETS_OFF_WORDS, sheetsOff } from "./sheets-switch";
import { BANK_COUNTRIES, MAX_ROWS_PER_SHEET, bankOf, sheetVideos } from "@/core/bank-table";
import { isDemo } from "@/core/readiness";
import { refuseIfPrivate } from "@/core/refuse-private";
import { ammanKey } from "@/core/dates";
import type { PieceKind, PullDoer } from "@/core/video-pull";
import { executorMatches, rowsForSheet, tallyRuns, withEntry, workLogOf, MAX_NAMES, type SheetPiece, type WorkLogEntry } from "@/core/work-log";


export type SheetsPart = { appended: { SY: number | null; JO: number | null } | null; note: string | null };

/** `id!tab name` → the same with the tab in quotes (a tab name with a space needs them in A1 notation) */
function quoted(ref: string): string | null {
  const p = parseRef(ref);
  return p && p.range && !p.range.includes(":") ? `${p.id}!'${p.range.replace(/'/g, "''")}'` : null;
}

export async function appendFinalsToSheets(finals: readonly SheetPiece[]): Promise<SheetsPart> {
  if (!finals.length) return { appended: null, note: null };
  if (isDemo(process.env)) return { appended: null, note: "الوضع التجريبي: ما انكتب شي بالشيت." };
  if (await sheetsOff()) return { appended: null, note: `${SHEETS_OFF_WORDS}.` };
  const s = bankOf(await getSetting("bank.table"));
  const typed = BANK_COUNTRIES.filter((c) => s.sheets[c]);
  if (!typed.length) return { appended: null, note: "رابط شيت البنك مش مكتوب: ما انكتب شي بالشيت." };
  const fresh = s.words.fresh[0] ?? "";
  if (!fresh) return { appended: null, note: "كلمة «جديد» مش مكتوبة بإعدادات جدول البنك: ما انكتب شي بالشيت." };
  const o = driveFromEnv();
  if (!o) return { appended: null, note: "جوجل مش مربوط: ما انكتب شي بالشيت." };
  const out: { SY: number | null; JO: number | null } = { SY: null, JO: null };
  const notes: string[] = [];
  for (const c of typed) {
    try {
      const ref = s.sheets[c]!;
      const q = quoted(ref);
      if (!q) {
        notes.push(`رابط شيت ${c === "SY" ? "سوريا" : "الأردن"} مش بالشكل «المعرّف!اسم التبويب».`);
        continue;
      }
      const { headers, rows, truncated } = await readRowsPaged(o, ref, MAX_ROWS_PER_SHEET);
      if (truncated || refuseIfPrivate(JSON.stringify(rows))) {
        notes.push(`شيت ${c === "SY" ? "سوريا" : "الأردن"} ما انلمس (كبير أو فيه بيانات زبون).`);
        continue;
      }
      const have = new Set(sheetVideos(c, rows, s.columns, { columnFirst: true }).videos.map((v) => `${v.product}|${v.number}`));
      const add = rowsForSheet(headers, s.columns, fresh, finals, have);
      if (add === null) {
        notes.push(`شيت ${c === "SY" ? "سوريا" : "الأردن"} ما فيه أعمدة الرقم والمنتج والحالة.`);
        continue;
      }
      out[c] = add.length ? await appendRows(o, q, add.slice(0, MAX_ROWS)) : 0;
    } catch (e) {
      notes.push(e instanceof SheetsError ? e.message : "ما قدرنا نكتب بالشيت.");
    }
  }
  return { appended: out, note: notes.length ? notes.join(" ").slice(0, 160) : null };
}

/** What the doer's registration of this day said, from its own run row (the pieces by kind and how many final videos it put in the bank). null = it did not run (the door is not there). */
async function pullOf(doer: PullDoer, day: string): Promise<{ pieces: Record<PieceKind, number> | null; registered: number | null; appended: { SY: number | null; JO: number | null } | null; note: string | null }> {
  const run = await db.jobRun.findUnique({ where: { job_slot: { job: "video.pull", slot: `${day}:${doer}` } }, select: { status: true, stats: true } });
  const st = run?.status === "ok" && run.stats && typeof run.stats === "object" ? (run.stats as Record<string, unknown>) : null;
  if (!st || typeof st.registered !== "number") return { pieces: null, registered: null, appended: null, note: null };
  const p = st.pieces && typeof st.pieces === "object" ? (st.pieces as Record<string, unknown>) : null;
  const a = st.sheets && typeof st.sheets === "object" ? (st.sheets as Record<string, unknown>) : null;
  const k = (x: unknown) => (typeof x === "number" ? x : null);
  const ap = a && a.appended && typeof a.appended === "object" ? (a.appended as Record<string, unknown>) : null;
  const kinds = p ? [k(p.clip), k(p.hook), k(p.voice), k(p.scenario), k(p.video)] : null;
  return {
    // a count the run did not carry is «—» (null for the whole set), never 0
    pieces: kinds && kinds.every((x) => x !== null) ? { clip: kinds[0]!, hook: kinds[1]!, voice: kinds[2]!, scenario: kinds[3]!, video: kinds[4]! } : null,
    registered: st.registered,
    appended: ap ? { SY: k(ap.SY), JO: k(ap.JO) } : null,
    note: typeof a?.note === "string" ? a.note : null,
  };
}

/** One entry for one doer at the end of its window: its workflow runs of the Amman day (by the workflow's executor) and its registration's result. Stored in the setting `work.log` (a direct write: no version history per entry). */
export async function writeWorkLog(doer: PullDoer, now: Date): Promise<{ saved: true; day: string; runs: number }> {
  const day = ammanKey(now);
  const dayStart = new Date(`${day}T00:00:00Z`);
  dayStart.setUTCHours(dayStart.getUTCHours() - 3); // Amman is UTC+3 (no daylight saving since 2022)
  const workflows = (await db.workflow.findMany({ where: { archivedAt: null }, select: { id: true, name: true, executor: true } })).filter((w) => executorMatches(doer, w.executor));
  // counts by (workflow, status) — one grouped query, so a busy day is counted whole (never a cut-off list); the names come from the same rows
  const groups = workflows.length ? await db.workflowRun.groupBy({ by: ["workflowId", "status"], where: { workflowId: { in: workflows.map((w) => w.id) }, startedAt: { gte: dayStart, lte: now } }, _count: { _all: true } }) : [];
  const nameOf = new Map(workflows.map((w) => [w.id, w.name]));
  const names = [...new Set(groups.map((g) => nameOf.get(g.workflowId)).filter((n): n is string => !!n))].slice(0, MAX_NAMES);
  const runs = groups.flatMap((g) => Array.from({ length: g._count._all }, () => g.status));
  const pull = await pullOf(doer, day);
  const entry: WorkLogEntry = { day, doer, at: now.toISOString(), runs: tallyRuns(runs), workflows: names, ...pull };
  const next = withEntry(workLogOf(await getSetting("work.log")), entry);
  await db.setting.upsert({ where: { key: "work.log" }, create: { key: "work.log", value: { entries: next } as never, version: 1, updatedBy: null }, update: { value: { entries: next } as never } });
  return { saved: true, day, runs: runs.length };
}

export const readWorkLog = async (): Promise<WorkLogEntry[]> => workLogOf(await getSetting("work.log"));

/** Is this doer's registration of the day settled — so its log entry can be written once and carry its result? Door closed: nothing ran, settled. Door open: the run is ok, or failed after its last try (a failed one is tried again first). */
export async function pullSettled(doer: PullDoer, day: string, doorOpen: boolean, retries: number): Promise<boolean> {
  if (!doorOpen) return true;
  const run = await db.jobRun.findUnique({ where: { job_slot: { job: "video.pull", slot: `${day}:${doer}` } }, select: { status: true, attempt: true } });
  return !!run && (run.status === "ok" || (run.status === "failed" && run.attempt > retries));
}
