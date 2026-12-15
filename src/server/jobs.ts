/**
 * THE MAP FROM CLAUDE (`push_jobs`) and THE OWNER'S DECISIONS ON IT (the decision sheet) — docs/rebuild/04-work.md §4 and §8.
 *
 * Claude knows its own schedule; the site shows it with numbers. `upsertJobs` creates or updates a job by its key. The owner's word wins:
 * a job or a branch he switched off is never switched back on by a push, and his decision on a job is never erased. Nothing is deleted:
 * `replace` marks the jobs Claude made that are not in its list as «خلصت». Every text passes the customer-data filter.
 */
import { startingColumns } from "./task-window";
import { loadSheetFiles } from "./sheet-files";
import { z } from "zod";
import { JOB_ADVICE, JOB_DOMAINS, JOB_KINDS, JOB_DECISIONS, stepNumberOf } from "@/core/jobs";
import { refuseIfPrivate } from "@/core/push-rows";
import { isValidCron } from "@/core/cron";
import { findNameClash } from "@/core/job-map";
import { HandoffToSchema, MAX_JOB_RULES, MAX_STEP_RULES, ResultToSchema, StartedBySchema, StepMinSchema, sheetGaps, sheetMarkedSteps, sheetRefusal } from "@/core/job-sheet";
import { missingTopicSentence, nameKey, topicRows } from "@/core/telegram-topics";
import { mergeBranches, stepNode, withoutOwnerEdited, type BranchIn, type SheetIn } from "@/core/push-jobs";
import { executorOfAssignee } from "@/core/job-draft";
import { gapCtxOf, gapSteps, taskGaps } from "@/core/task-gaps";
import { SheetTargetsSchema, normalizeTargets, sheetTargetsOf, sheetTargetsRefusal } from "@/core/sheet-target";
import { isActiveJob, missingWords, sheetGuardOn, sheetVerdict, type SheetFacts } from "@/core/sheet-guard";
import { cutLabel, isPieceKey, pieceContext, renderSentence, validatePiece, type PieceContext } from "@/core/pieces";
import { GraphSchema, type WfGraph, type WfNode } from "@/core/workflow";
import { ensureLayout } from "@/core/workflow-edit";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { createHandoff } from "./handoffs";
import { loadJob, nextJobNumber, numberTaken, withNumberLock } from "./job-map";
import { loadPieceCatalog, type PieceCatalog } from "./lego";
import { loadBook } from "./topics";
import { loadPlaces } from "./places";
import { MAX_PLACES_PER_TASK, checkPlaces, refusedField, type PlaceField } from "@/core/places";
import { LINES_PER_TASK, LINE_GENERAL, LINE_GENERAL_WORDS, checkTaskLines } from "@/core/business-lines";
import { normalizeName } from "@/core/result-types";
import { loadLines } from "./business-lines";
import { RunRefused, updateWorkflow } from "./workflows";
import type { Prisma } from "@prisma/client";

const json = (v: unknown) => v as Prisma.InputJsonValue;
const iso = z.string().datetime({ offset: true });
const text = (n: number) => z.string().trim().min(1).max(n);

const Branch = z
  .object({
    id: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/, "معرّف الفرع حروف إنجليزية وأرقام وشرطات"),
    label: text(120),
    desc: text(300).optional(),
    enabled: z.boolean().optional(),
    /** LEGO · L4: a piece of the catalog instead of free words — `label` is then only a fallback, the site writes the sentence */
    piece: z.string().trim().regex(/^[a-z][a-z0-9_]{0,23}$/).optional().describe("قطعة من الكتالوج (read · dedupe · post …) بدل نص حر"),
    slots: z.record(z.string().regex(/^[a-z][A-Za-z0-9_]{0,23}$/), z.string().max(300)).refine((r) => Object.keys(r).length <= 12).optional().describe("كلمات القطعة (خانة ← قيمة)"),
    otherwise: z.string().trim().max(120).optional().describe("«وإذا…» للقطعة"),
    doer: z.string().trim().regex(/^[a-z][a-z0-9_-]{1,31}$/).optional().describe("مفتاح مين بينفّذ هالقطعة من الدليل (وكيل نشط، أو شخص، أو site)"),
    /** T10 · D169 — the sheet of the step. Left out: not touched. `null`: takes the field off */
    started_by: StartedBySchema.nullable().optional().describe("مين بيبلّش الخطوة: claude · muse · site · person:<مفتاح الموظف>"),
    handoff_to: HandoffToSchema.nullable().optional().describe("لمين بتسلّم بعدها: مفتاح من الفريق أو site أو owner"),
    result_to: ResultToSchema.nullable().optional().describe("وين بتكتب نتيجتها: {kind: telegram_topic|ws_card|sheet|site, name, ref?}؛ التوبيك باسمه من إعدادات تيليجرام"),
    expected_min: StepMinSchema.nullable().optional().describe("المدة المتوقعة للخطوة بالدقايق (1–10080)"),
    rules: z.string().trim().min(1).max(MAX_STEP_RULES).nullable().optional().describe("قواعد وشروط الخطوة بنصها الكامل (≤4000)"),
  })
  .strict();

/** The sheet fields a branch carries, as the core wants them (a key that was not sent stays out). */
const sheetOf = (b: z.infer<typeof Branch>): SheetIn | undefined => {
  const out: SheetIn = {
    ...(b.started_by !== undefined ? { startedBy: b.started_by } : {}),
    ...(b.handoff_to !== undefined ? { handoffTo: b.handoff_to } : {}),
    ...(b.result_to !== undefined ? { resultTo: b.result_to } : {}),
    ...(b.expected_min !== undefined ? { expectedMin: b.expected_min } : {}),
    ...(b.rules !== undefined ? { rules: b.rules } : {}),
  };
  return Object.keys(out).length ? out : undefined;
};

const JobIn = z
  .object({
    key: z.string().regex(/^[a-z0-9-]{2,60}$/, "key: حروف صغيرة وأرقام وشرطات (2–60)").describe("نفس مفتاح log_run"),
    number: z.number().int().min(1).max(999).optional().describe("رقمها عالخريطة"),
    name: text(120),
    domain: z.enum(JOB_DOMAINS).describe("ads · ops"),
    kind: z.enum(JOB_KINDS).describe("recurring متكررة · once مرة وحدة · window لفترة · manual عند الطلب"),
    schedule: z.string().trim().max(60).optional().describe("cron بخمس خانات بتوقيت عمّان"),
    schedule_text: text(80).optional().describe("الموعد بالكلام لما ما في cron"),
    runs_at: iso.optional(),
    ends_at: iso.optional(),
    runs_from: text(60).optional(),
    origin: text(200).optional(),
    touches: z.array(text(60)).max(8).optional(),
    talks_to: z.array(text(60)).max(8).optional(),
    description: text(500).optional(),
    note: text(300).optional(),
    advice: z.enum(JOB_ADVICE).optional(),
    advice_text: text(300).optional(),
    branches: z.array(Branch).max(20).optional(),
    finished: z.boolean().optional(),
    /** T10 · D169 — the sheet of the task: its rules in full, its minutes, and the Telegram topic its results go to. `null` takes it off */
    rules: z.string().trim().min(1).max(MAX_JOB_RULES).nullable().optional().describe("قواعد المهمة وشروطها بنصها الكامل (≤8000)"),
    expected_min: StepMinSchema.nullable().optional().describe("المدة المتوقعة للمهمة كلها بالدقايق"),
    countries: z.array(z.string().trim().min(2).max(8)).max(MAX_PLACES_PER_TASK).optional().describe("بلد المهمة: بلد (رمز مثل SY من إعدادات البلدان والمتاجر) أو بلدين [\"SY\",\"JO\"] للمهمة اللي بتشتغل مرة وحدة للبلدين أو [\"all\"] لـ«عام»؛ «عام» مع بلد بينرفض؛ [] بتشيله وبترجع المهمة لـ«بدها تحديد بلد»"),
    store: z.string().trim().min(1).max(40).nullable().optional().describe("مفتاح المتجر (من إعدادات البلدان والمتاجر)؛ null بيشيله"),
    pages: z.array(z.string().trim().min(1).max(60)).max(MAX_PLACES_PER_TASK * 3).optional().describe("رقم الصفحات من ميتا اللي المهمة بتستعملها (لازم تكون موجودة)؛ [] بتشيلها"),
    sheet_targets: SheetTargetsSchema.optional().describe("ملف ونتيجة الشيت (D222): وين المهمة بتكتب نتيجتها بالشيتات — لكل بلد من بلدان المهمة مدخل {country: SY|JO|all, file: مفتاح ملف من قايمة المالك (SY · JO · general أو مفتاح ملف أضافو؛ الرفض بيذكر المتاح), tab: اسم التاب}؛ المهمة اللي خطوة منها نتيجتها «شيت» لازم تكمّله؛ [] بيشيله. الموقع ما بيكتب على الشيتات (ميوز بتكتب)"),
    lines: z.array(z.string().trim().min(1).max(40)).max(LINES_PER_TASK).optional().describe("خط/خطوط العمل اللي المهمة بتشتغل إلها (D281): مفتاح خط أو اسمه من خطوط المالك (إعدادات ← متقدّم ← خطوط العمل)، أو [\"all\"] لـ«عام». بتنكتب لما الـpush بينشئ المهمة بس؛ على مهمة موجودة ما بتتغيّر أبداً (المالك بيحدّدها) والجواب بيقول kept_yours؛ خط مش موجود بينرفض هو بس"),
    result_topic: z.string().trim().min(1).max(60).nullable().optional().describe("اسم التوبيك (من سجل إعدادات تيليجرام) اللي نتيجة المهمة بتروح له؛ اسم مش بالسجل بينرفض هو بس"),
  })
  .strict();

export const PushJobsInput = z
  .object({
    jobs: z.array(JobIn).min(1).max(40).describe("خريطة مهامك: من 1 لـ 40"),
    replace: z.boolean().optional().describe("true: المهام اللي مصدرها mcp وغايبة عن القائمة بتتعلّم «خلصت» (ولا شي بينحذف)"),
    dry_run: z.boolean().optional().describe("true: بيقلك لكل مهمة شو رح يتكتب وشو رح ينرفض وليش، وما بيكتب ولا شي"),
  })
  .strict();
export type PushJobsInputT = z.infer<typeof PushJobsInput>;
type JobInT = z.infer<typeof JobIn>;

export interface PushJobResult {
  key: string;
  ok: boolean;
  created?: boolean;
  /** the owner's switch: false = he switched it off, do not run it */
  enabled?: boolean;
  /** the job is closed («خلصت»): `finished: true` of the push, or a `replace` that left it out */
  finished?: boolean;
  number?: number | null;
  /** the owner's decision on it (keep / cancel / merge), if he made one */
  decision?: string | null;
  branches?: { id: string; enabled: boolean }[];
  /** the key asked for was merged into another job: this is the one it landed on */
  redirected_to?: string;
  /** steps the agent's list no longer has: switched off and marked */
  gone_steps?: string[];
  /** fields the owner edited by hand: kept as he left them, the push did not write them */
  kept_yours?: string[];
  error?: string;
  /** T10: `dry_run` — nothing was written; this is what would be */
  dry_run?: true;
  /** the fields of the job that were written (or, in a dry run, would be): only the ones whose value really changes */
  wrote?: string[];
  /** a field of the job that was refused, and why (the rest of the job still landed) */
  rejected?: { field: string; error: string }[];
  /** what the sheet cannot say yet («ناقص: توبيك …») and (D209) what a step lacks — an empty word, nobody to carry it out, a doer cut off from its system («الخطوة 2: ناقص: الصفحة») — the push wrote it all the same */
  gaps?: string[];
  /** D221: a NEW task whose sheet is incomplete is not written (`ok: false`, `gaps` say what is missing) */
  not_written?: true;
  /** D209: how many steps have a gap — the task is not ready until this is 0 (absent: none) */
  not_ready?: number;
  /** the steps: new ones, back ones, and the sheet fields written per step; `sheet_kept_yours` are steps whose sheet the owner edited by hand (not written) */
  steps?: { added: string[]; revived: string[]; gone: string[]; sheet: { id: string; wrote: string[] }[]; sheet_kept_yours: string[] };
}
export interface PushJobsResult {
  jobs: PushJobResult[];
  /** keys marked finished because `replace` was set and they were not in the list */
  finished: string[];
}

/** The sheet fields of a step node (for the report). */
const SHEET_KEYS = ["startedBy", "handoffTo", "resultTo", "expectedMin", "rules"] as const;

const texts = (j: JobInT) => [j.name, j.schedule_text, j.runs_from, j.origin, j.description, j.note, j.advice_text, ...(j.touches ?? []), ...(j.talks_to ?? []), ...(j.branches ?? []).flatMap((b) => [b.label, b.desc, b.otherwise, ...Object.values(b.slots ?? {}), b.rules, b.result_to?.name, b.result_to?.ref]), j.rules, ...(j.countries ?? []), j.store, ...(j.pages ?? []), ...(j.lines ?? [])];

/** A new job's drawing: the trigger, then its branches in a straight line. */
function drawing(j: { schedule_text?: string; branches?: BranchIn[] }, executor?: WfNode["executor"]): WfGraph {
  const trigger: WfNode = { id: "start", type: "trigger", label: j.schedule_text ?? "بداية", executor: "system", permission: "green" };
  const steps: WfNode[] = (j.branches ?? []).map((b) => stepNode(b, executor));
  const nodes = [trigger, ...steps];
  return ensureLayout({ nodes, edges: nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id })) });
}

/**
 * The branches of a job as the drawing wants them. A branch that names a PIECE is checked against the owner's own systems and team (what is wrong is said, with what to use instead), its sentence is the site's
 * (`label` is written from the words, with the names the owner knows), and its doer is looked up in the directory (an unknown one is refused). A branch without a piece is what it always was.
 */
async function resolveBranches(raw: readonly z.infer<typeof Branch>[], load: () => Promise<PieceCatalog>): Promise<BranchIn[]> {
  if (!raw.some((b) => b.piece)) return raw.map((b) => ({ id: b.id, label: b.label, ...(b.desc ? { desc: b.desc } : {}), ...(b.enabled !== undefined ? { enabled: b.enabled } : {}), ...(sheetOf(b) ? { sheet: sheetOf(b) } : {}) }));
  const catalog = await load();
  const ctx: PieceContext = pieceContext(catalog);
  return raw.map((b) => {
    const base: BranchIn = { id: b.id, label: b.label, ...(b.desc ? { desc: b.desc } : {}), ...(b.enabled !== undefined ? { enabled: b.enabled } : {}), ...(sheetOf(b) ? { sheet: sheetOf(b) } : {}) };
    if (!b.piece) return base;
    if (!isPieceKey(b.piece)) throw new RunRefused(`الفرع «${b.id}»: القطعة «${b.piece}» مش بالكتالوج`);
    const check = validatePiece({ key: b.piece, slots: b.slots, otherwise: b.otherwise }, ctx);
    if (!check.ok) throw new RunRefused(`الفرع «${b.id}»: ${check.errors[0] ?? "ناقصه كلمة"}`);
    let doer: BranchIn["doer"];
    if (b.doer) {
      if (b.doer === "site") doer = { key: "site", kind: "site" };
      else {
        const who = catalog.actors.find((a) => a.key === b.doer);
        if (!who) throw new RunRefused(`الفرع «${b.id}»: «${b.doer}» مش بدليل الفريق`);
        doer = { key: who.key, kind: who.kind === "agent" ? "agent" : "person" };
      }
    }
    return { ...base, label: cutLabel(renderSentence({ key: b.piece, slots: b.slots, otherwise: b.otherwise }, ctx)), piece: b.piece, ...(b.slots ? { slots: b.slots } : {}), ...(b.otherwise ? { otherwise: b.otherwise } : {}), ...(doer ? { doer } : {}) };
  });
}

/**
 * Creates or updates every job of the list, one by one: a job that fails (a phone number in a note, a bad cron, a name that is another job's) says so
 * and the others still land. The site owns the map (docs/rebuild-v6/01-model.md §11 · §12):
 *   · the number is the site's — the one asked for is used only when it is free, else the next free one; an existing job keeps its own;
 *   · a name that is another job's is refused, with that job's key;
 *   · a key that was merged into another job lands on that one;
 *   · what the owner edited by hand is never written over; `finished: false` opens a job again;
 *   · steps the list no longer has are switched off and marked, never left as if nothing happened.
 */
export async function upsertJobs(input: PushJobsInputT, actor: Actor, now = new Date(), opts: { actorKey?: string | null } = {}): Promise<PushJobsResult> {
  // a job the agent makes is carried out by that agent (an old token tied to nobody is Claude, as the queue always took it)
  const carrier = opts.actorKey ?? "claude";
  const executor = carrier === "hermes" || carrier === "muse" ? carrier : "claude_mcp";
  const results: PushJobResult[] = [];
  let catalogOnce: Promise<PieceCatalog> | null = null;
  let knownActors: Set<string> | null = null;
  const loadCatalog = () => (catalogOnce ??= loadPieceCatalog());
  const names = await db.workflow.findMany({ where: { archivedAt: null }, select: { key: true, name: true } });
  // v7 · 9-C (D281): the owner's lines are read ONCE before the loop, and only when a pushed task that does not exist yet names a line (never per task)
  const lineRows = input.jobs.some((j) => j.lines?.length && !names.some((n) => n.key === j.key)) ? await loadLines().catch(() => null) : undefined;
  // every key the agent listed is «still there» — also one that is refused below, and the job a merged key lands on: `replace` finishes only what the list does not mention
  const landed = new Set<string>(input.jobs.map((j) => j.key));
  if (input.replace) {
    for (const j of input.jobs) {
      const there = await loadJob(j.key);
      if (there) landed.add(there.key);
    }
  }
  // the owner's list of sheet files: read once, and only when a job carries `sheet_targets`
  let sheetFilesRead: Awaited<ReturnType<typeof loadSheetFiles>> | undefined;
  for (const j of input.jobs) {
    try {
      const refusal = refuseIfPrivate(...texts(j));
      if (refusal) throw new RunRefused(refusal);
      if (j.schedule && !isValidCron(j.schedule)) throw new RunRefused("schedule: لازم cron من 5 خانات");
      if (j.branches?.some((b) => b.id === "start")) throw new RunRefused("معرّف الفرع «start» محجوز للبداية");
      if (new Set((j.branches ?? []).map((b) => b.id)).size !== (j.branches ?? []).length) throw new RunRefused("معرّف فرع مكرر");
      const branches = await resolveBranches(j.branches ?? [], loadCatalog);
      const existing = await loadJob(j.key);
      const key = existing?.key ?? j.key;
      landed.add(key);
      const redirected = existing && existing.key !== j.key ? { redirected_to: existing.key } : {};
      const mine = existing?.ownerEdited ?? [];
      // a name is one job: another job already has it
      if (!existing || (j.name !== existing.name && !mine.includes("name"))) {
        const clash = findNameClash(names, j.name, existing?.key);
        if (clash) throw new RunRefused(`في مهمة بنفس الاسم «${clash.name}» — مفتاحها ${clash.key}. استعمل نفس المفتاح بدل ما تعمل مهمة جديدة`);
      }
      // T10: the Telegram topic of the job's results — by its name in the register; a name nobody wrote is refused (this field only) with the sentence that says where to add it
      const rejected: { field: string; error: string }[] = [];
      let resultTopic: string | null | undefined;
      if (j.result_topic === null) resultTopic = null;
      else if (j.result_topic !== undefined) {
        const row = topicRows(await loadBook()).find((t) => t.key === j.result_topic || nameKey(t.name) === nameKey(j.result_topic!));
        if (row) resultTopic = row.key;
        else rejected.push({ field: "result_topic", error: missingTopicSentence(j.result_topic.slice(0, 60)) });
      }
      // T10 · D174: the countries, the store and the pages the task works with — each is one of the owner's (settings ← البلدان والمتاجر); a wrong one refuses THAT field only, with the sentence that says where to add it
      let countries: string[] | undefined;
      let storeKey: string | null | undefined;
      let pageKeys: string[] | undefined;
      if (j.countries !== undefined || j.store !== undefined || j.pages !== undefined) {
        const checked = checkPlaces({ countries: j.countries ?? existing?.countries ?? [], storeKey: j.store === undefined ? (existing?.storeKey ?? null) : j.store, pageKeys: j.pages ?? existing?.pageKeys ?? [] }, await loadPlaces());
        const sent = { countries: j.countries !== undefined, store: j.store !== undefined, pages: j.pages !== undefined };
        const refused = new Map<PlaceField, string[]>();
        for (const i of checked.issues) {
          const f = refusedField(i, sent);
          if (f) refused.set(f, [...(refused.get(f) ?? []), i.text]);
        }
        const say = (field: string, f: PlaceField) => rejected.push({ field, error: refused.get(f)!.join(" · ") });
        if (j.countries !== undefined) refused.has("countries") ? say("countries", "countries") : (countries = checked.countries ?? []);
        if (j.store !== undefined) refused.has("store") ? say("store", "store") : (storeKey = checked.storeKey ?? null);
        if (j.pages !== undefined) refused.has("pages") ? say("pages", "pages") : (pageKeys = checked.pageKeys ?? []);
      }
      // v7 · 9-C (D281): a line is named only when this push CREATES the task (one of the owner's lines, by key or by name, or «عام»); on a task that exists it is never set, changed or cleared (kept_yours says so); a wrong one refuses this field only
      let lines: string[] | undefined;
      if (j.lines !== undefined && !existing) {
        if (lineRows === null) rejected.push({ field: "lines", error: "ما قدرت أقرا خطوط العمل هلق، ابعتها كمان مرة" });
        else {
          const asKeys = j.lines.map((x) => {
            const n = normalizeName(x);
            if (x === LINE_GENERAL || n === normalizeName(LINE_GENERAL_WORDS)) return LINE_GENERAL;
            return (lineRows ?? []).find((r) => r.key === x || r.nameNorm === n)?.key ?? x;
          });
          const checked = checkTaskLines(asKeys, lineRows ?? []);
          if (checked.ok) lines = checked.lines;
          else rejected.push({ field: "lines", error: checked.sentence });
        }
      }
      // D222: the file + tab of the sheet — the entries fit the countries the task ends with (this field only is refused when they do not)
      let sheetTargets: ReturnType<typeof normalizeTargets> | undefined;
      if (j.sheet_targets !== undefined) {
        if (j.sheet_targets.length && !sheetFilesRead) sheetFilesRead = await loadSheetFiles();
        const bad = j.sheet_targets.length ? sheetTargetsRefusal(countries ?? existing?.countries ?? [], j.sheet_targets, sheetFilesRead, sheetTargetsOf(existing?.sheetTargets)) : null;
        if (bad) rejected.push({ field: "sheet_targets", error: bad });
        else sheetTargets = normalizeTargets(j.sheet_targets);
      }
      const wanted = {
        name: j.name,
        domain: j.domain,
        kind: j.kind,
        ...(j.schedule !== undefined ? { schedule: j.schedule } : {}),
        ...(j.schedule_text !== undefined ? { scheduleText: j.schedule_text } : {}),
        ...(j.runs_at ? { runsAt: new Date(j.runs_at) } : {}),
        ...(j.ends_at ? { endsAt: new Date(j.ends_at) } : {}),
        ...(j.runs_from !== undefined ? { runsFrom: j.runs_from } : {}),
        ...(j.origin !== undefined ? { origin: j.origin } : {}),
        ...(j.touches ? { touches: j.touches } : {}),
        ...(j.talks_to ? { talksTo: j.talks_to } : {}),
        ...(j.description !== undefined ? { description: j.description } : {}),
        ...(j.note !== undefined ? { note: j.note } : {}),
        ...(j.advice ? { advice: j.advice } : {}),
        ...(j.advice_text !== undefined ? { adviceText: j.advice_text } : {}),
        ...(j.rules !== undefined ? { rules: j.rules } : {}),
        ...(j.expected_min !== undefined ? { expectedMin: j.expected_min } : {}),
        ...(resultTopic !== undefined ? { resultTopic } : {}),
        ...(countries !== undefined ? { countries } : {}),
        ...(storeKey !== undefined ? { storeKey } : {}),
        ...(pageKeys !== undefined ? { pageKeys } : {}),
        ...(sheetTargets !== undefined ? { sheetTargets: json(sheetTargets) } : {}),
      };
      const { data: fields, kept } = withoutOwnerEdited(wanted, mine);
      // D281: the line of a task that exists is the owner's: a push that names one is told it was kept
      if (existing && j.lines !== undefined) kept.push("lines");
      // finished: true closes it (once); finished: false opens it again; saying nothing leaves it as it is
      const finishing = j.finished === true ? { finishedAt: existing?.finishedAt ?? now } : j.finished === false ? { finishedAt: null } : {};
      // the fields whose value really changes (a created job writes them all)
      const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      const wrote = Object.entries(fields).filter(([k, v]) => !existing || !same(v, (existing as unknown as Record<string, unknown>)[k])).map(([k]) => k);
      if (lines !== undefined) wrote.push("lines");
      // D194: closing or reopening a job is a write too — it shows in `wrote` (as «finished») and the answer says where the job stands, so «finished: true» is never silent
      if (j.finished !== undefined && (j.finished ? !existing?.finishedAt : !!existing?.finishedAt)) wrote.push("finished");

      // the drawing the job ends with, worked out BEFORE any write: the sheet's people are checked against the team (a refusal leaves the job as it was)
      const keepSheet = sheetMarkedSteps(mine);
      const baseParsed = existing ? GraphSchema.safeParse(existing.graph) : null;
      const baseGraph = baseParsed?.success ? (baseParsed.data as WfGraph) : null;
      // D209 · ب: a step the agent lists without saying who carries it out is carried out by whoever the TASK is for (it was always «Claude» here)
      const stepExecutor = executorOfAssignee(existing?.assigneeKey ?? carrier, "agent");
      const merged = existing && baseGraph && branches.length ? mergeBranches(baseGraph, branches, { keepSheet, executor: stepExecutor }) : null;
      const newGraph = existing ? null : drawing({ schedule_text: j.schedule_text, branches }, stepExecutor);
      const finalGraph = existing ? (merged?.graph ?? baseGraph) : newGraph;
      const touched = new Set(branches.map((b) => b.id));
      if (finalGraph && branches.some((b) => b.sheet)) {
        knownActors ??= new Set((await db.actor.findMany({ select: { key: true } })).map((a) => a.key));
        const bad = sheetRefusal({ nodes: finalGraph.nodes.filter((n) => touched.has(n.id)), edges: [] }, knownActors);
        if (bad) throw new RunRefused(bad);
      }
      const sheetGapTexts = finalGraph && (finalGraph.nodes.some((n) => n.resultTo?.kind === "telegram_topic")) ? sheetGaps(finalGraph, await loadBook()).map((g) => g.text) : [];
      // D209 · أ/د: the guard of what is missing — the same function the task page uses. The push still lands (the agent keeps writing); the answer says what is not ready, step by step
      const stepGaps = finalGraph && branches.length ? taskGaps(finalGraph, gapCtxOf(finalGraph.nodes.some((n) => n.piece) ? await loadCatalog() : { systems: [], actors: [], reach: [] }, existing?.assigneeKey ?? carrier)) : [];
      // D221: the guard of the SHEET — description, rules (with «المتصفح:»), result topic, minutes, a step. A NEW task that lacks any is not written (the answer says what); an old one is written all the same and says what it still lacks
      const factOf = (k: "description" | "rules" | "resultTopic" | "expectedMin" | "countries" | "sheetTargets") => ((k in fields ? (fields as Record<string, unknown>)[k] : (existing as unknown as Record<string, unknown> | null)?.[k]) ?? null) as never;
      const afterFacts: SheetFacts = { description: factOf("description"), rules: factOf("rules"), resultTopic: factOf("resultTopic"), expectedMin: factOf("expectedMin"), countries: factOf("countries"), sheetTargets: factOf("sheetTargets"), graph: finalGraph };
      const closing = j.finished === true || (j.finished === undefined && !!existing?.finishedAt);
      const willBeActive = !closing && (existing ? isActiveJob({ enabled: existing.enabled, recipe: existing.recipe }) : true);
      const verdict = sheetVerdict(null, false, afterFacts, willBeActive && sheetGuardOn());
      const sheetWords = missingWords(verdict.missing);
      const gaps = [...sheetGapTexts, ...(sheetWords ? [`ورقة المهمة — ${sheetWords}`] : []), ...stepGaps.map((g) => `الخطوة ${g.n}: ${g.text}`)];
      if (!existing && !verdict.ok) {
        results.push({ key, ok: false, error: `المهمة الجديدة ما انكتبت — ${sheetWords}. كمّل الورقة وابعتها كمان مرة`, gaps, not_written: true, ...(input.dry_run ? { dry_run: true as const } : {}) });
        continue;
      }
      const stepsReport = {
        added: merged?.added ?? (newGraph ? branches.map((b) => b.id) : []),
        revived: merged?.revived ?? [],
        gone: merged?.gone ?? [],
        sheet: merged?.sheet ?? (newGraph ? newGraph.nodes.filter((n) => touched.has(n.id)).map((n) => ({ id: n.id, wrote: SHEET_KEYS.filter((k) => n[k] !== undefined) as string[] })).filter((x) => x.wrote.length) : []),
        sheet_kept_yours: merged?.sheetKept ?? [],
      };
      const sheetReport = { ...(rejected.length ? { rejected } : {}), ...(gaps.length ? { gaps } : {}), ...(stepGaps.length ? { not_ready: gapSteps(stepGaps) } : {}), ...(branches.length ? { steps: stepsReport } : {}) };

      if (input.dry_run) {
        results.push({ key, ok: true, dry_run: true, created: !existing, enabled: existing?.enabled ?? true, wrote, ...redirected, ...(kept.length ? { kept_yours: kept } : {}), ...sheetReport });
        continue;
      }

      if (!existing) {
        const graph = newGraph!;
        // v7 · step 2: it starts with the window of its kind of doer (the settings)
        const startWindow = await startingColumns({ assigneeKey: carrier });
        const row = await withNumberLock(async (tx) => {
          const number = j.number !== undefined && !(await numberTaken(j.number, null, tx)) ? j.number : await nextJobNumber(tx);
          const made = await tx.workflow.create({ data: { ...startWindow, key: j.key, name: j.name, executor, dataSource: "mcp", permission: "green", enabled: true, source: "mcp", graph: json(graph), assigneeKey: carrier, ...(fields as object), ...(lines !== undefined ? { lines } : {}), ...finishing, number } });
          await tx.workflowVersion.create({ data: { workflowId: made.id, version: 1, graph: json(graph), note: "من خريطة Claude", createdBy: actor.id ?? actor.type } });
          return made;
        });
        names.push({ key: row.key, name: row.name });
        await audit(actor, "workflow.push_jobs", { type: "workflow", id: row.id }, { after: { key: row.key, created: true, number: row.number, ...(lines?.length ? { lines } : {}) } });
        results.push({ key: row.key, ok: true, created: true, enabled: row.enabled, finished: row.finishedAt !== null, number: row.number, decision: row.decision, branches: branches.map((b) => ({ id: b.id, enabled: b.enabled !== false })), wrote, ...sheetReport });
        continue;
      }

      // when the time of a job changes, what was expected of it before is not counted against it (the watchdog counts from this moment)
      const timeMoved = ("schedule" in fields && fields.schedule !== existing.schedule) || ("runsAt" in fields && (fields.runsAt as Date).getTime() !== existing.runsAt?.getTime()) || ("kind" in fields && fields.kind !== existing.kind);
      const row = await withNumberLock(async (tx) => {
        const number = existing.number !== null ? existing.number : j.number !== undefined && !(await numberTaken(j.number, existing.key, tx)) ? j.number : await nextJobNumber(tx);
        return tx.workflow.update({ where: { key: existing.key }, data: { ...(fields as object), ...finishing, number, ...(timeMoved ? { scheduleChangedAt: now } : {}) } });
      });
      let graph = baseGraph;
      const gone: string[] = merged?.gone ?? [];
      if (graph && merged?.graph) {
        const laid = ensureLayout(merged.graph);
        await updateWorkflow(existing.key, { graph: laid, note: gone.length ? `من خريطة Claude — غابت: ${gone.join("، ")}` : "من خريطة Claude" }, actor);
        graph = laid;
      }
      await audit(actor, "workflow.push_jobs", { type: "workflow", id: row.id }, { after: { key: row.key, created: false, number: row.number, ...(kept.length ? { kept } : {}) } });
      const states = (graph?.nodes ?? []).filter((n) => n.type !== "trigger").map((n) => ({ id: n.id, enabled: !n.disabled }));
      results.push({
        key: row.key,
        ok: true,
        created: false,
        enabled: row.enabled,
        finished: row.finishedAt !== null,
        number: row.number,
        decision: row.decision,
        branches: j.branches ? states.filter((s) => branches.some((b) => b.id === s.id)) : states,
        ...redirected,
        ...(gone.length ? { gone_steps: gone } : {}),
        ...(kept.length ? { kept_yours: kept } : {}),
        wrote,
        ...sheetReport,
      });
    } catch (e) {
      if (e instanceof RunRefused) results.push({ key: j.key, ok: false, error: e.message });
      else throw e;
    }
  }
  const finished: string[] = [];
  if (input.replace) {
    const gone = await db.workflow.findMany({ where: { source: "mcp", archivedAt: null, finishedAt: null, mergedInto: null, key: { notIn: [...landed] } }, select: { id: true, key: true } });
    for (const g of gone) {
      if (!input.dry_run) await db.workflow.update({ where: { id: g.id }, data: { finishedAt: now } });
      finished.push(g.key);
    }
    if (finished.length && !input.dry_run) await audit(actor, "workflow.push_jobs", { type: "workflow", id: "map" }, { after: { replaced: finished } });
  }
  return { jobs: results, finished };
}

// ───────────────────────────── the decision sheet ─────────────────────────────

export const DecisionsInput = z
  .object({
    items: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(60),
            decision: z.enum(JOB_DECISIONS),
            /** branches by id: false switches that branch off, true leaves it on */
            branches: z.record(z.string(), z.boolean()).optional(),
            /** for «ادمجها»: the number of the job it joins */
            mergeInto: z.number().int().min(1).max(999).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(60),
  })
  .strict();
export type DecisionsInputT = z.infer<typeof DecisionsInput>;

export interface DecisionsResult {
  applied: number;
  cancelled: string[];
  merged: string[];
  kept: string[];
  branchesOff: { key: string; branch: string }[];
  handoffId: string | null;
}

/**
 * The owner's decision sheet, in ONE transaction: «ألغيها» switches the job off (a one-off is finished too), «خلّيها» records the decision
 * (the advice goes away), «ادمجها» switches it off with a note, and a branch marked false is switched off with a new drawing version.
 * Then ONE handoff to Claude, titled with the numbers («ألغي 7 · 8 · الفرع 11.3 — ادمج 2 · 3 بـ 1»), so it takes them off its own schedule.
 */
export async function applyDecisions(input: DecisionsInputT, actor: Actor, now = new Date()): Promise<DecisionsResult> {
  const keys = input.items.map((i) => i.key);
  const rows = await db.workflow.findMany({ where: { key: { in: keys }, archivedAt: null } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const unknown = keys.filter((k) => !byKey.has(k));
  if (unknown.length) throw new RunRefused(`مهمة مش موجودة: ${unknown.join("، ")}`);
  const res: DecisionsResult = { applied: 0, cancelled: [], merged: [], kept: [], branchesOff: [], handoffId: null };
  const graphUpdates: { key: string; graph: WfGraph }[] = [];

  await db.$transaction(async (tx) => {
    for (const it of input.items) {
      const row = byKey.get(it.key)!;
      const number = row.number;
      if (it.decision === "cancel") {
        await tx.workflow.update({ where: { id: row.id }, data: { enabled: false, decision: "cancel", decidedAt: now, ...(row.kind === "once" ? { finishedAt: row.finishedAt ?? now } : {}) } });
        res.cancelled.push(number ? String(number) : row.key);
      } else if (it.decision === "merge") {
        const into = it.mergeInto ? ` لـ ${it.mergeInto}` : "";
        await tx.workflow.update({ where: { id: row.id }, data: { enabled: false, decision: "merge", decidedAt: now, note: `انضمّت${into}` } });
        res.merged.push(`${number ?? row.key}${it.mergeInto ? `>${it.mergeInto}` : ""}`);
      } else {
        await tx.workflow.update({ where: { id: row.id }, data: { decision: "keep", decidedAt: now } });
        res.kept.push(number ? String(number) : row.key);
      }
      await tx.auditLog.create({ data: { actorType: actor.type, actorId: actor.id ?? null, action: "work.decision", targetType: "workflow", targetId: row.id, after: json({ key: row.key, number, decision: it.decision }) } });
      res.applied++;
      if (it.branches) {
        const g = GraphSchema.safeParse(row.graph);
        if (g.success) {
          const off = Object.entries(it.branches).filter(([, on]) => on === false).map(([id]) => id).filter((id) => g.data.nodes.some((n) => n.id === id && !n.disabled));
          if (off.length) {
            graphUpdates.push({ key: row.key, graph: { ...g.data, nodes: g.data.nodes.map((n) => (off.includes(n.id) ? { ...n, disabled: true } : n)) } });
            for (const id of off) res.branchesOff.push({ key: row.key, branch: id });
          }
        }
      }
    }
  });
  // a new drawing version per job (the same saving the drawing board uses)
  for (const u of graphUpdates) await updateWorkflow(u.key, { graph: u.graph, note: "من ورقة القرار" }, actor);

  // ONE handoff for Claude, in numbers
  // W-19: the step is named by the number the owner sees (the order the steps RUN in), not by its place in the drawing's list
  const branchNum = res.branchesOff.map((b) => {
    const row = byKey.get(b.key)!;
    const g = GraphSchema.safeParse(row.graph);
    return stepNumberOf({ key: row.key, number: row.number, graph: g.success ? g.data : { nodes: [], edges: [] } }, b.branch);
  });
  const parts = [res.cancelled.length ? `ألغي ${res.cancelled.join(" · ")}` : "", branchNum.length ? `الفرع ${branchNum.join(" · ")}` : "", res.merged.length ? `ادمج ${res.merged.join(" · ").replace(/>/g, " بـ ")}` : ""].filter(Boolean);
  if (parts.length) {
    const first = byKey.get(input.items.find((i) => i.decision !== "keep")?.key ?? input.items[0]!.key)!;
    const h = await createHandoff({ workflow: first.key, kind: "needs_input", title: `ورقة القرار: ${parts.join(" — ")}`.slice(0, 160), need: "شيلها من جدولتك قبل موعدها — الموقع طفّاها", assignee: "claude" }, actor);
    res.handoffId = h.handoff.id;
  }
  return res;
}

