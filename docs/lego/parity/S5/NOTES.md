# S5 — تباين الألوان و`id` المكرر (ملاحظات تدقيق QA الصغيرة)

المالك طلب: «نصلّح الملاحظات الصغيرة من التدقيق»: (1) تباين لون بعنصر أو اثنين بالمهام والقواعد، (2) `id` مكرر. هون الأرقام قبل وبعد، وشو انغيّر وليش.

## كيف انقاس

- **axe-core 4.14.1** (النسخة الموجودة بـ`node_modules`، ما انضاف شي لـ`package.json`)، القواعد: `color-contrast` و`duplicate-id` و`duplicate-id-active` و`duplicate-id-aria`.
- الموقع: `MOCK_MODE=1 AUTH_REQUIRED=0 next dev -p 3325` ببيانات تجريبية (ما في قاعدة بيانات ببيئة العمل: `/rules` الحقيقية بتعرض «صار خطأ بهالصفحة» لأنها بدها `DATABASE_URL`، فشاشة القواعد انقاست من نفس المكوّن بصفحة المقارنة `/dev/parity/rules` ببيانات المجسّم).
- 4 أوضاع لكل شاشة: **390×844 و1280×800 × فاتح وغامق** (الغامق = كوكي `mb_theme=zaki-dark`، مش `prefers-color-scheme`)، `reducedMotion: reduce`.
- **الصفحات**: `/office` `/tasks` (+ العروض الأربعة `?v=timeline|doer|board|list`) `/tasks/day|all|results|team|new` `/rules` `/dashboard` (+`?tab=numbers|ads`) `/numbers/ops|products|stock` `/inbox` `/settings` + صفحات المقارنة `/dev/parity/office|tasks|tasks-views|builder|rules` و`/dev/lego`.
- **النوافذ**: على كل صفحة فيها شاشة ليغو، كل زر/بطاقة بتنضغط (ما عدا الحذف/الخروج) وإذا انفتحت نافذة (`#sheet`) انقاس المستند كله والنافذة مفتوحة. اللي انقاس بـ390/1280 فاتح وغامق: ورقة المكتب، نوافذ «ناطرين قرارك»/الهدف/«كيف نوصل؟»/«رتّب المكاتب»/«مكتب جديد»، أوراق المنشئ كلها (اسم المهمة، أي ساعة؟، اقرا/احسب/انشر/نفّذ شو؟، أي كرت؟، مين بينفّذها؟، اختار النظام، الشرط، خيارات المهمة)، أوراق القاعدة (نوع، على مين؟، إذا شو؟، اللي شو؟، كيف؟، القيمة، من شو؟، كم بالمية؟…)، ولوحات الشريط (الإشعارات، «المالك»/المزيد، «＋ شو بدك تعمل؟»). مجموع **262 حالة نافذة مقاسة** بعد الإصلاح (241 قبله؛ الفرق من عروض المهام اللي انضافت)، موزعة على الأوضاع الأربعة.
- «قبل» = نفس السكربت على `origin/main` بدون التعديل؛ «بعد» = بالتعديل.

## اللي لقيناه

### `duplicate-id` (المصدر)

| id | من وين | الحل |
|---|---|---|
| `i-…` رموز الأيقونات (124 رمز، كل رمز مرتين) | `<Sprite/>` كان يترسم بجذر القشرة وبجذر كل شاشة | الرموز تترسم **مرة وحدة بالمستند**: بجذر القشرة (`LegoRoot chrome`)؛ جذر الشاشة ما بيرسم شي. جذر لحاله برّا القشرة (`alone`) بيجيب رموزه |
| `#toast` ×2 | `LegoToastHost` بكل جذر | الحالة بنطاق واحد (`LegoToastScope`) فوق الصفحة بالقشرة، والعنصر `#toast` واحد (`LegoToastView`) بجذر القشرة؛ إشعارات اللوحات والشاشة بتروح لنفس العنصر |
| `#top` ×2 (صفحة المنشئ) | شريط عنوان إطار المهام (`Frame`) و`#top` تبع القشرة | شريط الإطار صار class `tk-top` (نفس CSS، بـ`tasks.css`) |
| `Head`, `Skin`, `Hair`, `Shade`, `shoe`, … (21 id على المكتب) | أجزاء Humaaans من أداة التصميم (أسماء الطبقات) بتتكرر لكل شخص | `unid()` بـ`src/lego/office/art.ts`: بتشيل الأسماء (ما حدا بيستعملها)، والقناع الوحيد اللي إله مرجع (`mask-2`/`path-1` بالحجاب) بياخد لاحقة باسم الشخص |

### `color-contrast`

| العنصر | قبل | الحل |
|---|---|---|
| نص أبيض على لون القطعة: «احسب» (فيروزي)، زر «نفّذ» الأخضر، سطر الجواب الثاني بالقواعد («كمّل من المصادر…»، «وقّف وارجع لـClaude» ×6) — فاتح 3.96–3.98، غامق 3.28–3.76 | `--proc`/`--out`/`--no`… | الألوان الستة اللي بيجلس عليها نص أبيض (`--get --proc --ai --ppl --out --no`) أغمق بكم درجة (نفس الدرجة اللونية، الأبيض عليها ≥ 5:1)، فاتح وغامق؛ وسطر الجواب الثاني (`.tl.one`) والـ`.tp small` بلا شفافية |
| نص خفيف بالكرت المطفي: «كل يوم، 10:00» (عرض القائمة/كل المهام)، «موقوف / موقوف من 23/11» (محطة المكتب) — 2.6 فاتح، 3.5 غامق | الكرت كله بشفافية .6 ونص `--ink2` | بالحالة المطفية بس (`.offc`, `.st2.s-off`) `--ink2` بياخد قيمة `--ink`: بعد التعتيم ≥ 4.5 |
| قطعة مطفية بالمنشئ («طفّيها»): نصها الأبيض وشرائحها على شفافية .45 (1.8–2.2 فاتح/غامق) | `.pc.off{opacity:.45}` | نفس المنظر الباهت لكن بلون بدل الشفافية: تدرّج فاتح 24% من لون القطعة والحبر الأساسي (≥ 4.5 لكل ألوان القطع). الكعب (lip) والوصلة بيبهتوا معها |
| الرقم على مكان بالشريط («2» ببطاقة المكتب): أبيض على العنبري = 2.7 | `.shl-bdg` | حبر غامق (`#2A1F00`) فاتح؛ الغامق كان أصلاً حبر غامق على الأصفر (axe ما بيقيس الشارة لأن `role="img"`، بس هي فعلاً تحت الحد) |
| لوحة التحكم: رمز المنتج `TRF01`/`TIN01` (`text-fg-muted opacity-70`) — 3.1 فاتح، 3.9 غامق | `ProductName` | شلنا `opacity-70` (نفس اللون المكتوم، بلا نسخة 70% منه) |

كل التعديلات بـ`src/lego/contrast.css` (يتحمّل من `root.tsx` بعد CSS المجسّم، فبيغلب بنفس الوزن). CSS المجسّم المولَّد ما انلمس.

## النتائج (عدد العقد المخالفة، من كل الأوضاع/النوافذ المقاسة)

الخلاصة: **صفحات 88 → 120 حالة مقاسة (زدنا عروض المهام الأربعة): `color-contrast` 41 → 0، `duplicate-id` 4244 → 0. نوافذ 241 → 262 حالة: `color-contrast` 387 → 0، `duplicate-id` 30961 → 0.**
(العقد بتتكرر بتكرار الحالة المقاسة: كل رمز مكرر عقدتين، 124 رمز + 21 id للمكتب… × كل نافذة.)
الأعمدة: «قيست قبل/بعد» = عدد الحالات المقاسة بهالثيم (للصفحة: 390 و1280؛ للنوافذ: كل نافذة × الحجمين). «—» = ما انقاس قبل (العروض الأربعة `?v=` انضافت بالمرور الثاني؛ على `origin/main` انقاسوا لحالهم: `duplicate-id` 125 لكل عرض بكل الأوضاع الأربعة، و`color-contrast` صفر).

### PAGES
| screen | theme | measured (before/after) | color-contrast before → after | duplicate-id before → after |
|---|---|---|---|---|
| /dashboard | dark | 2/2 | 4 → 0 | 0 → 0 |
| /dashboard | light | 2/2 | 4 → 0 | 0 → 0 |
| /dashboard?tab=ads | dark | 2/2 | 0 → 0 | 0 → 0 |
| /dashboard?tab=ads | light | 2/2 | 0 → 0 | 0 → 0 |
| /dashboard?tab=numbers | dark | 2/2 | 4 → 0 | 0 → 0 |
| /dashboard?tab=numbers | light | 2/2 | 4 → 0 | 0 → 0 |
| /dev/lego | dark | 2/2 | 0 → 0 | 250 → 0 |
| /dev/lego | light | 2/2 | 0 → 0 | 250 → 0 |
| /dev/parity/builder | dark | 2/2 | 2 → 0 | 252 → 0 |
| /dev/parity/builder | light | 2/2 | 1 → 0 | 252 → 0 |
| /dev/parity/office | dark | 2/2 | 2 → 0 | 330 → 0 |
| /dev/parity/office | light | 2/2 | 2 → 0 | 330 → 0 |
| /dev/parity/rules | dark | 2/2 | 8 → 0 | 250 → 0 |
| /dev/parity/rules | light | 2/2 | 8 → 0 | 250 → 0 |
| /dev/parity/tasks | dark | 2/2 | 0 → 0 | 250 → 0 |
| /dev/parity/tasks | light | 2/2 | 0 → 0 | 250 → 0 |
| /dev/parity/tasks-views | dark | 2/2 | 1 → 0 | 250 → 0 |
| /dev/parity/tasks-views | light | 2/2 | 1 → 0 | 250 → 0 |
| /dev/parity/tasks-views?v=board | dark | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=board | light | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=doer | dark | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=doer | light | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=list | dark | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=list | light | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=timeline | dark | —/2 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=timeline | light | —/2 | — → 0 | — → 0 |
| /inbox | dark | 2/2 | 0 → 0 | 0 → 0 |
| /inbox | light | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/ops | dark | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/ops | light | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/products | dark | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/products | light | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/stock | dark | 2/2 | 0 → 0 | 0 → 0 |
| /numbers/stock | light | 2/2 | 0 → 0 | 0 → 0 |
| /office | dark | 2/2 | 0 → 0 | 290 → 0 |
| /office | light | 2/2 | 0 → 0 | 290 → 0 |
| /rules | dark | 2/2 | 0 → 0 | 0 → 0 |
| /rules | light | 2/2 | 0 → 0 | 0 → 0 |
| /settings | dark | 2/2 | 0 → 0 | 0 → 0 |
| /settings | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks | dark | 2/2 | 0 → 0 | 250 → 0 |
| /tasks | light | 2/2 | 0 → 0 | 250 → 0 |
| /tasks/all | dark | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/all | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/day | dark | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/day | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/new | dark | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/new | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/results | dark | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/results | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/team | dark | 2/2 | 0 → 0 | 0 → 0 |
| /tasks/team | light | 2/2 | 0 → 0 | 0 → 0 |
| /tasks?v=board | dark | —/2 | — → 0 | — → 0 |
| /tasks?v=board | light | —/2 | — → 0 | — → 0 |
| /tasks?v=doer | dark | —/2 | — → 0 | — → 0 |
| /tasks?v=doer | light | —/2 | — → 0 | — → 0 |
| /tasks?v=list | dark | —/2 | — → 0 | — → 0 |
| /tasks?v=list | light | —/2 | — → 0 | — → 0 |
| /tasks?v=timeline | dark | —/2 | — → 0 | — → 0 |
| /tasks?v=timeline | light | —/2 | — → 0 | — → 0 |
### SHEETS
| screen | theme | measured (before/after) | color-contrast before → after | duplicate-id before → after |
|---|---|---|---|---|
| /dev/parity/builder | dark | 28/28 | 32 → 0 | 3528 → 0 |
| /dev/parity/builder | light | 28/28 | 18 → 0 | 3528 → 0 |
| /dev/parity/office | dark | 28/28 | 29 → 0 | 4620 → 0 |
| /dev/parity/office | light | 28/28 | 28 → 0 | 4620 → 0 |
| /dev/parity/rules | dark | 33/34 | 136 → 0 | 4125 → 0 |
| /dev/parity/rules | light | 34/34 | 136 → 0 | 4250 → 0 |
| /dev/parity/tasks | dark | 8/8 | 0 → 0 | 1000 → 0 |
| /dev/parity/tasks | light | 8/8 | 0 → 0 | 1000 → 0 |
| /dev/parity/tasks-views | dark | 8/8 | 4 → 0 | 1000 → 0 |
| /dev/parity/tasks-views | light | 8/8 | 4 → 0 | 1000 → 0 |
| /dev/parity/tasks-views?v=list | dark | —/8 | — → 0 | — → 0 |
| /dev/parity/tasks-views?v=list | light | —/8 | — → 0 | — → 0 |
| /office | dark | 1/1 | 0 → 0 | 145 → 0 |
| /office | light | 1/1 | 0 → 0 | 145 → 0 |
| /tasks | dark | 8/8 | 0 → 0 | 1000 → 0 |
| /tasks | light | 8/8 | 0 → 0 | 1000 → 0 |
| /tasks/new | dark | 6/6 | 0 → 0 | 0 → 0 |
| /tasks/new | light | 6/6 | 0 → 0 | 0 → 0 |


ملاحظة: `/tasks/day|all|results|team|new` و`/inbox` و`/settings` و`/numbers/*` و`/dashboard?tab=ads` صفحات الموقع الخاصة (مش ليغو): كانت نظيفة قبل، ونظيفة بعد، ما تأثرت.

## اللي ما انحل

لا شي مما انقاس. حدود القياس:
- نص بحالات ما انعرضت بالبيانات التجريبية (ما في قاعدة): حالات `عالقة` و`فاتت` للتشغيل الحقيقي، وبطاقات الفريق بلا بيانات. ألوانهم نفس الأصناف المعدّلة (قطعة مطفية، نص خفيف، أبيض على لون قطعة).
- axe ما بيقيس نص بلا خلفية مؤكدة (`incomplete`)، مثل نص فوق صورة/تدرّج؛ ما في شي من هاد بالشاشات المقاسة غير الأيقونات.
- الحالة العابرة: بعض اللقطات الأولى بكل مرور طلعت `duplicate-id` لأنها انقاست قبل ما يلحق خادم التطوير يعيد البناء بعد تبديل الفرع؛ انعادت وطلعت نظيفة (الأرقام فوق بعد الإعادة).

## الحماية (اختبار)

`tests/lego-s5.test.ts` (30 اختبار): نِسب التباين محسوبة من متغيرات الـCSS نفسها — الأبيض على كل لون من الستة ≥ 5:1 (فاتح وغامق) والسطر الأول (.95) ≥ 4.5؛ الدرجة اللونية ما تغيّرت (< 8°)؛ النص المطفي بعد التعتيم ≥ 4.5؛ القطعة المطفية (تدرّج + حبر) ≥ 4.5 لكل الألوان؛ الشارة؛ والـ`id`: القشرة + شاشة بنفس الصفحة = رموز مرة وحدة، `#toast`/`#top`/`#nav` مرة وحدة، جذر لحاله بيجيب رموزه، جذر الشاشة ما بيرسم رموز ولا توست، 12 شخص بالمكتب بلا ولا `id` مكرر والقناع لسا بيشاور على نفسه.

## لقطات (قبل / بعد)

اللقطات 1280×800 (scale 1.5)، قصّ حول العنصر: `docs/lego/parity/S5/before-*.png` و`after-*.png`:

- `rules-answer-light` — سطر الجواب الثاني على القطعة الخضراء (قواعد، فاتح)
- `builder-chip-dark` — «احسب» على الفيروزي و«اقرا» على الأزرق (منشئ، غامق)
- `off-step-dark` — قطعة مطفية بالمنشئ (غامق)، 390×844
- `office-paused-dark` — «موقوف من 23/11» تحت محطة مطفية (مكتب، غامق)
- `tasks-paused-light` — «كل يوم، 10:00» بعرض القائمة (مهام، فاتح)
- `dashboard-code-light` — رمز المنتج على لوحة التحكم (فاتح)
