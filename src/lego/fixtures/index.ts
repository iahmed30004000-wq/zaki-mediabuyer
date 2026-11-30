/** DEV-ONLY: the parity harness' data (the mockup's own seed). Only `src/app/(app)/dev/parity/**` may import this folder (tests/parity-harness.test.ts). */
export { FIXTURE_DECISIONS, FIXTURE_OFFICE, FIXTURE_WORLD } from "./office";
export { FIXTURE_CATCHES_TODAY, FIXTURE_GOALS, FIXTURE_JOBS, FIXTURE_RULES } from "./rules";
export { PARITY_NOW, parityNow } from "./time";
export { OFFICE_STEPS, RULES_STEPS, officeWorldAt, rulesCatchesAt } from "./live";
export { FIXTURE_ACTORS, FIXTURE_TASK_SEED, TASK_STEPS, VIDEO_TASK, fixtureTasks, videoCardAt, whoOf, type CardState } from "./tasks";
export { BUILDER_JOB, BUILDER_NAME, builderCatalog, builderGraph, builderInput, builderRules } from "./builder";
export { VIEWS_NOW, fixtureTasksViews, viewsInput } from "./tasks-views";
