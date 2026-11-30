/**
 * THE REPLIES ADAPTER (spec 9.3, D124) — read only. The replies system is a Chatwoot install: GET calls with the access token of one Chatwoot user in the
 * `api_access_token` header. What is read and kept is counts and seconds: how many open conversations nobody holds, how long the first answer and the next
 * answers take (last hour · last 24 hours), for the account and for each inbox. Never a conversation, a name, a phone or a message: every field not asked for
 * is dropped while parsing, and of an inbox only its number and its title are taken.
 *
 * The response times need a Chatwoot «Administrator»: for anyone else the reports answer 401 while the waiting count still answers. That reading says so
 * (`timesRefused`) instead of showing a zero.
 */
import { z } from "zod";
import type { CapacityReading, CapacityWindow, InboxCapacity } from "@/core/replies";

const T = 30_000;
/** the most inboxes read in one tick: each costs three calls */
const MAX_INBOXES = 20;

const Count = z.number().int().nonnegative();
const Counts = z.object({ unassigned_count: Count, all_count: Count });
/** Chatwoot wraps the counts in `meta`; a bare object is read too */
export const ChatwootMeta = z.union([z.object({ meta: Counts }).transform((x) => x.meta), Counts]);

/** a duration in seconds as a number or a numeric string; absent, empty or null = nothing measured */
const Seconds = z.union([z.number(), z.string()]).nullable().optional();
export const ChatwootSummary = z.object({ conversations_count: Count, incoming_messages_count: Count.optional(), avg_first_response_time: Seconds, reply_time: Seconds });
export const ChatwootInboxes = z.object({ payload: z.array(z.object({ id: z.number().int().positive(), name: z.string() })) });

export interface RepliesOptions {
  baseUrl: string;
  token: string;
  /** the number after /accounts/ in a Chatwoot address */
  accountId: string;
  fetch?: typeof fetch;
}

export class RepliesError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`Replies ${path} answered ${status}`);
  }
}

/** The shape the status words and the connection row read: «answered 401». The path never carries the token. */
export function repliesFromEnv(fetchImpl?: typeof fetch): RepliesOptions | null {
  const baseUrl = process.env.REPLIES_BASE_URL?.trim();
  const token = process.env.REPLIES_TOKEN?.trim();
  const accountId = process.env.REPLIES_ACCOUNT_ID?.trim() || "1";
  return baseUrl && token ? { baseUrl, token, accountId, fetch: fetchImpl } : null;
}

async function get<S extends z.ZodTypeAny>(o: RepliesOptions, path: string, shape: S): Promise<z.output<S>> {
  if (!/^\d{1,10}$/.test(o.accountId)) throw new Error("رقم حساب نظام الردود لازم يكون رقم (الافتراضي 1)");
  const res = await (o.fetch ?? fetch)(`${o.baseUrl.replace(/\/+$/, "")}${path}`, {
    headers: { api_access_token: o.token, accept: "application/json" },
    // the token is a header of our own: a redirect must not carry it to another host
    redirect: "error",
    signal: AbortSignal.timeout(T),
  });
  if (!res.ok) throw new RepliesError(res.status, path.split("?")[0]!);
  return shape.parse(await res.json()) as z.output<S>;
}

/** The waiting count alone — the one call «اختبر الربط» makes. */
export async function readWaiting(o: RepliesOptions, inboxId?: number): Promise<number> {
  const m = await get(o, `/api/v1/accounts/${o.accountId}/conversations/meta?status=open${inboxId ? `&inbox_id=${inboxId}` : ""}`, ChatwootMeta);
  return m.unassigned_count;
}

/** Seconds → minutes with one decimal. Nothing measured (null, empty, 0) stays null: never a zero that reads «answered at once». */
export function minutesOf(seconds: number | string | null | undefined): number | null {
  const n = typeof seconds === "string" ? Number(seconds.trim() || NaN) : (seconds ?? NaN);
  return Number.isFinite(n) && n > 0 ? Math.round(n / 6) / 10 : null;
}

async function readWindow(o: RepliesOptions, hours: number, now: Date, inboxId?: number): Promise<CapacityWindow> {
  const until = Math.floor(now.getTime() / 1000);
  const q = `type=${inboxId ? `inbox&id=${inboxId}` : "account"}&since=${until - hours * 3600}&until=${until}`;
  const s = await get(o, `/api/v2/accounts/${o.accountId}/reports/summary?${q}`, ChatwootSummary);
  return { firstResponseMin: minutesOf(s.avg_first_response_time), replyMin: minutesOf(s.reply_time), conversations: s.conversations_count, incoming: s.incoming_messages_count ?? null };
}

/** An inbox title that looks like a phone number is not kept: the inbox is called by its number. */
export const inboxTitle = (id: number, name: string): string => (/\d{6,}/.test(name.replace(/[\s()+-]/g, "")) || !name.trim() ? `صندوق ${id}` : name.trim().slice(0, 60));

export async function readCapacity(o: RepliesOptions, now = new Date()): Promise<CapacityReading> {
  const unanswered = await readWaiting(o);
  // a user in no inbox is answered «0 waiting»: that is not seeing the inboxes, and must not read as a calm day
  const list = (await get(o, `/api/v1/accounts/${o.accountId}/inboxes`, ChatwootInboxes)).payload;
  if (!list.length) throw new Error("مستخدم نظام الردود مش مضاف لأي صندوق — ما منقدر نشوف المنتظرين");

  let hour: CapacityWindow | null = null;
  let day: CapacityWindow | null = null;
  let timesRefused = false;
  try {
    hour = await readWindow(o, 1, now);
    day = await readWindow(o, 24, now);
  } catch (e) {
    // the waiting count answered with this token, so a 401/403 here is about the reports only
    if (!(e instanceof RepliesError && (e.status === 401 || e.status === 403))) throw e;
    timesRefused = true;
  }

  const inboxes: InboxCapacity[] = [];
  for (const i of list.slice(0, MAX_INBOXES)) {
    // one inbox that does not answer leaves its numbers empty; the account's reading stands
    const waiting = await readWaiting(o, i.id).catch(() => null);
    const h = timesRefused ? null : await readWindow(o, 1, now, i.id).catch(() => null);
    const d = timesRefused ? null : await readWindow(o, 24, now, i.id).catch(() => null);
    inboxes.push({ id: i.id, name: inboxTitle(i.id, i.name), unanswered: waiting, hour: h, day: d });
  }

  return {
    unanswered,
    // the last hour says how it is now; with nothing measured in it, the last day does
    firstResponseMin: hour?.firstResponseMin ?? day?.firstResponseMin ?? null,
    replyMin: hour?.replyMin ?? day?.replyMin ?? null,
    hour,
    day,
    inboxes,
    timesRefused,
    at: now,
  };
}
