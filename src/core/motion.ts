/**
 * MOTION · Phase 0 — THE CONTRACT OF THE MOTION LANES (W4): what a card, a piece or a rule can be doing, in one vocabulary. Every animation reflects a real state (a live run, a failed step, a rule that stopped something); the idle states are the calm ones.
 * Owned by Phase 0 only.
 */
export type PieceMotion = "idle" | "running" | "done" | "failed";
/** The card of a task: `caught` = a rule stopped something in this run; `lap` = the run just finished. */
export type CardMotion = "idle" | "running" | "failed" | "lap";
/** A rule that really blocked something in a run: shown with its real message, once, by `id`. */
export interface RuleCatch {
  id: string;
  /** the id of the sentence rule */
  rule: string;
  message: string;
  at: string;
}
/** The body of `GET /api/rules/catches` (lane W4-rules-motion): the last catches, newest first. */
export interface RuleCatchesAnswer {
  ok: true;
  catches: RuleCatch[];
}
