/**
 * THE ONE PLACE AN EVENT IS WRITTEN (docs/rebuild-v6/01-model.md §10). `emit` turns an event of the engine into a `Notification` row whose key makes it
 * unique — the same event twice is one row — and does nothing else: sending it is the dispatcher's (src/jobs/notify-dispatch.ts, v6 · P7), which picks the row up
 * within the minute. It never throws: failing to write a notice must not fail the work that raised it.
 */
import { Prisma } from "@prisma/client";
import { runAlertGuard, runEventRow, wantsEvent, type RunAlertGuard, type RunEventFacts } from "@/core/events";
import { db } from "./db";
import { createNotification } from "./notify";

export interface EmitResult {
  written: boolean;
  /** why nothing was written: the job does not want this event, or the write failed */
  skipped?: "not_wanted" | "failed" | "exists";
}

const isUnique = (e: unknown): boolean => e instanceof Prisma.PrismaClientKnownRequestError ? e.code === "P2002" : (e as { code?: unknown } | null)?.code === "P2002";

/**
 * T6 · D155: the guard row of an event is written BEFORE its notice (a unique row per run and kind, and per job slot for «واقفة»), so the notice is made by whoever
 * wrote the row and by nobody else — two passes of the clock, a second worker, another run of the same slot. `won`: the row is ours. `same_run`: this run was already
 * told — the notice is looked for again by its own key, so a pass that died between the two writes heals itself. `other_run`: another run of the slot was told.
 */
async function claimRunAlert(g: RunAlertGuard): Promise<"won" | "same_run" | "other_run"> {
  try {
    await db.runAlert.create({ data: g });
    return "won";
  } catch (e) {
    if (!isUnique(e)) throw e;
    const mine = await db.runAlert.findUnique({ where: { runId_kind: { runId: g.runId, kind: g.kind } } });
    return mine ? "same_run" : "other_run";
  }
}

/** An event of a run (the events of the other phases — stock, report, backup, approval — join here as they are wired). `notifyOn` is the job's own list of what it wants to hear about (missed · stuck · failed · done). */
export async function emit(facts: RunEventFacts, notifyOn: readonly string[] | null | undefined): Promise<EmitResult> {
  if (!wantsEvent(facts.kind, notifyOn)) return { written: false, skipped: "not_wanted" };
  try {
    const row = runEventRow(facts);
    const guard = runAlertGuard(facts);
    const claim = await claimRunAlert(guard);
    if (claim === "other_run") return { written: false, skipped: "exists" };
    try {
      const r = await createNotification({ urgency: row.urgency, audience: "owner", title: row.title, body: row.body, href: row.href, source: "workflow", key: row.key, kind: facts.kind });
      return r.created ? { written: true } : { written: false, skipped: "exists" };
    } catch (e) {
      // the notice was not written: the guard goes too, so the next pass tells it
      if (claim === "won") await db.runAlert.deleteMany({ where: { runId: guard.runId, kind: guard.kind } }).catch(() => undefined);
      throw e;
    }
  } catch (e) {
    console.error("emit failed:", e instanceof Error ? e.message : e);
    return { written: false, skipped: "failed" };
  }
}
