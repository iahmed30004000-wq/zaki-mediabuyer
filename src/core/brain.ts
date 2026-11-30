/**
 * «العقل» (audit A16, D131) — pure. Which model thinks for a task, and what a short question to Claude through its paid interface may cost. Three levels:
 * the owner's own server (the default), the same with one short judgement from Claude when a run needs it, and the owner's Claude subscription (the whole
 * task goes to the Claude executor). A call is made only under a monthly limit the owner wrote: no limit, no call.
 */
import { costUsd } from "./assistant";

export const BRAINS = ["server", "claude_api", "claude_sub"] as const;
export type Brain = (typeof BRAINS)[number];

export const BRAIN_AR: Record<Brain, string> = {
  server: "سيرفري (DeepSeek)",
  claude_api: "سيرفري، ومعه حكم قصير من Claude (بكلفة)",
  claude_sub: "Claude باشتراكك",
};

/** The brain a task works with, or null when its executor has its own (Muse, Hermes, n8n, a person). */
export function brainOf(wf: { assigneeKey: string | null; brain?: string | null }): Brain | null {
  if (wf.assigneeKey?.startsWith("claude")) return "claude_sub";
  if (wf.assigneeKey !== "site") return null;
  return wf.brain === "claude_api" ? "claude_api" : "server";
}

export const ASK_MODEL = "claude-sonnet-5-5";
export const ASK_MAX_TOKENS = 700;
export const ASK_PER_RUN = 3;

/** The dearest one question can be: every character of it counted as a token (and the instructions), and a full answer. */
export const askWorstUsd = (chars: number): number => costUsd(ASK_MODEL, { input: chars + 400, output: ASK_MAX_TOKENS, cacheRead: 0, cacheWrite: 0 });

/** May a call that costs at most `worst` be made this month? */
export function underCap(spent: number, worst: number, cap: number): "ok" | "off" | "full" {
  if (!(cap > 0)) return "off";
  return spent + worst > cap ? "full" : "ok";
}

/** A cost in a table: «—» when nothing was paid or the price is not known. */
export const costText = (usd: number | null | undefined): string => (!usd ? "—" : usd < 0.01 ? "أقل من 0.01$" : `${usd.toFixed(2)}$`);
