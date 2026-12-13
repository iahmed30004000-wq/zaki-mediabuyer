/**
 * THE SITE ASKS THE CLAUDE ROUTINE TO RUN (audit A16, D127). The request queue stays the one list of what is asked: the watchdog puts a slot in it, «شغّلها هلق» puts a
 * press in it. This takes the ones that are Claude's («run this» and «carry on») and fires the routine once for each, writing a `RoutineFire` row first —
 * `jobKey + fireKey` is unique, so two passes (or a press and the worker) never send the same run twice.
 *
 * Never fired: a task that is off, put away or black; a request somebody already took or that ran out; a request an agent made (no loops). A scheduled run
 * is fired only while the owner's switch is on; a press of the owner's is fired whenever the routine is linked. Sent again only after a 429 or a 5xx.
 */
import { Prisma } from "@prisma/client";
import { fireRoutine, routineFromEnv, type RoutineOptions } from "@/adapters/routine";
import { keyMs, ammanKey } from "@/core/dates";
import { createHash } from "node:crypto";
import { hasSettingOf, isNeed, waitsForLaptop } from "@/core/needs";
import { cutNotice, cutOf, fireText, isFireUrl, isRefusal, PER_HOUR, readCap, underLimits } from "@/core/routine";
import { audit, type Actor } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { emit } from "./events";
import { getSetting, setSetting } from "./settings";
import { createNotification } from "./notify";
import { logRun } from "./workflows";

const SITE: Actor = { type: "system", id: "routine" };
const FIRED_KINDS = ["manual_run", "resume"];
/** requests older than this are history, not work */
const LOOK_BACK_H = 6;

export type ClockAgent = "claude" | "muse";
export const clockSetting = (agent: ClockAgent) => (agent === "claude" ? "routine.claude" : "routine.muse") as "routine.claude" | "routine.muse";

export interface DispatchResult {
  linked: boolean;
  sent: number;
  held: number;
  failed: number;
  /** what happened to the one asked for by `handoffId` — a sentence for the button */
  note?: string;
}

async function counts(now: Date) {
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const dayStart = new Date(keyMs(ammanKey(now)) - 3 * 3_600_000);
  const [lastHour, today] = await Promise.all([
    db.routineFire.count({ where: { target: "claude", OR: [{ sentAt: { gte: hourAgo } }, { status: "sending", updatedAt: { gte: hourAgo } }] } }),
    db.routineFire.count({ where: { target: "claude", OR: [{ sentAt: { gte: dayStart } }, { status: "sending", updatedAt: { gte: dayStart } }] } }),
  ]);
  return { lastHour, today, dailyCap: readCap(process.env.CLAUDE_ROUTINE_DAILY_CAP) };
}

/** A short print of the address and key in use: said in the setting that holds a cut, so a NEW address or key (the owner repaired it) is told from the one that was refused — the key itself is never stored. */
export const connectionPrint = (o: RoutineOptions): string => createHash("sha256").update(`${o.url}\n${o.token}`).digest("hex").slice(0, 12);

/** Is the connection cut right now? A cut written for another address or key is old news: the owner repaired it, and it is cleared. */
async function cutNow(o: RoutineOptions): Promise<ReturnType<typeof cutOf>> {
  const cut = cutOf(await getSetting("routine.cut"));
  if (!cut) return null;
  if (cut.fp === connectionPrint(o)) return cut;
  await setSetting("routine.cut", null, null);
  return null;
}

/** «جرّبه مرة تانية»: the owner says the connection is repaired (the same address and key, fixed on Claude's side). Sending starts again, and what waited goes out. */
export async function clearCut(userId: string): Promise<boolean> {
  const was = cutOf(await getSetting("routine.cut"));
  if (!was) return false;
  await setSetting("routine.cut", null, userId);
  await audit({ type: "user", id: userId }, "routine.cut_cleared", { type: "setting", id: "routine.cut" }, { before: { at: was.at, status: was.status } });
  return true;
}

const duplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function dispatchRoutine(now = new Date(), opts: { handoffId?: string; options?: RoutineOptions | null } = {}): Promise<DispatchResult> {
  const out: DispatchResult = { linked: false, sent: 0, held: 0, failed: 0 };
  const o = opts.options === undefined ? routineFromEnv() : opts.options;
  if (!o) return { ...out, ...(opts.handoffId ? { note: "منفّذ Claude مش مربوط — الطلب بالطابور" } : {}) };
  out.linked = true;
  const clock = await getSetting("routine.claude");
  if (!opts.handoffId && !clock.on) return out;
  // v7 · 3-A: a refused connection pauses sending — nothing is tried over and over, and what waits for it reads «مستنية الاتصال»
  const cut = await cutNow(o);
  if (cut) return { ...out, ...(opts.handoffId ? { note: "الاتصال مع منفّذ Claude مقطوع — الطلب مستنّي لحد ما تصلّحه" } : {}) };

  const asked = await db.handoff.findMany({
    where: {
      ...(opts.handoffId ? { id: opts.handoffId } : { createdAt: { gte: new Date(Math.max(now.getTime() - LOOK_BACK_H * 3_600_000, clock.since ? Date.parse(clock.since) : 0)) } }),
      status: "open",
      assignee: "claude",
      kind: { in: FIRED_KINDS },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  const hasSaved = asked.length ? hasSettingOf(await getSetting("agents.has")) : {};
  for (const h of asked) {
    if (!h.runRef || (h.createdBy ?? "").startsWith("agent") || (h.expiresAt && h.expiresAt.getTime() <= now.getTime())) continue;
    const wf = await db.workflow.findUnique({ where: { key: h.workflowKey } });
    if (!wf || !wf.enabled || wf.archivedAt || wf.permission === "black") continue;
    // v7 · 4-A: a task that needs the laptop's browser is never sent to the routine (it has none): it waits «مستنية اللابتوب» until the laptop's doer pulls it
    if (waitsForLaptop({ needs: isNeed(wf.needs) ? wf.needs : null, assigneeKey: wf.assigneeKey }, hasSaved)) {
      if (opts.handoffId) out.note = "المهمة بدها متصفح اللابتوب: ما بتنبعت للروتين، بتستنى منفّذ اللابتوب";
      continue;
    }
    // a run is asked of the routine once; «carry on» is a new request about the same run
    const fireKey = h.kind === "manual_run" ? h.runRef : `${h.runRef}#${h.id}`;
    const where = { jobKey_runRef: { jobKey: wf.key, runRef: fireKey } };
    const had = await db.routineFire.findUnique({ where });
    if (had && !(had.status === "retry" && (!had.nextTryAt || had.nextTryAt.getTime() <= now.getTime()))) {
      if (opts.handoffId) out.note = had.status === "sent" ? "هالتشغيل انبعت للمنفّذ من قبل" : (had.note ?? "هالتشغيل عند المنفّذ");
      continue;
    }

    const room = underLimits(await counts(now));
    if (!room.ok) {
      const data = { status: "retry", note: room.note, nextTryAt: new Date(now.getTime() + 5 * 60_000), handoffId: h.id };
      await db.routineFire.upsert({ where, create: { jobKey: wf.key, runRef: fireKey, attempts: 0, ...data }, update: data });
      await tell(wf.id, h.runRef, room.note);
      out.held++;
      out.note = room.note;
      continue;
    }

    // take it before sending: whoever loses the race sends nothing
    let attempts = 1;
    if (had) {
      const took = await db.routineFire.updateMany({ where: { id: had.id, status: "retry" }, data: { status: "sending", attempts: had.attempts + 1 } });
      if (!took.count) continue;
      attempts = had.attempts + 1;
    } else {
      try {
        await db.routineFire.create({ data: { jobKey: wf.key, runRef: fireKey, handoffId: h.id, status: "sending", attempts: 1 } });
      } catch (e) {
        if (duplicate(e)) continue;
        throw e;
      }
    }

    const run = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: h.runRef } }, select: { id: true, trigger: true, scheduledFor: true } });
    const answer = await fireRoutine(o, fireText({ jobKey: wf.key, runRef: h.runRef, handoffId: h.id, slot: (h.scheduledFor ?? run?.scheduledFor)?.toISOString() ?? null, trigger: (run?.trigger as "schedule" | "manual" | "event") ?? "manual" }), attempts);
    if (answer.kind === "sent") {
      await db.routineFire.update({ where, data: { status: "sent", sentAt: now, httpStatus: 200, sessionUrl: answer.sessionUrl, note: null, nextTryAt: null } });
      out.sent++;
      out.note = "انبعت للمنفّذ — بيبلّش خلال دقايق";
    } else if (answer.kind === "retry") {
      await db.routineFire.update({ where, data: { status: "retry", httpStatus: answer.status, note: answer.note, nextTryAt: new Date(now.getTime() + answer.afterS * 1000) } });
      await tell(wf.id, h.runRef, answer.note);
      out.held++;
      out.note = answer.note;
    } else if (answer.kind === "unknown") {
      await db.routineFire.update({ where, data: { status: "unknown", sentAt: now, note: answer.note, nextTryAt: null } });
      await tell(wf.id, h.runRef, answer.note);
      out.held++;
      out.note = answer.note;
    } else if (answer.kind === "failed" && isRefusal(answer)) {
      // v7 · 3-A: the address or the key was refused. Not a failure of THIS run: the connection is cut — one alarm, sending pauses, the request keeps its place and waits (it is sent when the owner repairs it)
      await db.routineFire.update({ where, data: { status: "retry", httpStatus: answer.status || null, note: answer.note, nextTryAt: null } });
      const c = { at: now.toISOString(), status: answer.status || null, note: answer.note, fp: connectionPrint(o) };
      // two dispatches at once (the worker and the owner's press) that both got the refusal: the second finds the cut already written, and raises no second alarm
      if (cutOf(await getSetting("routine.cut"))?.fp === c.fp) return out;
      await setSetting("routine.cut", c, null);
      const n = cutNotice(c);
      await createNotification({ urgency: n.urgency, audience: "owner", title: n.title, body: n.body, href: n.href, source: "workflow", key: n.key, kind: n.kind });
      await audit(SITE, "routine.cut", { type: "setting", id: "routine.cut" }, { after: { status: c.status, note: c.note } });
      out.held++;
      out.note = answer.note;
      return out;
    } else {
      await db.routineFire.update({ where, data: { status: "failed", httpStatus: answer.status || null, note: answer.note, nextTryAt: null } });
      // nothing will come: the run is broken now, with the reason, and the request is closed
      await db.handoff.updateMany({ where: { id: h.id, status: "open" }, data: { status: "cancelled", doneBy: "auto", doneAt: now, resultNote: answer.note } });
      const ended = await logRun({ job: wf.key, ref: h.runRef, status: "failed", summary: answer.note }, SITE, "worker", now, { site: true, endReason: "error" });
      await emit({ kind: "run.failed", runId: ended.run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: h.scheduledFor, minutes: 0, who: "منفّذ Claude", detail: answer.note }, wf.notifyOn);
      out.failed++;
      out.note = answer.note;
    }
    await audit(SITE, "routine.fire", { type: "workflow", id: wf.key }, { after: { run: h.runRef, result: answer.kind, attempts } });
  }
  return out;
}

/** The waiting run says why it is still waiting (kept when it later reads «فاتت»). Only the line: a run that waits stays waiting. */
async function tell(workflowId: string, ref: string, summary: string) {
  await db.workflowRun.updateMany({ where: { workflowId, ref, status: "queued" }, data: { summary } }).catch(() => undefined);
}

/**
 * «الموقع يشغّل المهام لحاله»: on, the agent's own self-woken tasks become the site's to wake (remembered by key); off, exactly those go back. Past slots
 * are never counted against a task that was just switched.
 */
export async function setClock(agent: ClockAgent, on: boolean, userId: string, now = new Date()): Promise<{ switched: number }> {
  if (agent === "claude" && on) {
    const o = routineFromEnv();
    if (!o) throw new HttpError(409, "الصق عنوان المنفّذ وتوكنه أول («الإعدادات ← الربط ← منفّذ Claude»)");
    if (!isFireUrl(o.url)) throw new HttpError(409, "عنوان المنفّذ مش عنوان Claude — انسخه من صفحة المنفّذ متل ما هو");
  }
  const key = clockSetting(agent);
  const was = await getSetting(key);
  let switched = was.switched;
  if (on) {
    const mine = await db.workflow.findMany({ where: { archivedAt: null, assigneeKey: agent, wake: "self", recipe: null }, select: { key: true } });
    const keys = mine.map((m) => m.key);
    if (keys.length) await db.workflow.updateMany({ where: { key: { in: keys } }, data: { wake: "site", scheduleChangedAt: now } });
    switched = [...new Set([...switched, ...keys])];
  } else if (switched.length) {
    await db.workflow.updateMany({ where: { key: { in: switched }, wake: "site" }, data: { wake: "self", scheduleChangedAt: now } });
  }
  const changed = on ? switched.length : was.switched.length;
  await setSetting(key, { on, since: on ? (was.on ? was.since : now.toISOString()) : null, switched: on ? switched : [] }, userId);
  await audit({ type: "user", id: userId }, "routine.clock", { type: "setting", id: key }, { after: { on, tasks: changed } });
  return { switched: changed };
}

export async function routineStatus(now = new Date()) {
  const o = routineFromEnv();
  const [claude, muse, c, last] = await Promise.all([
    getSetting("routine.claude"),
    getSetting("routine.muse"),
    counts(now),
    db.routineFire.findMany({ where: { target: "claude" }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, jobKey: true, status: true, note: true, createdAt: true, sessionUrl: true } }),
  ]);
  const names = new Map((await db.workflow.findMany({ where: { key: { in: last.map((l) => l.jobKey) } }, select: { key: true, name: true } })).map((w) => [w.key, w.name]));
  return {
    linked: !!o,
    urlOk: !!o && isFireUrl(o.url),
    claude: { on: claude.on, tasks: claude.switched.length },
    muse: { on: muse.on, tasks: muse.switched.length },
    /** v7 · 3-A: a refused connection, in words (null when it is fine) */
    cut: await (async () => {
      const k = o ? await cutNow(o) : cutOf(await getSetting("routine.cut"));
      return k ? { at: k.at, note: k.note } : null;
    })(),
    lastHour: c.lastHour,
    perHour: PER_HOUR,
    today: c.today,
    dailyCap: c.dailyCap,
    last: last.map((l) => ({ id: l.id, name: names.get(l.jobKey) ?? l.jobKey, status: l.status, note: l.note, at: l.createdAt.toISOString(), sessionUrl: l.sessionUrl })),
  };
}
