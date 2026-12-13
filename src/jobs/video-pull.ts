/**
 * THE PULL OF READY VIDEOS, the job (v7 · step 6, D260) — one registration for one doer (src/core/video-pull.ts). It asks «المشهد»'s «ready» door (order 2-و) for what that doer finished; THAT DOOR DOES NOT EXIST YET, so the
 * reader answers null, nothing is registered and the run says why — today's intake (the Drive inbox, the studio's own tree) stays exactly as it is. When the door exists only `readReadyPieces` changes. Writes only the site's own
 * bank (`VideoBankItem`, status «ready»); no Meta, no Drive, no sheet, no model.
 */
import { MAX_PER_RUN, PULL_DOER_AR, planRegistration, type PullDoer } from "@/core/video-pull";
import { db } from "@/server/db";

/** What the door says one doer finished since the last registration; null = the door cannot answer (it does not exist yet). */
export type ReadyReader = (doer: PullDoer, now: Date) => Promise<unknown[] | null>;
export const readReadyPieces: ReadyReader = async () => null;

/** The bank job name of everything registered by a pull: one job, so a number is the same row whichever doer's run meets it again. */
export const PULL_JOB = "mashhad";

export type PullResult = { skipped: string } | { registered: number; known: number; waiting: number; dropped: number; pieces: Record<string, number> };

export async function registerReady(doer: PullDoer, now = new Date(), read: ReadyReader = readReadyPieces): Promise<PullResult> {
  const reading = await read(doer, now);
  if (!reading) return { skipped: `باب «المشهد» لسا مش موجود (تسجيل ${PULL_DOER_AR[doer]})` };
  const numbers = reading.flatMap((r) => (r && typeof r === "object" && typeof (r as { number?: unknown }).number === "string" ? [(r as { number: string }).number.trim()] : []));
  const known = new Set((await db.videoBankItem.findMany({ where: { job: PULL_JOB, vName: { in: numbers.slice(0, MAX_PER_RUN * 4) } }, select: { vName: true } })).map((r) => r.vName));
  const plan = planRegistration(reading, known);
  if (plan.register.length) {
    await db.videoBankItem.createMany({ data: plan.register.map((p) => ({ job: PULL_JOB, vName: p.number, productCode: p.productCode, status: "ready", source: "mashhad" })), skipDuplicates: true });
  }
  return { registered: plan.register.length, known: plan.known, waiting: plan.waiting, dropped: plan.dropped, pieces: plan.pieces };
}
