/**
 * What a role may read on the page of ONE run (v6 · P3): the same rules as the results screen (`getReport`) — the report, the numbers, the links and the summary
 * belong to the area of the job (`ads.view` or `ops.view`), the money numbers to `money.view` — and the decisions that wait on its steps belong to the inbox
 * (`inbox.view`, and only the areas the role's inbox holds). A role of null is a job or a test (it reads the real values), exactly as `viewerRole` says.
 */
import { isMoneyKey, moneyFact, redactMoneyText } from "./redact-money";
import type { ResultCard } from "./result-cards";
import { can, inboxDomainsOf, type RoleKey } from "./roles";

/** May this role read the result (report · numbers · links · summary) of a run of a job in this domain? */
export const canReadRunResult = (role: RoleKey | null, domain: string): boolean => !role || can(role, domain === "ops" ? "ops.view" : "ads.view");

/** The metrics of a run as this role may see them: no money keys without `money.view`. */
export function runMetricsFor(role: RoleKey | null, metrics: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!metrics || !role || can(role, "money.view")) return metrics;
  return Object.fromEntries(Object.entries(metrics).filter(([label]) => !isMoneyKey(label)));
}

/** May this role see a decision of this inbox area? Only when its inbox holds that area. */
export const canSeeRunApproval = (role: RoleKey | null, domain: "ads" | "ops" | "work"): boolean => !role || inboxDomainsOf(role).includes(domain);

/** The free text of a run (summary, report, an artifact's note) for this role: without `money.view` the sentences that hold a spend, a cost, a profit or a price figure are left out. Null role = a job or a test: unchanged. */
export function runTextFor(role: RoleKey | null, text: string | null): string | null {
  if (text === null || !role || can(role, "money.view")) return text;
  return redactMoneyText(text);
}

/** The cards of a run for this role: the same rule on the title, the warning, the details and the facts (a money fact keeps its label and loses its value: «—»). */
export function cardsFor(role: RoleKey | null, cards: ResultCard[]): ResultCard[] {
  if (!role || can(role, "money.view")) return cards;
  return cards.map((c) => ({
    ...c,
    title: redactMoneyText(c.title) ?? "—",
    warn: redactMoneyText(c.warn),
    details: redactMoneyText(c.details),
    changed: redactMoneyText(c.changed),
    facts: c.facts.map((f) => ({ ...(moneyFact(f.label, f.value) ? { ...f, value: null } : f), label: redactMoneyText(f.label) ?? "—", source: redactMoneyText(f.source) })),
  }));
}

/**
 * The steps of a run for this role: the note, the proof and the error of a step are free text from the executor — the same rule as the summary. A step's lamp reads whether it HAS a note or a proof
 * (`isConfirmed`, `isNoProof`), so a text that is all money does not become empty: it becomes «—», and a done step stays done.
 */
export function nodeStatesFor<T>(role: RoleKey | null, states: T): T {
  if (!role || can(role, "money.view") || !states || typeof states !== "object") return states;
  const out: Record<string, unknown> = {};
  for (const [id, st] of Object.entries(states as Record<string, unknown>)) {
    if (!st || typeof st !== "object") {
      out[id] = st;
      continue;
    }
    const step: Record<string, unknown> = { ...(st as Record<string, unknown>) };
    for (const k of ["note", "proof", "error"]) {
      const v = step[k];
      if (typeof v === "string" && v.trim()) step[k] = redactMoneyText(v) ?? "—";
    }
    out[id] = step;
  }
  return out as T;
}
