# تسليم الجلسة — الميديا باير (5/12/2026، أمر أحمد 20:17)

الشغل بينتقل لجلسة سحاب جديدة بحساب تاني. هاد الملف هو نقطة البداية؛ المراجع الدائمة: `CLAUDE.md` · `docs/SPEC.md` · `docs/PROGRESS.md` · `docs/DECISIONS.md` · `docs/STATE.md`.

## 1. وين واصل المشروع
- آخر قرار مكتوب: **D218** (سبب الرفض + ربط البلدان والمتاجر). قبله D212 → D217 كلهم مدموجين ومنشورين.
- **D213 مدموج أصلاً (#266)**: «سرعة لوحة التحكم». التفاصيل بـ`docs/DECISIONS.md` (D213). ما بقي منه شي.
- ملاحظة تسمية: «6 بنود + proof» اللي ذكرها أحمد هو **D212** (ترتيب الصفحات: لوحة التحكم، بانر البلد، المكتب، صفحة المهمة، القواعد، الإعدادات + عدّاد `proof` بـ`/api/health`) وهو مدموج (#265) ومنشور. إذا أحمد بدّه شي تاني اسمه D213 لازم يوضّحه — ما في بند D213 معلّق.

| D | PR | شو |
|---|----|----|
| D212 | #265 | ترتيب الصفحات (6 بنود) + `proof` بـ`/api/health` |
| D213 | #266 | سرعة اللوحة: `dashMemo` 4 ثواني، وطيّة «أحكام الحملات» بتتحمّل عند الفتح |
| D214 | #267 | الدليل إلزامي (تعليمات MCP، `missing_proof` بجواب `log_run`) |
| D215 | #268 | أول تحميل للوحة من ملخص `dash.snapshot` (الـworker) — 53 ← 11 استعلام |
| D216 | #269 | التسجيل إلزامي (طلب «سجّل تشغيلة» لميوز، `missing_steps`، `missed`) |
| D217 | #270 | «جديد» و«مؤكد» باللوحة لكل بلد (merge 5087799) |
| D218 | #271 | سبب الرفض بـ4 مصادر + ربط البلدان والمتاجر + «غير مربوط» (merge 77e1b9c، منشور) |

## 2. الـPRs المفتوحة
- ما في أي PR مفتوح. #271 (D218) اندمج (77e1b9c) ونُشر: «live and healthy on 77e1b9c».

## 3. شغل نص مخلص / معلّق
- **طلبات محجوزة (ما بتوقف شي):** كيوان 7 بدّه رقم `act_…` من أحمد · الـOMS لازم يضيف `cancel_kind`/`cancel_reason` على `/orders/attribution` · endpoint نظام الردود.
- **D218 افتراضات لازم تتأكد من الـOMS:** أسماء الحقول `rejectionReason` / `returnReason` / `storeId` مقروءة بالصيغتين (camelCase وsnake_case) لأنها مش مثبّتة بعقد؛ `rejectionNote` عمداً ما بينقرا (ممكن فيه كلام زبون). أول مزامنة بعد النشر بتبيّن إذا الحقول موجودة فعلاً.
- **D218 الأردن:** ربط حملات المبارك (`AlMubarak_*_JO_*`، صفحة 1278889941970747) بـJO بيصير تلقائي بأول مزامنة هيكل بعد النشر (اسم الحملة ← صفحة ← جيو). إذا بقي «غير مربوط» بلوحة التحكم، المالك بيربط حساب/بادئة من «إعدادات البلدان والمتاجر» (`/settings/advanced/places`). تأكد بالحي بعد النشر.
- **migration D218** ما انفحصت ضد shadow DB محلياً؛ بس النشر نجح وطبّقها. إذا بدك تتأكد من تطابقها مع الـschema: `20261214090000_rejection_reason_market_link` (إضافات `IF NOT EXISTS` فقط).
- **مهام قديمة بقائمة الجلسة لسا pending:** «المرحلة 3: المهام ما تنوقع وصفحتها مرتبة (أ–و)» و«المرحلة 4: جدول جرد لكل صفحة (بلا تعديل، بانتظار موافقة أحمد)» — ما بلّشت، وأحمد ما طلبها بالجلسة الأخيرة؛ اسأل قبل ما تبدأ.
- **D215:** أول طلب بارد للوحة بدون ملخص ما زال ثقيل (62q)؛ الملخص من الـworker بيغطّي الحالة العادية.

## 4. أوامر الفحص (قبل أي commit — الأربعة لازم)
```
npm test
npx tsc --noEmit
npm run ui:baseline     # ممنوع يطلع ولا عدد (كله صفر)
npm run lint
```
- ممنوع `npx prisma format` (بيعيد كتابة الـschema كله).
- قواعد الواجهة الثابتة (السقّاطة `scripts/ui-rules.ts`): بالعدّة بس، 4 مقاسات نص، توكنات، ارتفاعات 40/44/48/52، بلا عناوين قديمة، بلا بيانات تجريبية، بلا مصطلحات تقنية للمالك، كل شاشة إلها دليل بـ`src/lib/guide.ts`.
- اختبار محلي بناء إنتاج: Postgres محلي (مثلاً 5562)، `DATABASE_URL=… MOCK_MODE=0 TZ=Asia/Amman AUTH_SECRET/ENCRYPTION_KEY/SECRETS_MASTER_KEY=$(openssl rand -hex 32) OWNER_EMAIL=… APP_URL=http://localhost:3140 npx next start -p 3140`.

## 5. النشر والدمج (موافقة أحمد الدائمة)
1. فرع `claude/<d…>` من main، commit بالـtrailers (`Co-Authored-By` + `Claude-Session`).
2. افتح PR **كمسودة** بـ`gh api` REST (GraphQL ممنوع بهالبيئة، فـ`gh pr` ما بيشتغل): `gh api -X POST repos/iahmed30004000-wq/zaki-mediabuyer/pulls --input pr.json`.
3. استنى CI: `gh api repos/…/commits/<sha>/check-runs`.
4. خضرا ← «Ready»: `gh api -X POST repos/…/pulls/<N>/ccr/ready_for_review`.
5. workflow الـRelease بيدمج لحاله وبينشر بنفس التشغيلة (job `merge` ثم `deploy`). تحقق من لوج الـdeploy: «Deploying main at <sha>» و«live and healthy on <sha>».
6. ما تدمج شي ما اتسمّى. ما في كتابة لميتا، ولا تغيير قواعد إعلانات/سقوف، ولا بيانات زبائن لأي موديل.
7. الرد على أحمد/Claude الرئيسي بالعربي (أردني/سوري بسيط): رقم الـPR · شو تغيّر · الفحوصات · أرقام مقاسة بصدق (حتى لو الهدف ما تحقق) · المحاذير.

## 6. وين تلاقي شو
- ترقيم الأرقام: `src/lib/numbers-view.ts` + `src/core/numbers.ts` + المصطلحات `src/lib/glossary.ts`.
- ربط البلدان (D218): `src/core/market-link.ts` · `src/server/market-links.ts` · `country.links` بالإعدادات.
- الرفض (D218): `src/core/rejection.ts` · `rejection.rules` بالإعدادات (محرّر بـ`/rules` ← «أسباب الرفض») · `src/server/rejection-read.ts` (لـ`get_rules`).
- ملخص اللوحة: `src/server/dash-snapshot.ts` (الـworker) · ذاكرة اللوحة: `src/server/dash-memo.ts`.
- ملاحظات إعادة الهيكلة: `docs/rebuild-v6/NOTES.md` (قرارات من D65).
