/**
 * THE HEARTBEAT OF THE OMS PULL (T4 · D141) — pure. One line for the owner: when the last pull was, when the next one comes, and whether it has STOPPED — and if it has, the reason in words: the worker is not ticking, the OMS keeps
 * refusing (the wait grows 1 h · 2 h · 4 h · 8 h by the owner's rule of 26/10, so the OMS is never hammered), or nothing was asked for hours. It reads the same `JobRun` rows the pull itself writes — every hour's slot leaves a row even
 * when it skipped, so a missing hour is itself the sign that nobody is asking. Nothing here reads a clock but the `now` it is given, and nothing here calls the OMS.
 */
import { lastOmsSync, omsBackoff, omsStale, type RunRow } from "@/jobs/oms-health";

/** The pull runs at minute 5 of every hour (worker/index.ts). */
export const PULL_MINUTE = 5;
const HOUR = 3_600_000;
/** An hour's slot is late after this much (a slot at :05 plus a tick's margin) — beyond it nobody is asking. */
const SILENT_AFTER_MS = HOUR + 25 * 60_000;
/** The worker writes its heartbeat every minute; this much older and it is not ticking (src/core/health.ts says 3). */
const WORKER_DEAD_MS = 3 * 60_000;

export type OmsBeatState = "not_linked" | "never" | "ok" | "waiting" | "failing" | "stalled";

export interface OmsBeat {
  state: OmsBeatState;
  /** the line, in the owner's words */
  say: string;
  /** one or two sentences: what it means and what to do */
  why: string;
  /** the last pull that REALLY read the OMS */
  lastSync: Date | null;
  /** the last time anything even tried (a skipped or failed hour counts) */
  lastAttempt: Date | null;
  /** the next time it will ask; null when it will not (not linked) */
  next: Date | null;
  failures: number;
  /** pressing «اسحب هلق» makes sense */
  canPull: boolean;
}

export interface OmsBeatInput {
  linked: boolean;
  /** the `oms.sync` rows, newest first or any order */
  runs: readonly RunRow[];
  /** `Setting oms.linkedAt` */
  linkedAt: Date | null;
  /** the worker's last heartbeat (`worker.tick`) */
  workerTick: Date | null;
  /** the last round of the worker that threw (`worker.error`): when, and what it said (already masked) */
  workerError?: { at: Date; say: string } | null;
  now: Date;
}

/** The first :05 at or after `from`. */
export function nextSlot(from: Date): Date {
  const d = new Date(Math.ceil((from.getTime() - PULL_MINUTE * 60_000) / HOUR) * HOUR + PULL_MINUTE * 60_000);
  return d;
}

const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
const ago = (d: Date, now: Date): string => {
  const min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "هلق";
  if (min < 60) return `من ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 48 ? `من ${h} ساعة` : `من ${Math.round(h / 24)} يوم`;
};

export function omsHeartbeat(i: OmsBeatInput): OmsBeat {
  const { now } = i;
  const last = lastOmsSync([...i.runs]);
  const attempt = [...i.runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0]?.startedAt ?? null;
  const base = { lastSync: last, lastAttempt: attempt, canPull: i.linked };
  if (!i.linked) return { ...base, state: "not_linked", say: "نظام الطلبات مش مربوط", why: "لازم عنوانه ومفتاحه من «الإعدادات ← الربط» عشان ينسحب شي.", next: null, failures: 0, canPull: false };

  const back = omsBackoff([...i.runs], now, i.linkedAt);
  const failures = back.failures;
  const slot = nextSlot(now);
  const workerDead = !i.workerTick || now.getTime() - i.workerTick.getTime() > WORKER_DEAD_MS;

  if (!attempt) {
    return { ...base, state: workerDead ? "stalled" : "never", say: workerDead ? "السحب مش شغّال: الشغّال بالموقع واقف" : "لسا ما صار أول سحب", why: workerDead ? "الشغّال (اللي بيسحب كل ساعة) ما بيعطي خبر. إعادة تشغيله من النشر. وبتقدر تسحب بإيدك من هون." : `أول سحب بيصير الساعة ${clock(slot)}، أو اسحب هلق.`, next: workerDead ? null : slot, failures };
  }

  // nothing asked for hours: not even a skipped hour left a row
  if (now.getTime() - attempt.getTime() > SILENT_AFTER_MS) {
    return {
      ...base,
      state: "stalled",
      say: `السحب واقف: آخر محاولة ${ago(attempt, now)}`,
      why:
        (workerDead ? "الشغّال بالموقع ما بيعطي خبر، فما حدا عم يسأل نظام الطلبات. لازم يرجع يشتغل (إعادة تشغيل من النشر). وبتقدر تسحب بإيدك لحد ما يرجع." : "الشغّال شغّال بس ما انكتب سحب ولا ساعة. اسحب هلق، وإذا ضل واقف قول للي بيدير السيرفر.") +
        (i.workerError ? ` آخر خطأ بالشغّال (${ago(i.workerError.at, now)}): ${i.workerError.say}` : ""),
      next: workerDead ? null : slot,
      failures,
    };
  }

  if (back.wait && back.until) {
    const next = nextSlot(new Date(back.until.getTime() - 5 * 60_000));
    return {
      ...base,
      state: "waiting",
      say: `السحب بيستنى بعد ${failures === 1 ? "فشل" : `${failures} فشلات`} — الجاي ${clock(next)}`,
      why: "لما نظام الطلبات ما بيرد، الموقع بيبعد عنو ساعة ثم ساعتين ثم 4 ثم 8 لحتى ما نأذيه (قاعدتك). إذا صلّحته اسحب هلق وبيرجع طبيعي.",
      next,
      failures,
    };
  }

  const stale = omsStale(last, now);
  const latest = [...i.runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).find((r) => r.status !== "running");
  if (latest?.status === "failed" || (failures > 0 && stale)) {
    return {
      ...base,
      state: "failing",
      say: last ? `آخر سحب فشل — آخر سحب ناجح ${ago(last, now)}` : "آخر سحب فشل ولسا ما نجح ولا واحد",
      why: "نظام الطلبات رفض أو ما رد. السبب بيظهر بسطر «الطلبات» بصفحة الأرقام، وبـ«اختبر الربط». الجاي بعد شوي.",
      next: slot,
      failures,
    };
  }
  if (stale && last) {
    return { ...base, state: "failing", say: `آخر سحب ناجح ${ago(last, now)}`, why: "عدّى أكتر من 3 ساعات، فكل رقم من نظام الطلبات بيطلع «تقدير» مش «حقيقي» لحد ما يرجع السحب.", next: slot, failures };
  }
  return { ...base, state: "ok", say: last ? `آخر سحب ${ago(last, now)} — الجاي ${clock(slot)}` : "السحب شغّال", why: "بيسحب كل ساعة بالدقيقة 5.", next: slot, failures };
}
