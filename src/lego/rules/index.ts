/**
 * Lane folder `src/lego/rules/` — the rules screen and the goals strip (docs/lego/PARITY_LANES.md · P3-rules). CONTRACT other lanes import: `GoalStrip({goals: LegoGoals})` = the whole «أهدافنا» section of the mockup
 * (scene2.js:78: the title, «هدف», and a card per goal — `goalH`). The office renders it as it is; it edits through the goals endpoints when `mapGoals` was given `canEdit`.
 */
export { GoalStrip } from "./goal-strip";
export { LegoRulesScreen } from "./rules-screen";
export * from "./model";
