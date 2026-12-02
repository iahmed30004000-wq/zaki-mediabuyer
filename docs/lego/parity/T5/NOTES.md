# T5 — كل مفتاح وكل وضع من شاشة «الربط» (أمر أحمد 2/12/2026)

القاعدة: ولا متغيّر خادم، ولا Coolify. كل شي بيتحط من «الإعدادات ← الربط». ما انبعت شي لحدا، ما انلمست ميتا، ما انكتب أي مفتاح، والتجارب كلها بقاعدة تمثيلية وفخّ على `fetch`.

## جدول البنود

| # | المتغيّر | شو صار | وين بالموقع | الافتراضي | PR | شو لازم أحمد يعمل |
|---|---|---|---|---|---|---|
| 1 | `META_WRITE_MODE` (+ `META_LIVE_VERIFIED`) | مفتاح «تجريبي / حقيقي» على بطاقة ميتا، بتأكيد وسجل تدقيق؛ المتغيّر ما بيتقرا. D147 | الربط ← ميتا ← «الكتابة على ميتا» | تجريبي | #195 (اندمج) | ولا شي هلق. لما يقرّر: يلصق مفتاح ميتا، يجرّب على الحساب التجريبي، وبعدين «افتح الكتابة الحقيقية». |
| 2 | `STEP_HTTP_ALLOW` | بطاقة جديدة «الويب — المواقع المسموحة» بخانة قائمة (موقع بكل سطر): https وأسماء كاملة بس، بلا نجمة ولا IP ولا أسماء داخلية، أقصاه 40؛ بتنحفظ بالقاعدة وبتقرأها نفس الشيفرة القديمة (المتغيّر احتياط). تنفيذ الخطوة و«جرّب» بيرفضوا أي موقع مش فيها. D148 | الربط ← الويب ← «المواقع اللي الموقع بيقرا منها» | فاضية = ولا موقع مسموح | هاد الـPR (#196) | يكتب المواقع اللي بدّه الموقع يقرا منها (وبيضيف عنوان كل واحد كغرض بنظام «الويب»). إذا كان حاطط قيمة بالخادم بتضل احتياط لحد ما يكتب قائمته. |

## مفاتيح ثانية لسا بالمتغيّرات (بحث بالكود، ما انحوّلت)

اللي عندها خانة بالربط من قبل: `META_SYSTEM_USER_TOKEN` · `OMS_BASE_URL` · `OMS_TOKEN` · `OMS_EVENT_SECRET` · `WORKSPACE_BASE_URL` · `WORKSPACE_API_TOKEN` · `WORKSPACE_BOARD_ID` · `REPLIES_*` · `TELEGRAM_BOT_TOKEN` · `TELEGRAM_OWNER_CHAT_ID` · `TELEGRAM_WEBHOOK_SECRET` · `FIREBASE_*` · `ENGINE_*` · `CLAUDE_ROUTINE_*` · `DRIVE_*_FOLDER_ID` · `GOOGLE_SERVICE_ACCOUNT_JSON`.

بلا خانة (بتنقرا من المتغيّرات بس): `META_API_VERSION` · `META_DATASET_ID` · `CAPI_SEND` · `CAPI_TEST_EVENT_CODE` · `N8N_BASE_URL` · `N8N_WEBHOOK_SECRET` · `N8N_ALLOWED_PATHS` · `TELEGRAM_ALLOWED_CHAT_IDS` · `TELEGRAM_HERMES_CHAT_ID` · `HERMES_*` · `INTERNAL_MODEL_*` · `EXTERNAL_MODEL_*` · `DRIVE_REGISTER_FILE_ID` · `STUDIO_URL_ALLOW`. (وبنية الخادم: `APP_URL` · `STORAGE_DIR` · `SECRETS_MASTER_KEY` · `AUTH_*` · `DATABASE_URL` · `MOCK_MODE` · `PRIVACY_MODE`، وهدول بيضلوا للخادم بقرار D62/D136.) ما حوّلتهم لأن الأمر كان لتلاتة بعينهم؛ بتقرّر أي منهم بدك.

