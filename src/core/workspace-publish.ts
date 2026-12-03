/**
 * «النشر» TO WORKSPACE, as the connections page says it (T4 · D143) — pure. Publishing here means one thing: a person's task becomes a card on the Workspace board (`POST /tasks`), and moves with its stages. The same key does the
 * reading and the publishing; «اختبر الربط» only READS (boards · people numbers) and never makes a card — so the honest answer to «does publishing work?» is what the site already knows from the cards it really sent: the last
 * one, how many, and how many were refused and why. Nothing here sends anything.
 */
export interface PublishFacts {
  /** how many tasks have a card on the board */
  pushed: number;
  /** when the newest card was made */
  lastPushedAt: Date | null;
  /** tasks the door refused and nobody has edited since */
  refused: number;
  /** the site's own sentence for the newest refusal (it never holds a body or a name) */
  lastRefusal: string | null;
}

const ago = (d: Date, now: Date): string => {
  const min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "هلق";
  if (min < 60) return `من ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 48 ? `من ${h} ساعة` : `من ${Math.round(h / 24)} يوم`;
};

/** One line for the end of the test's answer. */
export function publishLine(f: PublishFacts | null, now: Date): string {
  const tail = "هالفحص قراءة بس: ما بيعمل كرت ولا بيبعت شي.";
  if (!f) return `النشر (إنشاء كروت المهام): ما قدرنا نقرا سجل الكروت. ${tail}`;
  if (!f.pushed && !f.refused) return `النشر (إنشاء كروت المهام): ما انبعت ولا كرت لسا — أول كرت بيطلع لما تنعمل مهمة لشخص. ${tail}`;
  const parts = [f.pushed ? `${f.pushed} كرت انبعتوا${f.lastPushedAt ? `، آخر واحد ${ago(f.lastPushedAt, now)}` : ""}` : "ولا كرت انبعت"];
  if (f.refused) parts.push(`${f.refused} انرفضوا${f.lastRefusal ? ` (${f.lastRefusal.slice(0, 120)})` : ""}`);
  return `النشر (إنشاء كروت المهام): ${parts.join(" · ")}. ${tail}`;
}

// ───────────────────────────── the comment a run leaves on its task's card (T9 · D168) ─────────────────────────────

export interface RunForComment {
  status: string;
  /** the run's one-line result (the agent's own words) */
  summary: string | null;
  finishedAt: Date | null;
}

const WORD: Record<string, string> = { ok: "خلصت", failed: "فشلت", lost: "انقطعت", missed: "فاتت" };

const hhmm = (d: Date): string => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

/**
 * The words on the card after a run: what happened and when, and the run's own one line. Short (the door takes a short text), no link, no name, no number of money. A line that carries private data is dropped and the card still
 * says what happened. Null for a run that is not over.
 */
export function runComment(run: RunForComment, isPrivate: (text: string) => boolean): string | null {
  const word = WORD[run.status];
  if (!word) return null;
  const at = run.finishedAt ? ` ${hhmm(run.finishedAt)}` : "";
  const line = run.summary?.trim();
  const tail = line && !isPrivate(line) ? `: ${line.length > 240 ? `${line.slice(0, 239).trimEnd()}…` : line}` : "";
  return `${run.status === "ok" ? "✅" : "⚠️"} ${word}${at}${tail}`.slice(0, 400);
}

/** How long the site waits before it asks the door for comments again, after the door said it has none. */
export const COMMENT_RETRY_MS = 6 * 3_600_000;

/** What the status line says when the door refused a card move or a comment: a 403 is the old key (made before the comment point, or without the right to comment and move); anything else is the code it gave, or the status. */
export const STALE_KEY_WORDS = "المفتاح قديم — اعمل مفتاح جديد من توكنات الأنظمة";
export const doorProblemWords = (status: number, code?: string): string => (status === 403 ? STALE_KEY_WORDS : (code ?? String(status)));
/** A comment whose answer was lost (a server error, or no answer) is marked so; the next round reads the card's activity before it writes again. */
export const RETRY_MARK = "retry:";
/** Did the card's activity (`GET /api/v1/tasks/{id}/activity`) record a comment at or after `since`? */
export function commentSeenSince(list: readonly unknown[], since: number): boolean {
  return list.some((x) => {
    const e = x as { event?: unknown; at?: unknown } | null;
    return !!e && e.event === "task.commented" && typeof e.at === "string" && Date.parse(e.at) >= since - 60_000;
  });
}
