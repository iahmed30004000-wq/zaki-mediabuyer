/**
 * THE ADAPTER BARREL (owned by the lead only). The site's database / view models → the mockup's data shape (src/lego/types.ts). Each lane fills ONE file of it:
 *  - `mapOffice`            · src/lego/adapter-office.ts   · lane P3-office
 *  - `mapTasks`             · src/lego/adapter-tasks.ts    · lane P3-tasks
 *  - `mapRules`, `mapGoals` · src/lego/adapter-rules.ts    · lane P3-rules
 *  - `mapShared`            · src/lego/adapter-shared.ts   · lane P3-sheets-motion
 * Every function is PURE (rows in, mockup shape out); loaders (database reads) stay in the routes / src/server. Signatures are the contract; a lane that needs another input asks the lead («طلب ملف مشترك»).
 */
export { mapOffice, type OfficeAdapterInput } from "./adapter-office";
export { mapTasks, type TasksAdapterInput } from "./adapter-tasks";
export { mapRules, mapGoals, type RulesAdapterInput, type GoalsAdapterInput } from "./adapter-rules";
export { mapShared, type SharedAdapterInput } from "./adapter-shared";
