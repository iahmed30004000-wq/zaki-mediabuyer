# GAPS — what the site cannot run by itself yet (written in L10 for the planner)

The site runs by itself: **نبّهني · احسب · قارن · شيل المكرر (مقابل السجل / آخر 30 يوم) · اختار أقوى · عدّ لكل · وزّع (بالتساوي / بالدور) · سمّي ورقّم** (`src/server/piece-adapters.ts`). Everything else is handed over to its agent or person with the instruction, the result before it and the rules, and the run continues when they finish (D94).

## Pieces that wait for a system adapter (one system per PR)
Each needs a connection the owner makes in «الإعدادات ← الربط»; the site has none of these as a piece adapter yet.

| piece | needs | note |
|---|---|---|
| اقرا / دوّر / راقب من الشيت | Google Sheets reads | rows come back as items (≤200, short fields) |
| راقب مجلد | Google Drive watching | a name and a day per file; never the content |
| اقرا الطلبات | the orders system reads | counts and totals only; no name, phone or address ever leaves it |
| انشر / ابعت رسالة (تيليجرام) | Telegram posting as a piece | the sender exists (notices); a piece adapter needs the target chat chosen by the owner |
| انشر / كارد بالـWorkspace | Workspace posting and cards | the site's own Workspace sync exists; posting needs its endpoint |
| نداء عنوان ويب / n8n | a web address, n8n | already run as steps (old executors); as pieces they need a piece → target mapping |
| شيل المكرر مقابل الشيت / البنك | Sheets / the content bank | needs the system's rows |

## Pieces that need a decision, not an adapter
- **خلّي بس اللي {شرط}** on items: the condition grammar knows numbers of the site, not fields of an item. Needs a decision on the item-condition words.
- **وزّع حسب الأداء**: needs the doers' own performance numbers.
- **قارن مع مرجع القواعد**: needs the owner's rule numbers wired to each metric.
- **Event triggers («لما …», «لما هدف يتأخر»)**: the clock is the only trigger the site runs for pieces.

## Other Zaki systems
No endpoint was found missing in another Zaki repo and none was touched: L10 needed only this site's own data.
