/**
 * ONE WORD FOR EACH STATE (docs/rebuild-v6/03-look.md §9). The same lamp and the same word in every screen: «خلصت» is never «تمت» somewhere else.
 * `StateWord` draws it; this file decides it. «موقوفة» and «متوقفة» are gone (they differ by one letter) — `fail` is «وقفت».
 */
import { LAPTOP_WORD } from "./laptop-marker";
import { waitingSummary } from "./presence";
import type { Lamp } from "./run-state";

/** The colour of the word: a STATE, nothing else. */
export type WordTone = "ok" | "info" | "warn" | "danger" | "muted";

export const WORD_STATES = [
  "done", //      ok      — خلصت
  "run", //       running — شغّالة
  "approval", //  waiting on the owner — بانتظار قرارك
  "stuck", //     waiting on a step that failed — واقفة — بدها حدا
  "laptop", //    a step needs the owner's computer (the routine logged it failed with its marker) — ما اشتغلت: بدها اللابتوب (v7 · 1-B)
  "fail", //      failed — وقفت
  "missed", //    the time came, nothing started — فاتت
  "lost", //      the news stopped — انقطعت
  "skipped", //   انتخطت
  "wait_agent", // a request for a doer who was not awake for it — مستنية الوكيل (v7 · 3-A)
  "wait_queue", //  its doer is busy with another run and the task bends: it waits its turn — بالدور (v7 · 4-B)
  "wait_laptop", // a task that needs the laptop's browser: its doer is the laptop's and has not pulled it — مستنية اللابتوب (v7 · 4-A)
  "wait_link", //  the connection that wakes the doer is cut — مستنية الاتصال (v7 · 3-A)
  "queued", //    بانتظار <مين>
  "unjudged", //  a past slot the clock wrote nothing for (older than its look-back, a draft, an agent not connected) — بلا حكم, with its reason (v7 · 1-A)
  "next", //      جاية
  "job_on", //    the job's switch is on — مفعّلة
  "job_off", //   the job's switch is off — مطفية
] as const;
export type WordState = (typeof WORD_STATES)[number];

export interface WordSpec {
  lamp: Lamp;
  word: string;
  tone: WordTone;
}

export const STATE_WORDS: Record<WordState, WordSpec> = {
  done: { lamp: "done", word: "خلصت", tone: "ok" },
  run: { lamp: "run", word: "شغّالة", tone: "info" },
  approval: { lamp: "wait", word: "بانتظار قرارك", tone: "warn" },
  stuck: { lamp: "wait", word: "واقفة — بدها حدا", tone: "warn" },
  laptop: { lamp: "off", word: LAPTOP_WORD, tone: "muted" },
  fail: { lamp: "fail", word: "وقفت", tone: "danger" },
  missed: { lamp: "missed", word: "فاتت", tone: "muted" },
  lost: { lamp: "fail", word: "انقطعت", tone: "danger" },
  skipped: { lamp: "off", word: "انتخطت", tone: "muted" },
  wait_agent: { lamp: "wait", word: "مستنية الوكيل", tone: "muted" },
  wait_link: { lamp: "wait", word: "مستنية الاتصال", tone: "warn" },
  wait_laptop: { lamp: "wait", word: "مستنية اللابتوب", tone: "muted" },
  wait_queue: { lamp: "wait", word: "بالدور", tone: "muted" },
  queued: { lamp: "wait", word: "بانتظار", tone: "warn" },
  unjudged: { lamp: "off", word: "بلا حكم", tone: "muted" },
  next: { lamp: "off", word: "جاية", tone: "muted" },
  job_on: { lamp: "done", word: "مفعّلة", tone: "ok" },
  job_off: { lamp: "off", word: "مطفية", tone: "muted" },
};

/**
 * The word of a state, with whoever it waits for when it is a queue: `queued` + «Claude الرئيسي» is «بانتظار Claude الرئيسي»;
 * without a name it is «بانتظار حدا ياخدها».
 */
export function wordOf(state: WordState, who?: string | null): WordSpec {
  const spec = STATE_WORDS[state];
  if (state !== "queued") return spec;
  const name = who?.trim();
  return { ...spec, word: name ? `بانتظار ${name}` : "بانتظار حدا ياخدها" };
}

/**
 * The word state of a RUN, from what the site knows: its status, and — for a run that waits — what it waits on (a decision of the owner,
 * or a step that failed and needs somebody).
 */
export function runWordState(status: string, waitingOn?: "approval" | "step" | null, summary?: string | null): WordState {
  switch (status) {
    case "queued": {
      // v7 · 3-A: a request that waits for a doer who cannot answer is not just «بانتظار»: it says what it waits on
      const why = waitingSummary(summary);
      return why === "connection" ? "wait_link" : why === "laptop" ? "wait_laptop" : why === "queue" ? "wait_queue" : why === "agent" ? "wait_agent" : "queued";
    }
    case "running":
      return "run";
    case "waiting":
      return waitingOn === "step" ? "stuck" : "approval";
    case "ok":
      return "done";
    case "failed":
      return "fail";
    case "missed":
      return "missed";
    case "lost":
      return "lost";
    case "skipped":
      return "skipped";
    default:
      return "next";
  }
}
