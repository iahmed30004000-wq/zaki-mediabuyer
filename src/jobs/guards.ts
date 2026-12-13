/**
 * THE SILENT GUARD (v7 · step 5, D250; the girls' pull guard was cancelled on 13 Dec, D253 and D254) — the job. It says nothing until a number crosses a limit the owner typed, then ONE notice, and ONE when it is back (the state of the last run is kept in `guards.state`).
 * No model call. Nothing here writes to Meta or to the order system. See src/core/guards.ts for the rule.
 *
 *   guards.messages  every two hours inside the working hours — today's spend of the message campaigns, and the replies inbox (the numbers of the last `replies.sync`)
 */
import { ammanClock, ammanKey } from "@/core/dates";
import { edges, guardSettingsOf, guardStateOf, inWorkingHours, backSentence, crossedSentence, overOf, MESSAGE_WORD, type GuardState, type MessageReading } from "@/core/guards";
import { isMessageCampaign } from "@/core/today";
import { db } from "@/server/db";
import { spendConverter } from "@/server/money";
import { createNotification } from "@/server/notify";
import { getSetting, mutateSetting } from "@/server/settings";

export type GuardResult = { skipped: string } | { ok: true; crossed: string[]; back: string[]; unread: string[] };

/** Writes the guards' state under the setting's lock, and only when it changed (a run that said nothing writes nothing). */
async function saveState(patch: Partial<GuardState>): Promise<void> {
  await mutateSetting(
    "guards.state",
    async (current) => {
      const now = guardStateOf(current);
      const next = { ...now, ...patch };
      return JSON.stringify(next) === JSON.stringify(now) ? null : { value: next, result: null };
    },
    null,
  );
}

/** Today's spend of the message campaigns in dollars; null when a row has no rate (never a partial sum, never zero for «unknown»). */
async function messageSpendToday(now: Date): Promise<number | null> {
  const today = new Date(`${ammanKey(now)}T00:00:00Z`);
  const campaigns = (await db.campaign.findMany({ select: { metaId: true, name: true, parsedObjective: true } })).filter((c) => isMessageCampaign(c));
  if (!campaigns.length) return null;
  const rows = await db.insightDaily.findMany({ where: { level: "campaign", date: today, objectId: { in: campaigns.map((c) => c.metaId) } }, select: { objectId: true, spend: true, currency: true, source: true } });
  if (!rows.length) return null;
  const money = await spendConverter();
  let total = 0;
  for (const r of rows) {
    const c = money.usd(r);
    if (c.usd === null) return null;
    total += c.usd.toNumber();
  }
  return Math.round(total * 100) / 100;
}

/** What the replies inbox said last (the numbers of the last good `replies.sync` run); null when it never ran or the reading is older than the limit it keeps for itself. */
async function repliesReading(now: Date): Promise<{ unanswered: number | null; firstResponseMin: number | null } | null> {
  const last = await db.jobRun.findFirst({ where: { job: "replies.sync", status: "ok" }, orderBy: { finishedAt: "desc" }, select: { stats: true, finishedAt: true } });
  const s = last?.stats && typeof last.stats === "object" ? (last.stats as Record<string, unknown>) : null;
  if (!last?.finishedAt || !s || s.ok === undefined) return null;
  const limits = await getSetting("replies.limits");
  // the age limit is the replies system's own setting; with no value there is no way to know a reading is fresh: it is not read
  const staleH = typeof limits?.staleHours === "number" && limits.staleHours > 0 ? limits.staleHours : null;
  if (staleH === null) return null;
  if (now.getTime() - last.finishedAt.getTime() > staleH * 3_600_000) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return { unanswered: num(s.unanswered), firstResponseMin: num(s.firstResponseMin) };
}

export async function guardMessages(now = new Date()): Promise<GuardResult> {
  const cfg = guardSettingsOf(await getSetting("guards.settings"));
  if (!cfg.hours) return { skipped: "ساعات الدوام مش مكتوبة بإعدادات الحراس" };
  if (!inWorkingHours(cfg.hours, now)) return { skipped: "برّا ساعات الدوام" };
  const m = cfg.messages;
  if (m.maxSpendUsd === null && m.maxUnanswered === null && m.maxFirstReplyMin === null) return { skipped: "ما في حد مكتوب" };
  const [spend, replies] = await Promise.all([m.maxSpendUsd === null ? Promise.resolve(null) : messageSpendToday(now), m.maxUnanswered === null && m.maxFirstReplyMin === null ? Promise.resolve(null) : repliesReading(now)]);
  const readings: MessageReading[] = [
    { key: "spend", value: spend, limit: m.maxSpendUsd },
    { key: "unanswered", value: replies?.unanswered ?? null, limit: m.maxUnanswered },
    { key: "first_reply", value: replies?.firstResponseMin ?? null, limit: m.maxFirstReplyMin },
  ];
  const state = guardStateOf(await getSetting("guards.state"));
  // a number that cannot be read keeps what it was (it is neither «back» nor «crossed»); a number whose limit the owner took off is dropped without a word (it did not «come back»)
  const unread = readings.filter((r) => r.limit !== null && r.value === null).map((r) => r.key);
  const judged = state.messages.filter((k) => readings.find((r) => r.key === k)?.limit !== null);
  const over = [...overOf(readings), ...judged.filter((k) => unread.includes(k))];
  const { crossed, back } = edges(judged, [...new Set(over)]);
  const at = `${ammanKey(now)}T${String(ammanClock(now).hour).padStart(2, "0")}`;
  for (const k of crossed) {
    const r = readings.find((x) => x.key === k)!;
    await createNotification({ urgency: "orange", audience: "owner", kind: "guard.messages", title: crossedSentence(r).slice(0, 200), body: "حارس حملات الرسائل: بيحكي مرة لما الرقم يتخطّى حدّك، ومرة لما يرجع.", href: "/ads", source: "guards", key: `guard.msg:over:${k}:${at}`, topic: "problems" });
  }
  for (const k of back) {
    const r = readings.find((x) => x.key === k)!;
    await createNotification({ urgency: "yellow", audience: "owner", kind: "guard.messages", title: backSentence(r).slice(0, 200), href: "/ads", source: "guards", key: `guard.msg:back:${k}:${at}`, topic: "problems" });
  }
  await saveState({ messages: [...new Set(over)] });
  return { ok: true, crossed: crossed.map((k) => MESSAGE_WORD[k]), back: back.map((k) => MESSAGE_WORD[k]), unread: unread.map((k) => MESSAGE_WORD[k]) };
}
