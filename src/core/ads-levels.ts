/** S4 — the names and hints of the four levels, apart from the ads model (its money math carries `decimal.js`): the level picker takes this file. `ads-model.ts` says them again. */

export const LEVEL_AR = ["مستشار", "حارس", "مكبّر محدود", "مدير"] as const;

export const LEVEL_HINT = [
  "بيقترح بس، ولا بيلمس شي.",
  "بيوقف الخاسر ويخفّض لحاله. أي زيادة صرف بموافقتك.",
  "متل الحارس، وكمان بيكبّر بخطوة 20% ضمن السقف.",
  "بيدير كل شي ضمن السقف. (مطفي لهلأ)",
] as const;
