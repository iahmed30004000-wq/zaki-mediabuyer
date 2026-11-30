/**
 * THE EXECUTORS ON THE SITE (audit A16, D130): their rows in the team directory (concurrency, push address, last seen), «اختبر الربط» for each, and the push
 * to n8n — a new request is posted once to its webhook; the work and its end come back through the report door (or MCP).
 */
import { Prisma } from "@prisma/client";
import { EXECUTORS, EXECUTOR_KEYS, RUN_KINDS, queueOrder, type ExecutorKey } from "@/core/executors";
import { routineFromEnv } from "@/adapters/routine";
import { isFireUrl } from "@/core/routine";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { testRow } from "./connection-tests";
import { db } from "./db";

const SEEN_OK_MIN = 60;

/** The five rows exist in the directory (made once; what the owner changed stays). */
export async function ensureExecutors(): Promise<void> {
  await db.actor.createMany({ data: EXECUTORS.map((e) => ({ key: e.key, name: e.name, kind: "agent", concurrency: e.concurrency, way: e.receives === "push" ? "push" : "tools" })), skipDuplicates: true });
}

export async function listExecutors() {
  await ensureExecutors();
  const [rows, tokens, holding] = await Promise.all([
    db.actor.findMany({ where: { key: { in: [...EXECUTOR_KEYS] } } }),
    db.apiToken.findMany({ where: { revokedAt: null, actorKey: { in: [...EXECUTOR_KEYS] } }, select: { actorKey: true } }),
    db.handoff.groupBy({ by: ["assignee"], where: { status: "claimed", kind: { in: [...RUN_KINDS] }, assignee: { in: [...EXECUTOR_KEYS] } }, _count: { _all: true } }),
  ]);
  return EXECUTORS.map((e) => {
    const r = rows.find((x) => x.key === e.key);
    return {
      ...e,
      concurrency: r?.concurrency ?? e.concurrency,
      pushUrl: r?.pushUrl ?? null,
      lastSeenAt: r?.lastSeenAt?.toISOString() ?? null,
      tokens: tokens.filter((t) => t.actorKey === e.key).length,
      holding: holding.find((h) => h.assignee === e.key)?._count._all ?? 0,
    };
  });
}

/** A push address: https, no user or password in it. */
export function checkPushUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, "الرابط مش صحيح (اكتبه كامل مع https://)");
  }
  if (u.protocol !== "https:" || u.username || u.password) throw new HttpError(400, "الرابط لازم https وبلا اسم مستخدم");
  return u.toString();
}

export async function saveExecutor(key: ExecutorKey, patch: { concurrency?: number; pushUrl?: string | null }, userId: string) {
  await ensureExecutors();
  const data = {
    ...(patch.concurrency !== undefined ? { concurrency: patch.concurrency } : {}),
    ...(patch.pushUrl !== undefined ? { pushUrl: patch.pushUrl ? checkPushUrl(patch.pushUrl) : null } : {}),
  };
  await db.actor.update({ where: { key }, data });
  await audit({ type: "user", id: userId }, "executor.save", { type: "actor", id: key }, { after: { concurrency: patch.concurrency, pushUrl: patch.pushUrl === undefined ? undefined : !!patch.pushUrl } });
}

/**
 * What is posted to a push executor: identifiers, the task's name and its steps — no key, no customer. It proves the post is real by reporting «running» at the
 * report door before it does anything: a run nobody asked of it is refused there.
 */
export async function post(url: string, body: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    return res.status;
  } catch {
    return null;
  }
}

export async function testExecutor(key: ExecutorKey, userId: string, now = new Date(), fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string }> {
  const e = (await listExecutors()).find((x) => x.key === key)!;
  if (key === "site") return testRow("engine", userId, fetchImpl);
  if (key === "n8n") {
    if (!e.pushUrl) return { ok: false, message: "اكتب رابط الويب هوك واحفظه أول" };
    const status = await post(e.pushUrl, { test: true, at: now.toISOString() }, fetchImpl);
    if (status === null) return { ok: false, message: "ما وصل رد من n8n — اتأكد من الرابط وإنو الفلو مفعّل" };
    if (status >= 300) return { ok: false, message: `n8n ردّ بـ ${status}` };
    return e.tokens ? { ok: true, message: "تمام — n8n استلم رسالة تجربة، وإله توكن للرد" } : { ok: false, message: "n8n استلم، بس ما إله توكن للرد (اعمله من «توكنات الوكلاء»)" };
  }
  if (!e.tokens && key !== "claude") return { ok: false, message: "ما إله توكن — اعمله من «توكنات الوكلاء» واختار هالمنفّذ" };
  const seen = e.lastSeenAt ? (now.getTime() - Date.parse(e.lastSeenAt)) / 60_000 : null;
  const heard = seen === null ? "ما انسمع منه ولا مرة" : `آخر مرة انسمع قبل ${Math.max(1, Math.round(seen))} دقيقة`;
  if (key === "claude") {
    const o = routineFromEnv();
    if (o && !isFireUrl(o.url)) return { ok: false, message: "عنوان المنفّذ (routine) مش عنوان Claude" };
    if (!o && (seen === null || seen > SEEN_OK_MIN)) return { ok: false, message: `${heard}، والمنفّذ (routine) مش مربوط` };
    return { ok: true, message: `${o ? "المنفّذ مربوط (تجربته الحقيقية: «جرّب تشغيل واحد»)" : "المنفّذ مش مربوط"} · ${heard}` };
  }
  return seen !== null && seen <= SEEN_OK_MIN ? { ok: true, message: `تمام — ${heard}` } : { ok: false, message: `${heard}. شغّل جدولته وجرّب بعد دقايق` };
}

/**
 * New requests for n8n are posted once each (the same `RoutineFire` guard as the routine, target «n8n»), in the queue's order, and never more than it may hold:
 * what it already holds and what was posted and not yet taken both count, so the rest waits «بالدور».
 */
export async function dispatchPush(now = new Date(), fetchImpl: typeof fetch = fetch): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const n8n = await db.actor.findUnique({ where: { key: "n8n" }, select: { pushUrl: true, concurrency: true } });
  if (!n8n?.pushUrl) return out;
  const asked = await db.handoff.findMany({ where: { status: "open", assignee: "n8n", createdAt: { gte: new Date(now.getTime() - 6 * 3_600_000) } }, orderBy: { createdAt: "asc" }, take: 30 });
  if (!asked.length) return out;
  const wfs = new Map((await db.workflow.findMany({ where: { key: { in: asked.map((h) => h.workflowKey) } } })).map((w) => [w.key, w]));
  const posted = new Set((await db.routineFire.findMany({ where: { target: "n8n", status: { in: ["sending", "sent"] }, handoffId: { in: asked.map((h) => h.id) } }, select: { handoffId: true } })).map((f) => f.handoffId));
  let room = n8n.concurrency - posted.size - (await db.handoff.count({ where: { status: "claimed", assignee: "n8n", kind: { in: [...RUN_KINDS] } } }));
  for (const h of queueOrder(asked, (x) => ({ priority: wfs.get(x.workflowKey)?.priority, due: x.scheduledFor ?? x.createdAt }))) {
    if (room <= 0) break;
    if (!h.runRef || posted.has(h.id) || (h.expiresAt && h.expiresAt.getTime() <= now.getTime())) continue;
    const wf = wfs.get(h.workflowKey);
    if (!wf || !wf.enabled || wf.archivedAt || wf.permission === "black") continue;
    const fireKey = h.kind === "manual_run" ? h.runRef : `${h.runRef}#${h.id}`;
    try {
      await db.routineFire.create({ data: { jobKey: wf.key, runRef: fireKey, handoffId: h.id, target: "n8n", status: "sending", attempts: 1 } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
    const steps = ((h.context as { steps?: unknown } | null)?.steps ?? []) as unknown;
    const status = await post(n8n.pushUrl, { job: wf.key, name: wf.name, run: h.runRef, handoff: h.id, scheduled_for: h.scheduledFor?.toISOString() ?? null, steps }, fetchImpl);
    const ok = status !== null && status < 300;
    await db.routineFire.update({ where: { jobKey_runRef: { jobKey: wf.key, runRef: fireKey } }, data: { status: ok ? "sent" : "failed", httpStatus: status, sentAt: now, note: ok ? null : status === null ? "ما وصل رد من n8n" : `n8n ردّ بـ ${status}` } });
    if (ok) {
      out.sent++;
      room--;
    } else {
      out.failed++;
      // the request stays: it ends by its own time, and the run says why nothing came
      await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref: h.runRef, status: "queued" }, data: { summary: status === null ? "ما وصل رد من n8n" : `n8n ردّ بـ ${status}` } });
    }
  }
  return out;
}
