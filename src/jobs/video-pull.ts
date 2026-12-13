/**
 * THE PULL OF READY VIDEOS, the job (v7 · step 6, D260) — one registration for one doer (src/core/video-pull.ts). It asks «المشهد»'s «ready» door (order 2-و) for what that doer finished; THAT DOOR DOES NOT EXIST YET, so the
 * reader answers null, nothing is registered and the run says why — today's intake (the Drive inbox, the studio's own tree) stays exactly as it is. When the door exists only `readReadyPieces` changes. Writes only the site's own
 * bank (`VideoBankItem`, status «ready»); no Meta, no Drive, no sheet, no model.
 */
import { MAX_PER_RUN, PULL_DOER_AR, planRegistration, type PullDoer } from "@/core/video-pull";
import { db } from "@/server/db";
import { appendFinalsToSheets, type SheetsPart } from "@/server/work-log";

/** What the door says one doer finished since the last registration; null = the door cannot answer (it does not exist yet). */
export type ReadyReader = (doer: PullDoer, now: Date) => Promise<unknown[] | null>;
export const readReadyPieces: ReadyReader = async () => null;
/** Does «المشهد»'s «ready» door exist? The worker asks BEFORE taking the day's slot: while it does not, no slot is spent (a slot taken by a skip would stay spent until tomorrow) and no query is paid per minute. Flip with the door. */
export const READY_DOOR_OPEN = false;

/** The most pieces one reading may carry — a technical cap on what a door says, not a business number. */
const MAX_READING = 20000;

/** The bank job name of everything registered by a pull: one job, so a number is the same row whichever doer's run meets it again. */
export const PULL_JOB = "mashhad";

export type PullResult = { skipped: string } | { registered: number; known: number; waiting: number; dropped: number; pieces: Record<string, number>; sheets: SheetsPart };

export async function registerReady(doer: PullDoer, now = new Date(), read: ReadyReader = readReadyPieces): Promise<PullResult> {
  // what another system says is bounded before anything walks it (the real reader follows the BUILD-ORDER step 6 DoD «how this site reads a door»: own key, https, no redirect, caps, strict schema)
  const reading = (await read(doer, now))?.slice(0, MAX_READING) ?? null;
  if (!reading) return { skipped: `باب «المشهد» لسا مش موجود (تسجيل ${PULL_DOER_AR[doer]})` };
  // only final videos can enter the bank; the lookup covers ALL of them (in chunks) and ALL jobs: a number is unique per (job, number), so a final video that Drive or the push path already put in the bank counts as known, not as a second «ready» row
  const numbers = [...new Set(reading.flatMap((r) => (r && typeof r === "object" && (r as { kind?: unknown }).kind === "video" && typeof (r as { number?: unknown }).number === "string" ? [(r as { number: string }).number.trim()] : [])))];
  const known = new Set<string>();
  for (let i = 0; i < numbers.length; i += 500) {
    for (const r of await db.videoBankItem.findMany({ where: { vName: { in: numbers.slice(i, i + 500) } }, select: { vName: true } })) known.add(r.vName);
  }
  // a product code the site does not know is not a product: dropped and counted (the Drive intake resolves the product the same way, never from what another system says)
  const products = new Set((await db.productEconomics.findMany({ select: { productCode: true } })).map((p) => p.productCode));
  const plan = planRegistration(reading, known, MAX_PER_RUN, products);
  if (plan.register.length) {
    await db.videoBankItem.createMany({ data: plan.register.map((p) => ({ job: PULL_JOB, vName: p.number, productCode: p.productCode, status: "ready", source: "mashhad" })), skipDuplicates: true });
  }
  // the final videos this reading carries go to the bank's two sheets too (append only; a sheet that cannot be written leaves a sentence in the run, never undoes the registration)
  const sheets: SheetsPart = await appendFinalsToSheets(plan.finals.map((p) => ({ number: p.number, productCode: p.productCode }))).catch(() => ({ appended: null, note: "ما قدرنا نكتب بالشيت." }));
  return { registered: plan.register.length, known: plan.known, waiting: plan.waiting, dropped: plan.dropped, pieces: plan.pieces, sheets };
}
