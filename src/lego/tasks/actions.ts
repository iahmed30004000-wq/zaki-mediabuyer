/**
 * LANE P3-tasks — the buttons of a task, through the EXISTING endpoints (`callJson`, src/lib/call.ts): the switch (PATCH `/api/workflow/:key`) and «شغّلها هلق» (POST `/api/workflow/:key/run`). Same words as the old page said.
 * Each returns what to tell the owner (a toast) and whether the screen should read the page again.
 */
import { waitingText } from "@/core/handoff";
import { callJson } from "@/lib/call";

export interface Outcome {
  ok: boolean;
  message: string;
  refresh: boolean;
}

interface Answer {
  ok?: boolean;
  demo?: boolean;
  created?: boolean;
  since?: string;
  site?: boolean;
  status?: "ok" | "failed";
  summary?: string;
}

const DEMO: Outcome = { ok: true, message: "بالوضع التجريبي ما تغيّر شي", refresh: false };

export async function setEnabled(jobKey: string, on: boolean): Promise<Outcome> {
  const r = await callJson<Answer>(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body: { enabled: on } });
  if (!r.ok) return { ok: false, message: r.error ?? "صار خطأ", refresh: false };
  if (r.data?.demo) return DEMO;
  return { ok: true, message: on ? "رجعت تشتغل" : "توقّفت مؤقتاً", refresh: true };
}

export async function runNow(jobKey: string): Promise<Outcome> {
  const r = await callJson<Answer>(`/api/workflow/${encodeURIComponent(jobKey)}/run`, { method: "POST" });
  if (!r.ok) return { ok: false, message: r.error ?? "صار خطأ", refresh: false };
  if (r.data?.demo) return DEMO;
  if (r.data?.site) return { ok: r.data.status !== "failed", message: r.data.status === "failed" ? `اشتغلت من الموقع ووقفت: ${r.data.summary ?? ""}`.trim() : `اشتغلت من الموقع ${r.data.summary ?? ""}`.trim(), refresh: true };
  const since = r.data?.created === false && r.data.since ? Math.max(0, Math.round((Date.now() - Date.parse(r.data.since)) / 60_000)) : null;
  return { ok: true, message: since !== null ? `مطلوبة ${waitingText(since)} — لسا ما حدا استلمها` : "انطلبت — بتشتغل بأقرب فرصة", refresh: true };
}

interface Wf {
  ok?: boolean;
  demo?: boolean;
  workflow?: { key: string };
}

/** One PATCH of `/api/workflow/:key` (a name, a start, the archive, a new drawing with `baseVersion`): what to tell the owner, and the key when the answer carries one. */
export async function patchJob(jobKey: string, body: Record<string, unknown>, done: string): Promise<Outcome & { status?: number; /** the time lands on another task of the same doer: nothing was saved, the same save again (`overlapOk`) goes through */ overlap?: boolean }> {
  const r = await callJson<Wf & { overlap?: string[] }>(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body });
  // v7 · 4-B: told before the save, not a clash with somebody else's edit
  if (!r.ok && r.status === 409 && r.data?.overlap) return { ok: false, message: r.error ?? "هالموعد فوق موعد تاني", refresh: false, status: 409, overlap: true };
  if (!r.ok) return { ok: false, message: r.status === 409 ? "حدا عدّلها قبلك — حدّث الصفحة" : (r.error ?? "صار خطأ"), refresh: false, status: r.status };
  if (r.data?.demo) return { ...DEMO, ok: false };
  return { ok: true, message: done, refresh: true };
}

export async function copyJob(jobKey: string, name: string): Promise<Outcome & { key?: string }> {
  const r = await callJson<Wf>("/api/workflow", { method: "POST", body: { name: `${name} (نسخة)`.slice(0, 120), copy_of: jobKey } });
  if (!r.ok) return { ok: false, message: r.error ?? "صار خطأ", refresh: false };
  if (r.data?.demo) return { ...DEMO, ok: false };
  return { ok: true, message: "هاي النسخة، عدّل عليها", refresh: true, ...(r.data?.workflow?.key ? { key: r.data.workflow.key } : {}) };
}

export async function deleteJob(jobKey: string): Promise<Outcome> {
  const r = await callJson<Wf>(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "DELETE" });
  if (!r.ok) return { ok: false, message: r.error ?? "صار خطأ", refresh: false };
  if (r.data?.demo) return { ...DEMO, ok: false };
  return { ok: true, message: "انحذفت المهمة", refresh: true };
}

/** A run's own buttons (retry · skip · cancel · dismiss): the same routes the run's page uses. */
export async function runAction(jobKey: string, runId: string, key: "retry" | "skip" | "cancel" | "close" | "dismiss"): Promise<Outcome> {
  const r = await callJson<Answer>(`/api/jobs/${encodeURIComponent(jobKey)}/runs/${encodeURIComponent(runId)}/${key}`, { method: "POST", body: {} });
  if (!r.ok) return { ok: false, message: r.error ?? "صار خطأ", refresh: false };
  if (r.data?.demo) return DEMO;
  const words = { retry: "رجعت للدور — بتكمّل من الخطوة اللي وقفت", skip: "انتخطت الخطوة — بتكمّل من اللي بعدها", cancel: "ألغيت التشغيل", close: "سكّرت التشغيل", dismiss: "تجاهلتها" } as const;
  return { ok: true, message: words[key], refresh: true };
}
