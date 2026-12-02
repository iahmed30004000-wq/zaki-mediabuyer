/**
 * THE QUIET WAY TO SAY «فاتت» (T4 · D137) — pure. One late night once sent the owner 35 separate «فاتت» messages: Claude's jobs had run but never
 * called `log_run`, and 24 jobs belonged to an agent (Muse) that had never been connected at all. Three rules came out of it:
 *
 *   1. A job is ONE of: a DRAFT (every step still says «ناقص» — nobody has defined it yet, so nothing is expected of it: no «فاتت», no alert),
 *      an UNLINKED one (its agent never got a token, or has never been heard from — nothing can be expected of it either: ONE alert about the
 *      agent, not one per slot), or a normal job.
 *   2. «ما وصل تسجيل» (no log arrived: the slot passed and the agent said nothing) is not «فشلت» (the run started and went wrong). The two are told apart
 *      — in the words and in the count.
 *   3. What is left of the alerts goes out as ONE digest at most once an hour, never one message per job and never one per slot.
 *
 * Nothing here reads a database or a clock but the `now` it is given, and nothing here sends anything.
 */
import { OWNER_WAIT_WORD } from "./owner-wait";

/** One digest an hour at most. */
export const DIGEST_EVERY_MS = 3_600_000;

/** The kinds of notice the digest swallows, and which of its two lines each one counts in. */
export const DIGEST_GROUP: Readonly<Record<string, "no_log" | "failed" | "owner">> = {
  /** T6 · D157: a run that waits on the owner's approval — never a message of its own, only a line of the digest */
  "run.owner_wait": "owner",
  "run.missed": "no_log",
  "run.failed": "failed",
  "run.lost": "failed",
};
export const isDigestKind = (kind: string | null | undefined): boolean => !!kind && kind in DIGEST_GROUP;

/** The reason kept on a notice that waits for the next digest (the bell can say so). */
export const DIGEST_WAIT = "digest_wait";
/** The Setting that remembers when the last digest went out. */
export const DIGEST_LAST_KEY = "notify.digest.last";

// ───────────────────────────── a job that nothing is expected of ─────────────────────────────

/** A step the owner has not defined yet is written «ناقص: …» (steps import, D129). */
export const isIncompleteLabel = (label: string | null | undefined): boolean => /^\s*ناقص/.test(label ?? "");

/** A DRAFT: it has steps and every one of them is «ناقص». A job with no step at all is not a draft (its agent works from its own instructions). */
export function isDraftGraph(graph: { nodes?: readonly { type?: string; label?: string | null }[] } | null | undefined): boolean {
  const steps = (graph?.nodes ?? []).filter((n) => n.type !== "trigger");
  return steps.length > 0 && steps.every((n) => isIncompleteLabel(n.label));
}

export interface AgentFacts {
  /** a token that is tied to this agent and has not been revoked */
  hasToken: boolean;
  /** the last time any tool call came in under that token */
  lastSeenAt: Date | null;
  /** how many runs this agent has ever written itself (not the ones the site wrote for it) */
  loggedRuns: number;
}

export type AgentLink = { linked: true } | { linked: false; why: "no_token" | "never_heard" };

/** Is this agent connected? It is when it has a token AND has been heard from (a tool call or a logged run). No token, or a token nobody has ever used, is «مش مربوط». */
export function agentLink(f: AgentFacts): AgentLink {
  if (f.loggedRuns > 0) return { linked: true };
  if (!f.hasToken) return { linked: false, why: "no_token" };
  return f.lastSeenAt ? { linked: true } : { linked: false, why: "never_heard" };
}

export type JobStanding = "draft" | "unlinked" | "normal";
export const UNLINKED_WORD = "الوكيل مش مربوط";
export const DRAFT_WORD = "لسا مسوّدة";

/** What the site expects of a job: nothing (a draft, or its agent is not connected) or the normal thing. A draft wins: it has nobody to blame yet. */
export function jobStanding(job: { graph?: Parameters<typeof isDraftGraph>[0]; agentLinked?: boolean }): JobStanding {
  if (isDraftGraph(job.graph)) return "draft";
  if (job.agentLinked === false) return "unlinked";
  return "normal";
}

// ───────────────────────────── the one alert about an agent that is not connected ─────────────────────────────

export interface UnlinkedNotice {
  urgency: "orange";
  kind: "agent.unlinked";
  title: string;
  body: string;
  href: string;
  /** one per agent, ever: the same key twice is one notice */
  key: string;
}

/** «Muse مش مربوط»: said once. `jobs` is how many jobs wait on it (told in the body, never in the key). */
export function unlinkedNotice(agent: { key: string; name: string }, why: "no_token" | "never_heard", jobs: number): UnlinkedNotice {
  const name = agent.name.trim() || agent.key;
  const reason = why === "no_token" ? "ما إله مفتاح بالموقع" : "عنده مفتاح بس ما حكى مع الموقع ولا مرة";
  return {
    urgency: "orange",
    kind: "agent.unlinked",
    title: `${name} مش مربوط`.slice(0, 45),
    body: `${reason}${jobs > 0 ? `، و${jobs === 1 ? "مهمة وحدة" : `${jobs} مهمة`} إلو بلا خبر` : ""}. اربطه من الإعدادات ← الربط، وهالتنبيه ما بيتكرر.`.slice(0, 200),
    href: "/settings/connections",
    key: `agent.unlinked:${agent.key}`,
  };
}

// ───────────────────────────── the hourly digest ─────────────────────────────

/** Is it time for a digest? The first one goes at once; then not before an hour has passed. */
export const digestDue = (lastAt: Date | null, now: Date): boolean => !lastAt || now.getTime() - lastAt.getTime() >= DIGEST_EVERY_MS;

export interface DigestItem {
  kind: string | null;
  /** the notice's own link: `/tasks/<key>` — it tells which job, so one job missed three times counts once */
  href: string | null;
  /** the notice's own title: «<job> فاتت 14:00» */
  title: string;
}

const VERB_TAIL = /\s+(فاتت|فشلت|انقطعت|بانتظار المالك)(\s+\d{1,2}:\d{2})?$/;
/** The job's name out of a title built by `titleOf` («<name> <verb> [hh:mm]»). */
export const jobNameOf = (title: string): string => title.replace(VERB_TAIL, "").trim() || title.trim();

export interface Digest {
  title: string;
  body: string;
  /** distinct jobs that sent no log */
  noLog: number;
  /** distinct jobs that failed */
  failed: number;
  /** distinct jobs that wait on the owner (T6 · D157) */
  owner: number;
}

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…`);

/**
 * «5 ما وصل تسجيلها · 2 فشلوا» — the two kinds apart, each counted by JOB (one job that missed three slots is one). The body names the first few jobs.
 * Title 45 characters at most (a phone's), body 200.
 */
export function buildDigest(items: readonly DigestItem[]): Digest {
  const noLog = new Map<string, number>();
  const failed = new Map<string, number>();
  const owner = new Map<string, number>();
  for (const it of items) {
    const g = it.kind ? DIGEST_GROUP[it.kind] : undefined;
    if (!g) continue;
    const id = it.href || it.title;
    const map = g === "no_log" ? noLog : g === "owner" ? owner : failed;
    map.set(id, (map.get(id) ?? 0) + 1);
  }
  // a job that failed is told as failed only: the failure is the news, the earlier «no log» was the same trouble before it was known
  for (const id of failed.keys()) {
    noLog.delete(id);
    owner.delete(id);
  }
  const name = new Map<string, string>();
  for (const it of items) name.set(it.href || it.title, jobNameOf(it.title));
  const line = (m: Map<string, number>, label: string) => {
    if (!m.size) return "";
    const names = [...m.entries()].map(([id, n]) => (n > 1 ? `${name.get(id)} (${n} مرات)` : name.get(id)!));
    const shown = names.slice(0, 4).join("، ");
    return `${label}: ${shown}${names.length > 4 ? ` و${names.length - 4} غيرها` : ""}`;
  };
  const parts: string[] = [];
  if (noLog.size) parts.push(`${noLog.size} ما وصل تسجيلها`);
  if (failed.size) parts.push(`${failed.size} ${failed.size === 1 ? "فشلت" : "فشلوا"}`);
  if (owner.size) parts.push(`${owner.size} ${OWNER_WAIT_WORD}`);
  const title = cut(parts.length ? parts.join(" · ") : "مهام بحاجة نظرة", 45);
  const body = cut([line(noLog, "ما وصل تسجيلها"), line(failed, "فشلت"), line(owner, OWNER_WAIT_WORD)].filter(Boolean).join(". ") || "افتح الموقع وشوفها.", 200);
  return { title, body, noLog: noLog.size, failed: failed.size, owner: owner.size };
}

// ───────────────────────────── the digest, as the dispatcher uses it ─────────────────────────────

export interface DigestRow extends DigestItem {
  id: string;
}

/**
 * Of the rows that are due to go out, which ones form the digest and which go the usual way. When the hour has not passed, the digestible rows wait (they stay in
 * the bell, unsent, and are counted in the next digest); the others are not touched. A digest of ONE row is sent as that row (except a run that waits on the owner: that one is only ever a line of the digest) (no «1 ما وصل تسجيلها» for a single job
 * that is already named in its own title).
 */
export function planDigest<T extends DigestRow>(rows: readonly T[], lastAt: Date | null, now: Date): { digest: T[]; wait: T[]; plain: T[]; single: T | null } {
  const mine = rows.filter((r) => isDigestKind(r.kind));
  const plain = rows.filter((r) => !isDigestKind(r.kind));
  if (!mine.length) return { digest: [], wait: [], plain, single: null };
  if (!digestDue(lastAt, now)) return { digest: [], wait: mine, plain, single: null };
  // a row that is only «بانتظار المالك» is never sent alone: it is a line of the digest, even when it is the only one (T6 · D157)
  if (mine.length === 1 && DIGEST_GROUP[mine[0]!.kind ?? ""] !== "owner") return { digest: [], wait: [], plain, single: mine[0]! };
  return { digest: mine, wait: [], plain, single: null };
}
