# T8 — شو بيتوقّع الميديا باير من كل نظام تاني (عقد مشتق من الكود)

**المصدر:** كود هالريبو وحده (المحوّلات والاختبارات)، مش من تخمين ولا من كود الأنظمة التانية. أي سطر هون إلو مكانه بالكود؛ والسطر اللي ما إله كود مكتوب «ما انقرأ». ما انلمس أي ريبو تاني، وما انبعت شي لأي نظام.
**القاعدة:** ولا اسم زبون ولا تلفونه ولا عنوانه بأي حقل بأي اتجاه (الموقع بيرفض الحقل اللي شكله تلفون). الأمثلة تحت كلها مخترعة.
**العقود المكتوبة من قبل** (`contracts/*.json`، `docs/INTEGRATION_CONTRACTS.md`) بتضل المرجع للشكل؛ هالملف بيقول **شو الكود بيقرا فعلاً اليوم** وين بيختلف عنها، وبيعطيك برومبت جاهز لصاحب كل نظام.

## 0. الخريطة بسطرين

```
إعلان ميتا (url_tags) ──> Pages (pages.zakiai.io) ──POST──> الـOMS (crm.zakiai.io) ──GET كل ساعة──> الميديا باير
محادثة (مسنجر/واتساب) ──> الردود (chat.zakiai.io، Chatwoot) ──(ad_id مع الطلب)──> الـOMS
الميديا باير ──GET كل 15 دقيقة (أعداد بس)──> الردود
```
الميديا باير ما بتحكي مع Pages أبداً، وما بتبعت للـOMS ولا للردود أي كتابة (غير توكن القراءة). الوحيد اللي بيحكي معها بالعكس: الـOMS بحدث «اوقف» موقّع.

## 1. Zaki Pages — `pages.zakiai.io`

**الاتجاه:** ما في اتصال مباشر. Pages بتدفع الطلب للـOMS؛ الميديا باير بتقراه من الـOMS. اللي بتتوقعه من Pages كله بيوصلها **عبر عنوان الصفحة ووسومه**.

### 1.1 اللي الميديا باير بتكتبه بكل إعلان (من عندنا، ثابت)
رابط الإعلان بيحمل (`URL_TAGS` بـ`src/core/templates.ts`، وبيتحقق منه بعد الإنشاء `src/core/verify.ts`):
```
utm_source=fb&utm_medium={{site_source_name}}&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}&ad_name={{ad.name}}
```
ميتا بتبدّل `{{...}}` بالأرقام. فعنوان الصفحة الحقيقي بيوصل Pages هيك (مخترع):
`https://pages.zakiai.io/p/trf01?utm_source=fb&utm_medium=Facebook_Mobile_Feed&utm_campaign=120210000000000009&utm_term=120210000000000005&utm_content=120211000000000001&ad_name=CR00147_H07_HER_LP1`

اسم الإعلان `CR00147_H07_HER_LP1` = الفيديو · الخطّاف · الزاوية · **رمز صفحة الهبوط** (`LP` + رقم واحد، بـ`src/core/naming.ts`).

### 1.2 شو لازم Pages تعمل (المطلوب منها)
1. **أول زيارة:** اقرا الوسوم من العنوان واحفظها **7 أيام** بجلسة الزائر (أول نقرة بتفوز إلا إذا إجت نقرة مدفوعة أجدد). تضل مع شات «سارة» وصفحة الدفع ورابط السلة المتروكة.
2. **كل طلب (وكل سلة متروكة):** ابعت للـOMS بجسم `POST {OMS}/api/v1/landing/orders` الكائن `attribution`:
```json
{ "attribution": {
    "ad_id": "120211000000000001", "adset_id": "120210000000000005", "campaign_id": "120210000000000009",
    "ad_name": "CR00147_H07_HER_LP1", "utm_source": "fb", "utm_medium": "Facebook_Mobile_Feed",
    "fbclid": "<من العنوان>", "fbc": "<كوكي _fbc>", "fbp": "<كوكي _fbp>",
    "landing_url": "https://pages.zakiai.io/p/trf01?utm_source=fb&utm_campaign=120210000000000009&utm_term=120210000000000005&utm_content=120211000000000001&ad_name=CR00147_H07_HER_LP1" } }
```
   `ad_id` = `utm_content`: **نص أرقام فقط من 6 لـ25 خانة** (رقم ميتا ما بيبدأ بصفر). غير هيك ارمِه (null)، ولا تحط فيه شي تاني.
3. **عنوان الصفحة (`landing_url`):** كامل مع الوسوم، و**ثابت لكل صفحة** (المضيف + المسار هو هويتها؛ ما تغيّر المسار لنفس الصفحة). بلا أي رقم شبه تلفون بالمسار أو الوسوم الغريبة (الموقع بيشيل العنوان كله إذا لقى، وبيحسبها «بلا صفحة»).
4. **ما تحط ولا بيانات زبون** بالوسوم ولا بالـ`attribution`.

### 1.3 شو الميديا باير بتعمل بالعنوان (ليش دقته مهمة)
- **نسبة الإعلان (`ad_id`):** بتجي من الـOMS (القسم 2). إذا الطلب وصل بلا `ad_id` بتصنّف الميديا باير **وين ضاع** من العنوان نفسه (`src/core/attribution-diagnosis.ts`): `{{ad.id}}` حرفياً ← الإعلان · وسوم بلا `utm_content` ← الإعلان · بلا وسوم أبداً ← **Pages** · فيه رقم الإعلان بس ما انحفظ ← الـOMS. بتقرا **أسماء** الوسوم بس وبتتحقق إنو `utm_content` رقم؛ ما بتخزّن قيمة.
- **الطلبات لكل صفحة (D161، zaki-pages-followup):** بتجمع طلبات كل منتج لكل صفحة بالمفتاح `المضيف/المسار` (صغير الحروف، بلا وسوم ولا `#`)، وبتربطه بقائمة المالك «صفحات الهبوط» (منتج + `LP#` + `https://…`) بإعدادات الموقع. **اللي بيكسر الربط:** تغيير مسار الصفحة بدون تحديث القائمة؛ أو إنو الطلب بلا `landing_page`.
- **نسخة بتنرسل لميتا (CAPI):** `landing_page` بيروح كـ`event_source_url` بس إذا إرسال الأحداث شغّال (مطفي افتراضياً).

### 1.4 اختبار القبول (لـPages)
زيارة بالعنوان المثال ← طلب تجريبي ← الـOMS لازم يرجّعه بـ`GET /orders/attribution` بـ`ad_id:"120211000000000001"` و`landing_page` فيه نفس المسار. وسلة متروكة ورجع منها: نفس الشي.

### 1.5 ما انقرأ / للتأكيد
كود Pages ما انقرأ. **تأكيد مطلوب:** (أ) هل بتحفظ الوسوم 7 أيام فعلاً؟ (ب) الحقل اللي بتبعتو للعنوان اسمو `landing_url` ولا غيره؟ (ج) هل الطلب يلي بيجي من «سارة» بيحمل نفس الوسوم؟

**برومبت جاهز لجلسة Pages:**
> «Pages: الميديا باير بتكتب برابط كل إعلان `utm_source=fb&utm_medium={{site_source_name}}&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}&ad_name={{ad.name}}`. اقرا الوسوم بأول زيارة واحفظها 7 أيام بجلسة الزائر (أول نقرة بتفوز إلا إذا إجت نقرة مدفوعة أجدد) وخلّيها مع شات «سارة» وصفحة الدفع والسلة المتروكة. بكل `POST {OMS}/api/v1/landing/orders` (وبالسلة المتروكة) ابعت `attribution = { ad_id: <utm_content>, adset_id: <utm_term>, campaign_id: <utm_campaign>, ad_name, utm_source, utm_medium, fbclid, fbc: <كوكي _fbc>, fbp: <كوكي _fbp>, landing_url: <عنوان الصفحة كامل مع الوسوم> }`. `ad_id` أرقام فقط 6–25 خانة وإلا null. عنوان كل صفحة ثابت (المضيف+المسار). بلا اسم ولا هاتف ولا عنوان زبون بأي حقل من الوسوم أو الـattribution. مثال: `https://pages.zakiai.io/p/trf01?utm_source=fb&utm_campaign=120210000000000009&utm_term=120210000000000005&utm_content=120211000000000001&ad_name=CR00147_H07_HER_LP1` لازم يطلع بالطلب `attribution.ad_id = "120211000000000001"`. جاوبني: شو الحقول اللي بتبعتها اليوم فعلاً، وهل الوسوم بتنحفظ 7 أيام، وهل «سارة» بتحملها.»

## 2. الـOMS — `crm.zakiai.io`

**الاتجاه:** الميديا باير بتسحب (قراءة بس) + الـOMS بيبعت حدث «اوقف» موقّع. كل الأبواب بـ`/api/v1`. **المحوّل:** `src/adapters/oms.ts` (اختباراته `tests/oms-contract.test.ts` وملفات `contracts/oms-mediabuyer.v1/`).

### 2.1 الدخول
- العنوان `OMS_BASE_URL`، والتوكن `OMS_TOKEN` (يُلصق من «الإعدادات ← الربط ← الـOMS»، مختوم بالموقع). كل نداء: `Authorization: Bearer <token>` + `x-request-id: <uuid>`.
- التوكن من «توكنات الأنظمة» بالـOMS، نظام «الميديا باير». **الصلاحيات اللي الكود بيحتاجها:** `orders.attribution.read` · `products.read` · `products.economics.read` (أو `products.costs.read`). بلا الصلاحية الأخيرة المنتجات بتنقرا بلا تكلفة والموقع بيقول للمالك شو ناقص (`src/core/oms-error.ts`).
- **الحد:** 30 نداء بالدقيقة. على `429` الموقع بيستنى `Retry-After` (حد أقصى دقيقة) ويعيد لحد 4 مرات.
- **شكل الخطأ المقروء:** `{ "error": { "code": "SCOPE_MISSING", "details": { "required": "orders.attribution.read" } }, "request_id": "…" }`. الموقع بيقرا `code` (حروف كبيرة) و`details.required` بس، ولا بيعرض جسم الردّ أبداً. رموز متوقعة: `TOKEN_MISSING` `TOKEN_INVALID` `SCOPE_MISSING` `VALIDATION_FAILED` `RATE_LIMITED` `INTERNAL`.

### 2.2 الطلبات — `GET /api/v1/orders/attribution`
`?updated_since=<ISO>&cursor=<…>&limit=<≤200>` ← `{ "items": [ … ], "next_cursor": "…" | null }`. الموقع بيمشي بالـcursor لحد 100 صفحة بالسحبة (وبيوقف لو الـcursor رجع مرتين). السحب كل ساعة عند الدقيقة 5، وبعد كل فشل بيبعد ساعة ثم 2 ثم 4 ثم 8.

كل عنصر (الحقل ناقص = `null`، **أبداً مش تخمين**):
```json
{
  "order_id": "ord-0001", "product_code": "TRF01", "country": "SY", "channel": "website",
  "ad_id": "120211000000000001", "adset_id": "120210000000000005", "campaign_id": "120210000000000009",
  "ad_name": "CR00147_H07_HER_LP1",
  "landing_page": "https://pages.zakiai.io/p/trf01?utm_source=fb&utm_campaign=120210000000000009&utm_term=120210000000000005&utm_content=120211000000000001&ad_name=CR00147_H07_HER_LP1",
  "status": "confirmed",
  "created_at": "2026-12-01T09:05:00+03:00", "confirmed_at": "2026-12-01T10:00:00+03:00",
  "shipped_at": null, "delivered_at": null, "returned_at": null, "canceled_at": null,
  "order_value": "20.00", "collected": null, "currency": "USD",
  "is_fake": false, "first_contact_at": "2026-12-01T09:20:00+03:00", "capi_ref": null,
  "courier": { "code": "courier1", "name": "Courier One", "has_api": true }, "barcode": "BC-100234", "city": "Damascus", "region": "Damascus"
}
```
- **إلزامي:** `order_id · product_code · country · channel · status · created_at · order_value · currency`. المبالغ **نص عشري** (`"20.00"`) مش رقم.
- **`status`** واحد من ستة بالضبط: `new · confirmed · shipped · delivered · returned · canceled`. غير هيك السحب بيرفض الصفحة.
- **`channel`:** الموقع بيعدّ الويب بكلمة `website` (D164: `landing_page` · `web` · `pages` … بتتحوّل لها). الرسائل: `whatsapp` · `messenger` · `instagram`. **للتأكيد:** شو الكلمة اللي بيبعتها الـOMS فعلاً لطلب صفحة الهبوط؟
- **`landing_page`** (مش `landing_url`): الـOMS بيحفظ `attribution.landing_url` اللي بتبعتها Pages وبيرجّعه هون باسم `landing_page`. لازم يكون **العنوان الكامل مع الوسوم**.
- **`ad_id`:** نص 6–25 رقم أو null. إذا العنوان فيه `utm_content=<رقم>` والـOMS رجّع `ad_id:null` فالموقع بيعدّها «الـOMS ما حفظه» وبيحكي للمالك.
- **ممنوع** أي حقل عن الزبون. الموقع بيشيل `ad_name` أو `landing_page` اللي فيهم رقم شبه تلفون ويعدّهم ولا بيخزّنهم (D142؛ وD163: أصفار رقم الإعلان مش تلفون)؛ و`city`/`region`/`courier.name` بيتخزنوا بس إذا كلمة قصيرة بلا أرقام طويلة ولا `@`.
- **`is_fake: true`** (طلب تجريبي) ما بينعدّ بأي رقم.
- **`capi_ref`**: مرجع مشفّر بس (القسم 2.4)، مش معرّف زبون.
- **نفس الطلب بيرجع كل ما يتغير** (`updated_since` = آخر تعديل): الموقع بيحدّث نفس `order_id`، فلازم الـOMS يرفع `updated_at` عند أي تغيّر حالة.

### 2.3 المنتجات — `GET /api/v1/products?fields=code,name,aliases,unit_cost_usd,price_options,stock_days,delivery_fee,return_fee,cod_fee_pct&limit=500`
```json
{ "items": [ { "code": "TRF01", "name": "منتج تجريبي", "currency": "USD", "aliases": ["trf"], "unit_cost_usd": "4.50",
  "price_options": [ { "price": "20.00" } ], "stock_days": 21, "delivery_fee": "3.00", "return_fee": "2.00", "cod_fee_pct": null } ] }
```
(مصفوفة مباشرة بتنقبل كمان.) القيم اللي الـOMS ما إلها مصدر واحد (رسوم بتختلف حسب الشركة والمنطقة، نسبة الدفع عند الاستلام، تكلفة بالليرة بلا سعر صرف) = **`null`**، والموقع ما بيمسح رقم كتبه المالك بسبب `null`. لو التوكن بلا `products.economics.read` وطلبنا حقل تكلفة: `403 SCOPE_MISSING` فالموقع بيعيد بلا حقول التكلفة وبيحكي ناقص شو.

### 2.4 معرّفات CAPI — `POST /api/v1/capi/identifiers` (مجمّد)
الجسم `{ "refs": ["<capi_ref>", …] }` ← `{ "items": [ { "ref", "phone_e164"?, "fbc"?, "fbp"?, "external_ref"?, "ctwa_clid"?, "waba_id"?, "page_id"?, "psid"? } ] }`. **الكود موجود (`src/jobs/capi.ts`) بس مطفي افتراضياً** (`capiSendOn`): لما المالك يشغّله الموقع بيسأل المعرّفات بالذاكرة، بيهشّها، بيبعت لميتا، وبينساها. **القرار المفتوح:** `docs/INTEGRATION_CONTRACTS.md` بيقول إنو الـOMS هو المرسل الوحيد للمؤكد/المُسلَّم — لازم قرار واحد: مين بيبعت؟ (ولا مرسل مزدوج لنفس البكسل). لحد ما ينقرر، الموقع ما بيبعت.

### 2.5 حدث «اوقف» (الـOMS ← الموقع) — `POST {الموقع}/api/inbound/oms`
- ترويسات: `X-Zaki-Timestamp: <ثواني يونكس>` و`X-Zaki-Signature: sha256=<hex>`، حيث التوقيع = `HMAC-SHA256(OMS_EVENT_SECRET, "<timestamp>.<الجسم الخام>")`. الوقت ضمن 5 دقايق وإلا `401`. السر `OMS_EVENT_SECRET` بينلصق بالربط (الموقع بيرفض كل شي بلا سر).
- الجسم (حقل زيادة = `400`، الحد الأقصى 4096 بايت):
```json
{ "event": "owner.stop_requested", "at": "2026-12-01T21:00:00+03:00", "data": { "query": "CR00147", "source_chat": "owner" } }
```
- **الرد:** `{ "ok": true, "reply": "<جملة قصيرة للمالك ≤500 حرف>" }` — الـOMS بيرجّعها بالتيليجرام. الموقع **بيوقف بس** (ما بيشغّل ولا بيزيد صرف): جملة بتطلب زيادة أو تشغيل أو إنشاء بتنردّ برابط الموقع `…/inbox`. أخطاء: `401 SIGNATURE_INVALID` · `400 VALIDATION_FAILED` · `429 RATE_LIMITED` (30/دقيقة).

### 2.6 اللي الكود **ما** بيستعمله من الـOMS (مهم ما تضيّعوا وقتكم)
- **الصرف:** الموقع بيقراه من ميتا مباشرة (`meta.sync`) مش من `GET /ad-spend`. ما في داعي لـO6 لحد ما ينقرر العكس.
- **الإشعار:** ما في `POST /api/v1/notify`؛ إشعارات الموقع بتطلع من الجوال (Firebase) أو تيليجرام مباشرة عند الحاجة.

### 2.7 اختبار القبول (للـOMS)
(1) طلب من Pages بوسوم ← يطلع بـ`/orders/attribution` بـ`ad_id` و`landing_page` وبقناة معروفة. (2) نفس الطلب بعد التأكيد ← `status:"confirmed"` و`confirmed_at`. (3) لا حقل زبون بأي ردّ (الموقع عنده فحص). (4) `GET` بتوكن بلا صلاحية ← `403` بـ`SCOPE_MISSING` و`details.required`.

**برومبت جاهز لجلسة الـOMS:**
> «OMS: الميديا باير بتسحب `GET /api/v1/orders/attribution?updated_since=&cursor=&limit` بتوكن Bearer من «توكنات الأنظمة» (صلاحية `orders.attribution.read`) وبتوقع `{items,next_cursor}`، العنصر: `order_id, product_code, country, channel, ad_id, adset_id, campaign_id, ad_name, landing_page, status, created_at, confirmed_at, shipped_at, delivered_at, returned_at, canceled_at, order_value (نص عشري), collected, currency, is_fake, first_contact_at, capi_ref`. `status` واحد من new/confirmed/shipped/delivered/returned/canceled بالضبط. (1) اقبل واحفظ `attribution.{ad_id, adset_id, campaign_id, ad_name, utm_source, utm_medium, fbclid, fbc, fbp, landing_url}` من `/api/v1/landing/orders` والسلات المتروكة وارجعهم بنفس الأسماء، و`landing_url` بيرجع باسم `landing_page` كامل مع الوسوم. `ad_id` نص 6–25 رقم أو null؛ طلب `landing_url` فيه `utm_content=<رقم>` ما بيطلع `ad_id:null`. (2) قنوات الطلب: قولي الكلمة اللي بتبعتها لطلب صفحة الهبوط (الميديا باير بتقبل website أو landing_page وكل تهجئاتها) وللرسائل whatsapp/messenger. (3) كل تغيّر حالة لازم يرفع وقت التعديل عشان يرجع بـ`updated_since`. (4) لا اسم ولا هاتف ولا عنوان زبون بأي حقل؛ الحقل الناقص null مش تخمين. (5) الأخطاء `{error:{code,message,details:{required}},request_id}`. (6) أكّد: مين بيبعت أحداث المؤكد/المُسلَّم لميتا (CAPI): أنتو ولا الميديا باير؟ ما نبعت من الجهتين. (7) لحدث «اوقف»: `POST {الميديا باير}/api/inbound/oms` بالتوقيع `X-Zaki-Signature: sha256=HMAC(OMS_EVENT_SECRET, "<X-Zaki-Timestamp>.<body>")` والجسم `{event:"owner.stop_requested", at, data:{query, source_chat}}`، وجاوب المالك بـ`reply` من الردّ.»

## 3. نظام الردود — `chat.zakiai.io` (Chatwoot)

**الاتجاه:** الميديا باير بتسحب كل 15 دقيقة (قراءة بس، أعداد وثواني، ما بتقرا محادثة ولا اسم ولا رسالة). **ما في أي webhook عندنا للردود** (ما في مسار استقبال بالكود: الموجود بس `/api/inbound/oms` و`/api/telegram/webhook`). **المحوّل:** `src/adapters/replies.ts` (اختباراته `tests/replies.test.ts`، والعقد `contracts/replies-mediabuyer.v1.json`).

### 3.1 الدخول
- `REPLIES_BASE_URL` (مثلاً `https://chat.zakiai.io`) و`REPLIES_ACCOUNT_ID` (افتراضي `1`، لازم أرقام) و`REPLIES_TOKEN` = **Access Token لمستخدم Chatwoot** (من Profile settings)، بالترويسة `api_access_token: <token>`. التحويل (redirect) ممنوع عمداً (التوكن ما بيروح لمضيف تاني).
- المستخدم لازم يكون **عضو بكل الصناديق**، و«مدير» (Administrator) عشان أوقات الرد: غير المدير بياخد `401` على التقارير والأعداد بتضل شغّالة؛ الموقع بيقول «أوقات الرد مرفوضة» بدل ما يعرض صفر. Chatwoot ما عنده صلاحيات مقسّمة: التوكن بيحمل كل صلاحيات مستخدمه، فيُعمل مستخدم للميديا باير وحده.

### 3.2 شو بيتقرا بالضبط (3 أنواع نداء GET)
| النداء | الاستعمال | الردّ المقروء |
|---|---|---|
| `/api/v1/accounts/{id}/conversations/meta?status=open[&inbox_id=N]` | المحادثات المفتوحة بلا موظف | `{ "meta": { "unassigned_count": 7, "all_count": 37, "mine_count": 0, "assigned_count": 30 } }` (أو الكائن بلا `meta`) |
| `/api/v1/accounts/{id}/inboxes` | قائمة الصناديق (حد أقصى 20) | `{ "payload": [ { "id": 3, "name": "…" } ] }` — الرقم والاسم بس؛ اسم صندوق شكله رقم تلفون بينعرض «صندوق 3» |
| `/api/v2/accounts/{id}/reports/summary?type=account|inbox[&id=N]&since=<unix>&until=<unix>` | أوقات الرد (ساعة · 24 ساعة) | `{ "conversations_count": 12, "incoming_messages_count": 30, "avg_first_response_time": "312.5", "reply_time": 180 }` (ثواني، رقم أو نص، أو null) |

مستخدم بلا أي صندوق بيرجّع «0 منتظر»: الموقع بيعتبرها خطأ (مش «يوم هادي»). **ما بنقرا أبداً:** محادثة، رسالة، جهة اتصال.

### 3.3 شو بيعمل الموقع فيها
حكم الازدحام: معطّل · قديم (أكتر من ساعتين) · متأخر (أكتر من 50 بلا رد) · بطيء (وسيط أول رد أكتر من 30 دقيقة) ← **بيجمّد التكبير** لمجموعات الرسائل بس (ما بيوقّف ولا بينزّل). الحدود من إعداد `replies.limits`. تنبيه للمالك بعد قراءتين متتاليتين.

### 3.4 المطلوب من نظام الردود (فوق الجاهز)
1. **ما في تغيير عليه** لتشغيل القراءة: مستخدم مدير مخصّص للميديا باير + مضاف لكل الصناديق + Access Token.
2. **نسبة طلبات الرسائل للإعلان** (اللي بتخلّي طلب واتساب/مسنجر ينربط بإعلانه): الردود لازم تلقّط `ad_id` من **أول رسالة** وتبعته مع الطلب للـOMS ليرجع بـ`/orders/attribution`. من مسنجر: `referral.ad_id`؛ من واتساب: `source_id` (معرّف الإعلان) + `ctwa_clid`. بلاها، طلب الرسائل بيطلع «رسائل بلا رقم إعلان» بصحة البيانات.
3. **لإرسال أحداث CAPI للرسائل** (إذا الموقع هو المرسل): الـOMS لازم يقدر يرجّع (بـ`capi_ref` فقط) `ctwa_clid` + `waba_id` (واتساب) أو `page_id` + `psid` (مسنجر). بدونها الحدث بيتخطّى.
4. **اختياري (غير مبني عندنا):** `GET /api/v1/ad-signals?since=` أعداد لكل `ad_id` باليوم. الكود ما بيستهلكه، فما تبنوه لأجلنا.

### 3.5 اختبار القبول
«اختبر الربط» بالموقع بيعمل نداء واحد (`conversations/meta`) ويقول عدد المنتظرين؛ تشغيلة `replies.sync` الجاية بتبيّن الأوقات. وطلب تجريبي من إعلان مسنجر ← بيطلع بـ`/orders/attribution` بـ`channel:"messenger"` و`ad_id`.

**برومبت جاهز لجلسة الردود:**
> «الردود: (1) اعمل مستخدم Chatwoot مدير مخصّص للميديا باير، مضاف لكل الصناديق، وطلّع Access Token الخاص فيه (بينلصق بالميديا باير مرة وحدة، مش بالشات). الميديا باير بتقرا بس: `GET /api/v1/accounts/{id}/conversations/meta?status=open`، `/inboxes`، و`/api/v2/accounts/{id}/reports/summary` بالترويسة `api_access_token`، كل 15 دقيقة، أعداد وثواني بلا محادثات ولا أسماء. (2) من أول رسالة لكل محادثة لقّط معرّف الإعلان: مسنجر `referral.ad_id`، واتساب `source_id` + `ctwa_clid`، وابعته مع الطلب للـOMS عشان يرجع بـ`/orders/attribution` كـ`ad_id` (6–25 رقم) وبقناة `whatsapp` أو `messenger`. (3) إذا بنبعت أحداث CAPI للرسائل: خلّي الـOMS يخزّن `ctwa_clid` و`waba_id` (واتساب) أو `page_id` و`psid` (مسنجر) ويرجّعهم بس عبر `capi_ref` مشفّر، مش بأي حقل عام. بلا اسم ولا هاتف ولا نص رسالة بأي مكان بيوصل للميديا باير.»

## 4. أسئلة مفتوحة لازم تنحل (من الكود، بلا تخمين)
| # | السؤال | مين بيجاوب | شو بيتأثر |
|---|---|---|---|
| 1 | كلمة قناة طلب الصفحة بالـOMS (`website` ولا `landing_page`)؟ | الـOMS | تقارير الويب (محلول بـD164 للشكلين) |
| 2 | مين بيبعت أحداث المؤكد/المُسلَّم لميتا: الـOMS ولا الميديا باير؟ | أحمد + الـOMS | CAPI (الموقع مطفي حالياً) |
| 3 | Pages بتحفظ الوسوم 7 أيام وبتبعتها بالسلة وشات «سارة»؟ | Pages | نسبة الإعلان وتكلفة الصفحة |
| 4 | اسم الحقل اللي بتبعتو Pages لعنوان الصفحة، وبيرجع بـ`landing_page`؟ | Pages + الـOMS | «الطلبات لكل صفحة» |
| 5 | هل الردود بتلقّط `ad_id` من أول رسالة وبتبعتو للـOMS؟ | الردود + الـOMS | نسبة طلبات الرسائل |
| 6 | الـOMS بيرفع وقت التعديل عند كل تغيّر حالة؟ | الـOMS | تحديث الحالات بالسحب كل ساعة |

**بالنسبة لأحمد (مش للأنظمة):** التوكنات الفعلية (`OMS_TOKEN` · `OMS_EVENT_SECRET` · `REPLIES_TOKEN`) من «توكنات الأنظمة» بالـOMS ومن مستخدم Chatwoot، وبتنلصق بـ«الإعدادات ← الربط». ما بيتحط أي مفتاح بالريبو ولا بشات.
