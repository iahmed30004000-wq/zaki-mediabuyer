/**
 * THE TOPIC FEED (T9 · D168). The one sender (src/jobs/notify-dispatch.ts) takes a notice to the owner's PHONE; this takes the same notices — and the results of the tasks — to the Telegram TOPIC that carries their name
 * (src/core/telegram-topics.ts): a problem → «المشاكل», a decision → «الموافقات» (a notice and a link: the decision itself is taken on the site, never from Telegram), a report or a goal → «تقارير وأداء», a task's result →
 * the topic that task chose. It runs every minute with the sender and is independent of it: a phone that cannot be reached, or an owner who is asleep, changes nothing here, and a topic that cannot be reached never holds a phone back.
 *
 *   • Once: every notice (and every run) gets a row in `TopicDelivery` BEFORE anything leaves (a unique `ref`), so two workers never send the same one, and a message that was told is never told again.
 *   • A topic that is not set is never guessed: the row says «missing», the owner's bell says «ناقص: توبيك «…» — ضيفه من الإعدادات ← تيليجرام» once, and nothing goes to any other group.
 *   • Nothing older than the day the register was first saved is sent (no flood of old news the day it is set up).
 *   • The hourly digest of «فاتت / فشلت» is the same digest here (one message an hour, never one per job); more than three at once for one topic are one message.
 *   • A message with customer data in it is never sent (the row says «private»). A failure is tried again after 1, 5, 15, 60 minutes, then it stops and the bell says so.
 */
import type { Notification, WorkflowRun } from "@prisma/client";
import { buildDigest, planDigest } from "@/core/alert-digest";
import { FRESH_MS, MAX_ATTEMPTS, retryAt } from "@/core/notify-plan";
import { refuseIfPrivate } from "@/core/push-rows";
import { combinedMessage, noticeMessage, resolveTopic, SOLO_LIMIT, topicOfNotice, type TopicBook } from "@/core/telegram-topics";
import { db } from "@/server/db";
import { appOrigin } from "@/server/env";
import { createNotification } from "@/server/notify";
import { loadBook, noteMissingTopic, sendToTopic, telegramTokenFromEnv, type TopicDeps } from "@/server/topics";
import { missingConnection } from "@/core/connected";

export interface FeedDeps {
  token?: string | null;
  fetch?: typeof fetch;
  origin?: string;
  book?: TopicBook;
}

export interface FeedStats {
  sent: number;
  missing: number;
  failed: number;
  skipped: number;
  waiting: number;
}

const BATCH = 300;
const CLAIM_MS = 5 * 60_000;
export const TOPIC_DIGEST_KEY = "notify.topic_digest.last";
const NONE = "-";

const zero = (): FeedStats => ({ sent: 0, missing: 0, failed: 0, skipped: 0, waiting: 0 });

interface Item {
  ref: string;
  topic: string;
  kind: string | null;
  urgency: string;
  title: string;
  body: string | null;
  href: string | null;
  /** how many times it was tried already */
  attempts: number;
  /** the notice row, for a decision to be checked */
  notice?: Notification;
}

const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…`);

/** Writes the row that says «this one is mine» before it goes. False: another pass has it. */
async function claim(ref: string, topic: string, now: Date, prior: { status: string; attempts: number } | null): Promise<boolean> {
  if (prior) {
    const r = await db.topicDelivery.updateMany({ where: { ref, status: prior.status, attempts: prior.attempts }, data: { status: "sending", nextTryAt: new Date(now.getTime() + CLAIM_MS) } });
    return r.count === 1;
  }
  try {
    await db.topicDelivery.create({ data: { ref, topic, status: "sending", nextTryAt: new Date(now.getTime() + CLAIM_MS) } });
    return true;
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === "P2002") return false;
    throw e;
  }
}

async function settle(refs: string[], status: "sent" | "missing" | "private" | "skipped", now: Date, lastError?: string, place?: { chatId?: string; threadId?: number; messageId?: number | null }): Promise<void> {
  // D238: where the message landed (the run page links to it). A message that carried several things gives every one of them the same link
  // (no message id from Telegram = the three are cleared, so an older send's address never stays beside a newer message)
  const where = status === "sent" && place?.chatId !== undefined ? { chatId: place.chatId, threadId: place.threadId ?? null, messageId: place.messageId ?? null } : {};
  await db.topicDelivery.updateMany({ where: { ref: { in: refs } }, data: { status, nextTryAt: null, lastError: lastError ?? null, ...(status === "sent" ? { sentAt: now } : {}), ...where } });
}

async function fail(items: Item[], reason: string, now: Date, stats: FeedStats): Promise<void> {
  for (const it of items) {
    const attempts = it.attempts + 1;
    const next = retryAt(attempts, now);
    await db.topicDelivery.updateMany({ where: { ref: it.ref }, data: { status: next ? "failed" : "gave_up", attempts, nextTryAt: next, lastError: reason.slice(0, 220) } });
    stats.failed += 1;
    if (!next && attempts >= MAX_ATTEMPTS) {
      await createNotification({ urgency: "orange", audience: "owner", kind: "notify.failed", title: "ما قدرنا نبعت لتوبيك تيليجرام", body: `${clip(it.title, 80)} — ${reason}`.slice(0, 600), href: "/settings/notifications#telegram", source: "topics", key: `topic.failed:${it.ref}` }).catch(() => undefined);
    }
  }
}

async function lastDigestAt(): Promise<Date | null> {
  const row = await db.setting.findUnique({ where: { key: TOPIC_DIGEST_KEY } });
  const at = (row?.value as { at?: unknown } | null)?.at;
  const d = typeof at === "string" ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** The text of one message: the digest of a list of jobs, many at once in one, or one notice as it is. */
function textOf(how: "digest" | "combined" | "solo", rows: Item[], origin: string): string {
  if (how === "digest") {
    const dg = buildDigest(rows.map((it) => ({ kind: it.kind, href: it.href, title: it.title })));
    return `🟠 ${dg.title}\n${dg.body}\n${origin}/tasks`;
  }
  if (how === "combined" || rows.length > 1) return combinedMessage(rows, origin);
  return noticeMessage(rows[0]!, origin);
}

/** The job a notice is about, from its own link (`/tasks/<key>`). */
const jobKeyOf = (href: string | null): string | null => {
  const m = /^\/tasks\/([^/?#]+)/.exec(href ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
};

export async function feedTopics(now = new Date(), d: FeedDeps = {}): Promise<FeedStats> {
  const stats = zero();
  const book = d.book ?? (await loadBook());
  const origin = d.origin ?? appOrigin();
  const sendDeps: TopicDeps = { book, ...(d.token !== undefined ? { token: d.token } : {}), ...(d.fetch ? { fetch: d.fetch } : {}) };
  const token = d.token === undefined ? telegramTokenFromEnv() : d.token;
  // the register has never been saved: nothing is sent; what would have gone is told once as «ناقص»
  const since = book.since ? Date.parse(book.since) : null;
  const cutoff = new Date(Math.max(now.getTime() - FRESH_MS, since ?? 0));

  // ── the candidates: the owner's notices, and the finished runs of the tasks that chose a topic ──
  const notices = await db.notification.findMany({ where: { audience: "owner", createdAt: { gte: cutoff } }, orderBy: { createdAt: "asc" }, take: BATCH });
  const wfs = await db.workflow.findMany({ where: { resultTopic: { not: null }, archivedAt: null }, select: { id: true, key: true, name: true, resultTopic: true } });
  const wfById = new Map(wfs.map((w) => [w.id, w]));
  const runs: WorkflowRun[] = wfs.length ? await db.workflowRun.findMany({ where: { workflowId: { in: wfs.map((w) => w.id) }, status: "ok", finishedAt: { gte: cutoff } }, orderBy: { finishedAt: "asc" }, take: BATCH }) : [];
  const refs = [...notices.map((n) => `n:${n.id}`), ...runs.map((r) => `r:${r.id}`)];
  const prior = new Map((refs.length ? await db.topicDelivery.findMany({ where: { ref: { in: refs } } }) : []).map((r) => [r.ref, r]));
  const due = (ref: string): "new" | { status: string; attempts: number } | null => {
    const p = prior.get(ref);
    if (!p) return "new";
    // «ناقص»: the topic had no numbers when the message came. It waits for them — the minute they are saved it goes (a row that stayed «missing» for good was the five topics that said «انحبست» next to «جاهز»)
    if (p.status === "missing") return { status: p.status, attempts: p.attempts };
    return (p.status === "failed" || p.status === "sending") && p.nextTryAt && p.nextTryAt.getTime() <= now.getTime() ? { status: p.status, attempts: p.attempts } : null;
  };

  const items: Item[] = [];
  const settleNow = async (ref: string, topic: string, status: "missing" | "private" | "skipped", why?: string) => {
    if (prior.has(ref)) await settle([ref], status, now, why);
    else await db.topicDelivery.create({ data: { ref, topic, status, lastError: why ?? null } }).catch(() => undefined);
  };

  for (const n of notices) {
    const ref = `n:${n.id}`;
    const state = due(ref);
    if (!state) continue;
    const route = topicOfNotice({ audience: n.audience, kind: n.kind, source: n.source, key: n.key, urgency: n.urgency, topic: n.topic });
    if (route.topic === null) {
      if (route.why === "unset_result") {
        // a task's own message and the task has no topic: said once per task, never guessed
        const job = jobKeyOf(n.href);
        if (job) {
          const wf = await db.workflow.findUnique({ where: { key: job } });
          await createNotification({ urgency: "yellow", audience: "owner", kind: "notify.topic_missing", title: `ناقص: توبيك نتيجة «${clip(wf?.name ?? job, 60)}» — اختاره من صفحة المهمة`.slice(0, 200), body: "لحد ما تختاره، نتيجة هالمهمة بتضل بالجرس بس.", href: `/tasks/${encodeURIComponent(job)}`, source: "topics", key: `topic.unset:${job}` }).catch(() => undefined);
        }
      }
      await settleNow(ref, NONE, "skipped", route.why);
      stats.skipped += 1;
      continue;
    }
    if (!resolveTopic(book, route.topic).ok) {
      await settleNow(ref, route.topic, "missing", "topic_not_set");
      await noteMissingTopic(route.topic, "", { book });
      stats.missing += 1;
      continue;
    }
    if (refuseIfPrivate(n.title, n.body)) {
      await settleNow(ref, route.topic, "private", "private_data");
      stats.skipped += 1;
      continue;
    }
    // a decision already answered is not told
    if (n.kind === "approval.new" && n.key?.startsWith("approval:")) {
      const a = await db.approval.findUnique({ where: { id: n.key.split(":")[1] ?? "" } });
      if (!a || a.status !== "pending") {
        await settleNow(ref, route.topic, "skipped", "decided");
        stats.skipped += 1;
        continue;
      }
    }
    items.push({ ref, topic: route.topic, kind: n.kind, urgency: n.urgency, title: n.title, body: n.body, href: n.href, attempts: typeof state === "string" ? 0 : state.attempts, notice: n });
  }

  for (const r of runs) {
    const ref = `r:${r.id}`;
    const state = due(ref);
    if (!state) continue;
    const wf = wfById.get(r.workflowId);
    if (!wf?.resultTopic) continue;
    if (!resolveTopic(book, wf.resultTopic).ok) {
      await settleNow(ref, wf.resultTopic, "missing", "topic_not_set");
      await noteMissingTopic(wf.resultTopic, "", { book });
      stats.missing += 1;
      continue;
    }
    // the run's one-line result; a line with customer data is dropped (the run is still told, without it)
    const line = r.summary && !refuseIfPrivate(r.summary) ? clip(r.summary.trim(), 300) : null;
    items.push({ ref, topic: wf.resultTopic, kind: "run.result", urgency: "yellow", title: `${wf.name} خلصت`, body: line, href: `/tasks/${encodeURIComponent(wf.key)}/runs/${encodeURIComponent(r.id)}`, attempts: typeof state === "string" ? 0 : state.attempts });
  }
  if (!items.length) return stats;

  // the bot has no key: nothing can leave, and the owner is told once (the rows stay, and go out the minute the key is saved)
  if (token === null || token === undefined || token === "") {
    await createNotification({ urgency: "yellow", audience: "owner", kind: "notify.topic_missing", title: missingConnection("telegram").slice(0, 200), body: "بدونه ما بيروح شي لتوبيكات تيليجرام.", href: "/settings/connections", source: "topics", key: "topic.token" }).catch(() => undefined);
    stats.waiting += items.length;
    return stats;
  }

  // ── send, per topic ──
  const byTopic = new Map<string, Item[]>();
  for (const it of items) byTopic.set(it.topic, [...(byTopic.get(it.topic) ?? []), it]);
  for (const [topic, list] of byTopic) {
    const plan = planDigest(
      list.map((it) => ({ it, id: it.ref, kind: it.kind, href: it.href, title: it.title })),
      await lastDigestAt(),
      now,
    );
    stats.waiting += plan.wait.length;
    const batches: { rows: Item[]; how: "digest" | "combined" | "solo" }[] = [];
    if (plan.digest.length) batches.push({ rows: plan.digest.map((x) => x.it), how: "digest" });
    const rest = [...plan.plain, ...(plan.single ? [plan.single] : [])].map((x) => x.it);
    if (rest.length > SOLO_LIMIT) batches.push({ rows: rest, how: "combined" });
    else for (const it of rest) batches.push({ rows: [it], how: "solo" });

    for (const b of batches) {
      const won: Item[] = [];
      for (const it of b.rows) {
        const p = prior.get(it.ref);
        if (await claim(it.ref, topic, now, p ? { status: p.status, attempts: p.attempts } : null)) won.push(it);
      }
      if (!won.length) continue;
      const text = textOf(b.how, won, origin);
      const r = await sendToTopic(topic, text, sendDeps);
      if (r.ok) {
        await settle(won.map((x) => x.ref), "sent", now, undefined, r);
        stats.sent += won.length;
        if (b.how === "digest") await db.setting.upsert({ where: { key: TOPIC_DIGEST_KEY }, create: { key: TOPIC_DIGEST_KEY, value: { at: now.toISOString() } }, update: { value: { at: now.toISOString() } } }).catch(() => undefined);
      } else if (r.missing) {
        await settle(won.map((x) => x.ref), "missing", now, "topic_not_set");
        stats.missing += won.length;
      } else if (!r.retryable) {
        await settle(won.map((x) => x.ref), "private", now, r.error.slice(0, 80));
        stats.skipped += won.length;
      } else await fail(won, r.error, now, stats);
    }
  }
  return stats;
}
