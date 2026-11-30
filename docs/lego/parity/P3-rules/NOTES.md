# P3-rules — القواعد والأهداف مثل الموك أب

## What is here
- `/rules` renders `LegoRulesScreen` (mockup `vRules` + `ruleH`) over the site's sentence rules (`listSentenceRules`), then `GoalStrip` (mockup `goalH`, the section «أهدافنا»), then the old cards (caps, currency, levels, campaign rules, standing orders) unchanged under «السقوف والأحكام والأوامر».
- `mapRules` / `mapGoals` in `src/lego/adapter-rules.ts` (pure). Added fields are optional on the mockup's shapes (`SegX`, `RuleX`, `GoalRow`: `src/lego/rules/model.ts`), so `types.ts` is untouched.
- Motion is the real run log: `GET /api/rules/catches` every 5 s while visible (react-query + `callJson`), `freshCatches` plays each catch once → `.caught` on the card, the `.grab` chip with the real message, the counter rolls (today's real count, «—» when unknown), the `#rlive` ticker shows the real message. Scan sweep = `.scanw` on every active rule. Rule icons = `<span class="pc-ic"><AxIcon n on/></span>`.
- Every write goes through the endpoints that already existed (`/api/rules/sentences`, `/api/goals`); the server keeps every check (sound sentence, customer data, conflicts named).

## Capabilities of the old screen → where they live now
| Before | Now |
|---|---|
| add a rule | «قاعدة جديدة» → kind sheet → draft sheet (words as chips, the conflict / soundness message, «احفظ القاعدة») |
| change a word | tap the chip → list sheet (own word where allowed) · time window sheet · number-test sheet · percent · person |
| «وإذا انكسرت» / scope | selected card: the two chips → pick sheets |
| on / off · copy · delete + «تراجع» | the switch on the card · «نسخة» (arrives OFF) · «احذفها» + toast «تراجع» |
| goals: new / change words / switch / delete | «هدف» (what → how often → how many) · the chips · the pencil (name, unit of a counter, switch, delete with a confirm) |
| «كيف نوصل؟» | `/propose` → sheet → «وافق وضيفهم للمهام» → `/plan` |

## Differences from the mockup (honest)
- Example lines of «أي نوع قاعدة؟» are adapted where the site's sentence cannot say the mockup's (30 يوم → شهر; «الأفكار» → «كل رسالة»; the limit has no «أوقف المجموعة»). «وإذا انكسرت» is the site's closed list (no free text), «كمّل من المصادر العربية» is «كمّل من غيره».
- A new rule is saved from a draft sheet (the site refuses an unsound sentence; the mockup creates one at once). Free-word chips start «…».
- A rule with no stored «وإذا انكسرت» shows «—» (the site has a per-kind fallback; the screen does not pretend one).
- The goal chips offer the site's own lists (numbers, products, tasks), not the mockup's sample words. A counter goal's «على» chip is not editable (counters have no products).
- «تعديل» (pencil) is added to the goal card: the mockup has no way to rename, switch off or delete a goal.
- Seen while testing: the old shell's bottom bar (z-index 30) covers the lower part of `#sheet` until the shell lane lands (the lead says the new LegoSheet carries inline z-index 40/41/42).

## Screenshots (390×844, ×2, light + dark) — site vs mockup
`site-*` vs `mockup-*`: rules · selected card · chip sheet · new-rule kinds · goals · (site) new-rule draft. Dev data: a private database with 8 real sentence rules, 2 goals and a real `run.rule_breach` row.
