# GAPS — what is truly left (written at the end of LEGO, for the planner)

The site runs by itself, with the owner's links: **نبّهني · احسب · قارن (مبارح / آخر 7 أيام / الأسبوع الماضي / مرجع القواعد) · شيل المكرر (السجل / آخر 30 يوم / الشيت / البنك) · اختار أقوى · عدّ · وزّع (بالتساوي / بالدور / حسب الأداء) · سمّي ورقّم · خلّي بس اللي · طابق مع**, and the systems: **Google Sheets (اقرا · سجّل) · Google Drive (راقب · احفظ) · نظام الطلبات (اقرا: عدّادات ومجاميع) · الورك سبيس (انشر: كرت) · تيليجرام (ابعت رسالة · انشر) · عنوان ويب (اقرا) · n8n (نفّذ)**. Triggers: كل يوم / أيام / كل ساعة / مرة وحدة / بكبسة / **لما** (ملف جديد، كرت منجز، رسالة بتبدأ بكلمة، مهمة خلصت، رقم عدّى حد، هدف تأخّر). A missing link shows «ناقصها ربط» and the piece goes to its fallback.

## What is not done

| what | why | what it needs |
|---|---|---|
| **حدّث الكرت** (Workspace) | the Workspace door creates a card and asks about its state; it has no edit endpoint | an endpoint in Zaki Workspace (e.g. `PATCH /api/v1/tasks/{id}`) — **not touched**, written here |
| **act** on the orders system, the ads manager, landing pages | spending, creating and deleting on Meta stay behind a ChangeSet; the orders and landing systems have no «act» door the site may call | a decision per object; Meta changes keep going through the change service |
| **read / search** of the other starter systems (WhatsApp, e-mail, store, shipping site, social search, the ad library, the reply system, the media bank…) | no connection exists for them on the site | a connection in «الإعدادات ← الربط» + an adapter each (one PR per system) |
| **publish / upload / image / voice / video** pieces | they publish or make media outside the site | a connection + the owner's approval path per system |
| **filter on a number of the site** (`set:… > n`) as a piece | the condition grammar of the item filter is about fields of items | decide whether a metric test is a «if» piece instead (it is: «كمّل بس إذا») |
| **Real-time enforcement for an agent that runs a whole task alone** | the site enforces what it can while IT drives a run (D94, D100); an agent working alone is told the rules by the handoff and `get_rules` | an agent that logs every piece through `log_run` is already refused when cut (D98); time windows for such runs are told, not enforced |
| **Drive «ملف جديد» for a folder with no link** | an object needs its own `ref` (D103) | the planner loads folders through `push_systems` |

## World pack (W1–W6)
| what | why | what it needs |
|---|---|---|
| **40 fps on a mid-range Android phone** | measured only on a software renderer (7 fps, which says nothing about a phone); `modules/perf.ts` lowers the pixel ratio and turns shadows off when frames are slow | one run on a real phone at the default zoom |
| **Rule icons Ban · UserX · OctagonX · CircleCheck · Percent · Clock** | were not in the kit's icon list; added in D112 (they now animate) | nothing |
| **Mockup icons with no twin in the kit** (broom, hand-palm, puzzle-piece, pie, hourglass, alarm) | their `.ax-*` CSS exists, but no piece uses them yet | a piece that uses the icon, then one line in `src/core/icon-motion.ts` |
| **Step icons in the vertical rope for runs saved without a piece** | only steps with a piece have an icon | nothing — plain lamps stay |
| **A kit `FilePicker` and `Logo` tile** | the pickers use a hidden kit `Input type="file"` and a raw `<img>` with an eslint note, as `ads-table.tsx` does | a kit component (later) |

## Parity (P1–P6)
| what | why | what it needs |
|---|---|---|
| **First 3D frame of the office under 2 s on a mid-range phone** | the visitor now sees a light picture of the office (9 KB, in the first HTML, painted with the first paint ≈ 1 s) until the 3D draws; on the slow-phone emulation (1.6 Mbps / 150 ms, CPU ×4, software GL) the first 3D frame is at 7.3 s and the full cast at 11.2 s (S3: 11.4 → 7.6 s; S4 measured 8.8 s on its machine before it started, then fewer script bytes and 12 → 4 font files: 7.3 s; the office now hydrates at 3.0 s instead of 4.6 s) — what is left is the line: ≈ 1.2 MB (scripts, the 3D engine ≈ 280 KB, the people's model files) at 1.6 Mbps (S4: docs/lego/parity/S4/NOTES.md) | one measurement on a real phone over 4G; a lighter 3D engine chunk / fewer model bytes before the first frame |
| **Several clock times with different minutes · «كل 10 دقايق» · «نص ساعة»** | the site's schedule is a cron with one minute field and whole-hour periods | a scheduler change (not UI) |
| **Change a task's icon · template counters** | no icon column on a job; the site does not classify tasks by shape | a column / a classifier |
| **Try-run animated piece by piece** | the site's «جرّبها» is the real dry run, shown at once | optional: stream the dry-run steps |
| **«مهمة جديدة» creates at once** | the site opens a draft the owner approves («اعتمد المهمة») on purpose | decision |
| **`:where(.lego)` zero-specificity reset** | the mockup's reset beats Tailwind utilities, so site pages (settings, inbox) are rendered OUTSIDE `.lego` by the shell | optional (scripts/lego-css.ts) |
| **Icon sprite twice in the document** | the shell root and each screen root carry it; the symbols are identical | optional |
| **«كيف نوصل؟» «وافق» on a near-empty database** | errored in a throwaway DB (the endpoint is the old one) | check on the live site |

## Other Zaki systems
Only one gap was found in another system (the Workspace edit endpoint above). No other Zaki repo was touched.
