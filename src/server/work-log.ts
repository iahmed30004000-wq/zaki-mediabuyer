/**
 * THE WORK LOG AND THE SHEETS PART OF THE REGISTRATION (owner request 13/12, item 14, D271).
 *  · `appendFinalsToSheets`: the final videos a registration read go to the bank's two sheets (Syria and Jordan, the links the owner typed in «جدول البنك») when the sheet does not carry their number yet, in the sheet's own
 *    columns, with the owner's «new» word. Append only — nothing is edited or deleted, and a sheet that carries customer data is not touched. Nothing is written without a typed link, a typed word and the three columns.
 *  · `writeWorkLog`: one entry per doer at the end of its window, from rows the site keeps (workflow runs of that day, the registration's own run). Display only.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { driveFromEnv } from "@/adapters/drive";
import { SheetsError, appendRows, parseRef, readRowsPaged } from "@/adapters/sheets";
import { BANK_COUNTRIES, MAX_ROWS_PER_SHEET, bankOf, sheetVideos } from "@/core/bank-table";
import { refuseIfPrivate } from "@/core/refuse-private";
import { ammanKey } from "@/core/dates";
import { PULL_DOER_AR, type PieceKind, type PullDoer } from "@/core/video-pull";
import { executorMatches, rowsForSheet, tallyRuns, withEntry, workLogOf, MAX_NAMES, type SheetPiece, type WorkLogEntry } from "@/core/work-log";

/** at most this many rows one registration adds to one sheet (a technical bound) */
const MAX_APPEND = 300;

export type SheetsPart = { appended: { SY: number; JO: number } | null; note: string | null };

/** `id!tab name` → the same with the tab in quotes (a tab name with a space needs them in A1 notation) */
function quoted(ref: string): string | null {
  const p = parseRef(ref);
  return p && p.range && !p.range.includes(":") ? `${p.id}!'${p.range.replace(/'/g, "''")}'` : null;
}

export async function appendFinalsToSheets(finals: readonly SheetPiece[]): Promise<SheetsPart> {
  if (!finals.length) return { appended: null, note: null };
  const s = bankOf(await getSetting("bank.table"));
  const typed = BANK_COUNTRIES.filter((c) => s.sheets[c]);
  if (!typed.length) return { appended: null, note: "رابط شيت البنك مش مكتوب: ما انكتب شي بالشيت." };
  const fresh = s.words.fresh[0] ?? "";
  if (!fresh) return { appended: null, note: "كلمة «جديد» مش مكتوبة بإعدادات جدول البنك: ما انكتب شي بالشيت." };
  const o = driveFromEnv();
  if (!o) return { appended: null, note: "جوجل مش مربوط: ما انكتب شي بالشيت." };
  const out = { SY: 0, JO: 0 };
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
      const have = new Set(sheetVideos(c, rows, s.columns).videos.map((v) => `${v.product}|${v.number}`));
      const add = rowsForSheet(headers, s.columns, fresh, finals, have);
      if (add === null) {
        notes.push(`شيت ${c === "SY" ? "سوريا" : "الأردن"} ما فيه أعمدة الرقم والمنتج والحالة.`);
        continue;
      }
      if (add.length) out[c] = await appendRows(o, q, add.slice(0, MAX_APPEND));
    } catch (e) {
      notes.push(e instanceof SheetsError ? e.message : "ما قدرنا نكتب بالشيت.");
    }
  }
  return { appended: out, note: notes.length ? notes.join(" ").slice(0, 160) : null };
}

/** What the doer's registration of this day said, from its own run row (the pieces by kind and how many final videos it put in the bank). null = it did not run (the door is not there). */
async function pullOf(doer: PullDoer, day: string): Promise<{ pieces: Record<PieceKind, number> | null; registered: number | null; appended: { SY: number; JO: number } | null; note: string | null }> {
  const run = await db.jobRun.findUnique({ where: { job_slot: { job: "video.pull", slot: `${day}:${doer}` } }, select: { status: true, stats: true } });
  const st = run?.status === "ok" && run.stats && typeof run.stats === "object" ? (run.stats as Record<string, unknown>) : null;
  if (!st || typeof st.registered !== "number") return { pieces: null, registered: null, appended: null, note: null };
  const p = st.pieces && typeof st.pieces === "object" ? (st.pieces as Record<string, unknown>) : null;
  const a = st.sheets && typeof st.sheets === "object" ? (st.sheets as Record<string, unknown>) : null;
  const k = (x: unknown) => (typeof x === "number" ? x : 0);
  return {
    pieces: p ? { clip: k(p.clip), hook: k(p.hook), voice: k(p.voice), scenario: k(p.scenario), video: k(p.video) } : null,
    registered: st.registered,
    appended: a && a.appended && typeof a.appended === "object" ? { SY: k((a.appended as Record<string, unknown>).SY), JO: k((a.appended as Record<string, unknown>).JO) } : null,
    note: typeof a?.note === "string" ? a.note : null,
  };
}

/** One entry for one doer at the end of its window: its workflow runs of the Amman day (by the workflow's executor) and its registration's result. Stored in the setting `work.log` (a direct write: no version history per entry). */
export async function writeWorkLog(doer: PullDoer, now: Date): Promise<{ saved: true; day: string; runs: number }> {
  const day = ammanKey(now);
  const dayStart = new Date(`${day}T00:00:00Z`);
  dayStart.setUTCHours(dayStart.getUTCHours() - 3); // Amman is UTC+3 (no daylight saving since 2022)
  const workflows = (await db.workflow.findMany({ where: { archivedAt: null }, select: { id: true, name: true, executor: true } })).filter((w) => executorMatches(doer, w.executor));
  const runs = workflows.length ? await db.workflowRun.findMany({ where: { workflowId: { in: workflows.map((w) => w.id) }, startedAt: { gte: dayStart, lte: now } }, select: { workflowId: true, status: true }, take: 2000 }) : [];
  const names = [...new Set(runs.map((r) => workflows.find((w) => w.id === r.workflowId)?.name).filter((n): n is string => !!n))].slice(0, MAX_NAMES);
  const pull = await pullOf(doer, day);
  const entry: WorkLogEntry = { day, doer, at: now.toISOString(), runs: tallyRuns(runs.map((r) => r.status)), workflows: names, ...pull };
  const next = withEntry(workLogOf(await getSetting("work.log")), entry);
  await db.setting.upsert({ where: { key: "work.log" }, create: { key: "work.log", value: { entries: next } as never, version: 1, updatedBy: null }, update: { value: { entries: next } as never } });
  return { saved: true, day, runs: runs.length };
}

export const readWorkLog = async (): Promise<WorkLogEntry[]> => workLogOf(await getSetting("work.log"));
export { PULL_DOER_AR };
