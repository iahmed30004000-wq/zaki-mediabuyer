import { isConfirmed } from "@/core/run-state";
import type { NodeStates } from "@/core/workflow-pure";

/**
 * D214 · THE PROOF RULE, said once and sent to every runner by the site (the prompts of the runners are theirs, out of the site's reach): a step reported done must come with a proof, or it stays grey «ما وصل تأكيد» (D209).
 * The reply to `log_run` names the steps that came without one — it never refuses the record. Pure words and a pure check; the counter on `/api/health` (D212) is the other side of it.
 */
export const PROOF_RULE = "كل خطوة done لازم معها proof (رابط أو رقم أو عدد، ≤300 حرف، بلا بيانات زبون) — بلاها بتضل رمادي «ما وصل تأكيد».";

/** the line under every step of `get_jobs` */
export const STEP_PROOF_LINE = "لما تخلص: log_run node done مع proof.";

/** the reminder in the reply to a run that has just begun */
export const RUN_PROOF_REMINDER = `تذكير: ${PROOF_RULE}`;

/** The steps of THIS call that were reported done and still have neither a proof nor a note (a proof sent earlier for the same step counts: it is kept). */
export function missingProofIds(updates: readonly { id: string; status: string }[], states: NodeStates | null | undefined): string[] {
  const out: string[] = [];
  for (const u of updates) if (u.status === "done" && !isConfirmed(states?.[u.id]) && !out.includes(u.id)) out.push(u.id);
  return out;
}

/** «ابعت هالخطوات مرة تانية مع proof: s1، s3» — empty when nothing is missing. */
export const missingProofSentence = (ids: readonly string[]): string => (ids.length ? `ابعت هالخطوات مرة تانية مع proof: ${ids.join("، ")} — بلاه بتضل رمادي «ما وصل تأكيد».` : "");
