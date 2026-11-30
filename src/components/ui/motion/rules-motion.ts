import type { RuleCatch } from "@/core/motion";
import { FRESH_MS } from "@/core/rule-catches";
import "./rules-motion.css";

/**
 * LANE W4-rules-motion — which rules have just caught something (from the real run log): the catches of the last 12 seconds that have not played yet, oldest first (so the ticker ends on the newest).
 * `played` is the set of catch ids the screen has already played: a catch plays once. Pure.
 * Owned paths: this file, `rules-motion.css`, `src/core/rule-catches.ts`, `src/server/rule-catches.ts`, `src/app/api/rules/catches/**`, `src/components/settings/sentence-rules.tsx`, `tests/rule-catches.test.ts`.
 */
export const freshCatches = (all: readonly RuleCatch[], nowMs: number, played: ReadonlySet<string> = new Set()): RuleCatch[] =>
  all
    .filter((c) => {
      const at = Date.parse(c.at);
      return Number.isFinite(at) && nowMs - at <= FRESH_MS && at - nowMs <= FRESH_MS && !played.has(c.id);
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
