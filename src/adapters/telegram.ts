/**
 * Telegram (spec 9.6) — outbound in Phase 1: reports and alerts to the owner's chat. The bot only ever talks to
 * the allowed chat ids. The token is part of Telegram's URL by design, so this module never logs a URL or an error
 * body that could carry it. «اوقف» from Telegram arrives in Phase 2; money is NEVER approved from here.
 */
import { scrubDescription } from "@/core/telegram-errors";

export interface TelegramOptions {
  token: string;
  chatId: string;
  /** T9 · D168: the topic (message_thread_id) of a forum group the message goes to; left out, it goes to the chat itself */
  threadId?: number;
  /** D237: the message this one answers (Bot API `reply_parameters.message_id`; a message that is gone does not stop the send) */
  replyTo?: number;
  fetch?: typeof fetch;
}

export function telegramFromEnv(): TelegramOptions | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_OWNER_CHAT_ID?.trim();
  return token && chatId ? { token, chatId } : null;
}

/** Telegram's limit is 4096 characters: long reports go in parts, split on line breaks. */
export function splitMessage(text: string, max = 4000): string[] {
  const parts: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + "\n" + line).length > max && cur) {
      parts.push(cur);
      cur = line;
    } else cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) parts.push(cur);
  return parts;
}

/** A failed call: the message says only the status (as before); the fields carry Telegram's own words, scrubbed of the key, for the screen that explains why a message did not go. */
export class TelegramError extends Error {
  constructor(
    public status: number,
    public description?: string,
    public retryAfter?: number,
  ) {
    super(status ? `Telegram answered ${status}` : `Telegram unreachable${description ? ` (${description})` : ""}`);
  }
}

/** D238: the id Telegram gave the (first part of the) message — what a link to it is built from. Null when Telegram did not say. */
export interface TelegramSent {
  messageId: number | null;
}

export async function sendTelegram(o: TelegramOptions, text: string): Promise<TelegramSent> {
  const parts = splitMessage(text);
  const first = parts[0];
  let messageId: number | null = null;
  for (const part of parts) {
    let res: Response;
    try {
      res = await (o.fetch ?? fetch)(`https://api.telegram.org/bot${o.token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: o.chatId,
          ...(o.threadId !== undefined ? { message_thread_id: o.threadId } : {}),
          // only the first part answers the message
          ...(o.replyTo !== undefined && part === first ? { reply_parameters: { message_id: o.replyTo, allow_sending_without_reply: true } } : {}),
          text: part,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      // never reached Telegram (DNS, refused, timed out): the name of the failure is the reason; the address (which holds the key) is not in it
      const err = e as { name?: string; cause?: { code?: string } } | null;
      throw new TelegramError(0, err?.cause?.code ?? err?.name ?? "network");
    }
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { description?: unknown; parameters?: { retry_after?: unknown } } | null;
      const description = typeof j?.description === "string" ? scrubDescription(j.description, [o.token]) : undefined;
      const wait = typeof j?.parameters?.retry_after === "number" ? j.parameters.retry_after : undefined;
      throw new TelegramError(res.status, description, wait);
    }
    if (part === first && messageId === null) {
      const j = (await res.json().catch(() => null)) as { result?: { message_id?: unknown } } | null;
      const id = j?.result?.message_id;
      messageId = typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
    }
  }
  return { messageId };
}

export interface WebhookInfo {
  url: string;
  pending: number;
  /** Telegram's own words about its last failed delivery (never carries the token) */
  lastError: string | null;
}

/** Registers where Telegram sends what people write to the bot, with the secret it must send back. Says only yes or no. */
export async function registerWebhook(o: Pick<TelegramOptions, "token" | "fetch">, url: string, secret: string, allowedUpdates: readonly string[] = ["message"]): Promise<void> {
  const res = await (o.fetch ?? fetch)(`https://api.telegram.org/bot${o.token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, secret_token: secret, allowed_updates: allowedUpdates, drop_pending_updates: false }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
}

/** Where Telegram sends it now — to check that the registration took. */
export async function webhookInfo(o: Pick<TelegramOptions, "token" | "fetch">): Promise<WebhookInfo> {
  const res = await (o.fetch ?? fetch)(`https://api.telegram.org/bot${o.token}/getWebhookInfo`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
  const j = (await res.json()) as { result?: { url?: string; pending_update_count?: number; last_error_message?: string } };
  return { url: j.result?.url ?? "", pending: j.result?.pending_update_count ?? 0, lastError: j.result?.last_error_message?.slice(0, 160) ?? null };
}

/** The chats the bot may talk to: the owner's and the ones he listed (`TELEGRAM_ALLOWED_CHAT_IDS`). */
export function allowedChats(env: Record<string, string | undefined> = process.env): Set<string> {
  return new Set([env.TELEGRAM_OWNER_CHAT_ID, ...(env.TELEGRAM_ALLOWED_CHAT_IDS ?? "").split(",")].map((x) => x?.trim()).filter((x): x is string => !!x));
}

/** D237: who a bot is (`getMe`) — the name the screen shows after «جرّب». Never throws a message that carries the key. */
export async function getMe(o: Pick<TelegramOptions, "token" | "fetch">): Promise<{ username: string | null; name: string | null }> {
  let res: Response;
  try {
    res = await (o.fetch ?? fetch)(`https://api.telegram.org/bot${o.token}/getMe`, { signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    const err = e as { name?: string; cause?: { code?: string } } | null;
    throw new TelegramError(0, err?.cause?.code ?? err?.name ?? "network");
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { description?: unknown } | null;
    throw new TelegramError(res.status, typeof j?.description === "string" ? scrubDescription(j.description, [o.token]) : undefined);
  }
  const j = (await res.json().catch(() => null)) as { result?: { username?: unknown; first_name?: unknown } } | null;
  return { username: typeof j?.result?.username === "string" ? j.result.username : null, name: typeof j?.result?.first_name === "string" ? j.result.first_name : null };
}
