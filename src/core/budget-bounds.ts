/**
 * The bounds of a daily budget a person types (D349/D356) — ONE place, read by the server (`proposeBudget`) and by the preview on the card, so the screen never shows and asks to confirm a number the server refuses. Technical bounds against a slipped finger: at least a dollar,
 * at most 100,000$, and at most double in one step (more is done in steps, like the ladder). The account's own caps and the safety rules judge the rest when the change is simulated.
 */
export const MIN_TYPED_BUDGET = 1;
export const MAX_TYPED_BUDGET = 100_000;
export const MAX_TYPED_RATIO = 2;

/** true when `after` is a budget the server accepts from `before` (a raise or a cut) */
export const budgetStepAllowed = (before: number, after: number): boolean => Number.isFinite(after) && after >= MIN_TYPED_BUDGET && after <= MAX_TYPED_BUDGET && after <= before * MAX_TYPED_RATIO && after !== before;
