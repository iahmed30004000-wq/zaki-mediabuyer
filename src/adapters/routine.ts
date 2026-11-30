/** One call: «fire» the Claude routine (audit A16). It starts a session and answers at once; it does not wait for the task. The token is never logged or returned. */
import { isFireUrl, ROUTINE_BETA, ROUTINE_VERSION, readAnswer, type FireAnswer } from "@/core/routine";

export interface RoutineOptions {
  url: string;
  token: string;
  fetch?: typeof fetch;
}

export function routineFromEnv(fetchImpl?: typeof fetch): RoutineOptions | null {
  const url = process.env.CLAUDE_ROUTINE_URL?.trim();
  const token = process.env.CLAUDE_ROUTINE_TOKEN?.trim();
  return url && token ? { url, token, fetch: fetchImpl } : null;
}

export async function fireRoutine(o: RoutineOptions, text: string, attempts: number): Promise<FireAnswer> {
  if (!isFireUrl(o.url)) return { kind: "failed", status: 0, note: "عنوان المنفّذ مش عنوان Claude — انسخه من صفحة المنفّذ متل ما هو" };
  let res: Response;
  try {
    res = await (o.fetch ?? fetch)(o.url, {
      method: "POST",
      headers: { authorization: `Bearer ${o.token}`, "anthropic-version": ROUTINE_VERSION, "anthropic-beta": ROUTINE_BETA, "content-type": "application/json" },
      body: JSON.stringify({ text }),
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return readAnswer(null, null, null, attempts);
  }
  const body = res.ok ? await res.json().catch(() => null) : null;
  return readAnswer(res.status, body, res.headers.get("retry-after"), attempts);
}
