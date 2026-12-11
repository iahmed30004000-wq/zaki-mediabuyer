/**
 * D238 · the link to a message the site posted on Telegram: `https://t.me/c/<chat>/<topic>/<message>`. It is built only from the three ids Telegram itself gave back when the message was sent
 * (nothing is guessed): a group id that is not a supergroup (`-100…`) has no such link, so the answer is null — and the page says «ما انبعتت على تيليجرام» rather than show a made-up address.
 */
export function telegramMessageUrl(chatId: string | null | undefined, threadId: number | null | undefined, messageId: number | null | undefined): string | null {
  const m = /^-100(\d{1,15})$/.exec(chatId ?? "");
  if (!m || typeof messageId !== "number" || !Number.isInteger(messageId) || messageId <= 0) return null;
  const topic = typeof threadId === "number" && Number.isInteger(threadId) && threadId > 0 ? `/${threadId}` : "";
  return `https://t.me/c/${m[1]}${topic}/${messageId}`;
}
