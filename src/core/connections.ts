/**
 * THE CONNECTIONS PAGE, as data (D62). Which value belongs to which row, which are secrets, how each is checked — pure, so a test holds every rule. The key of one
 * of OUR systems (OMS · replies · Workspace) is made by that system, on its «توكنات الأنظمة» page: a token with named scopes and an expiry; the owner pastes it here
 * once (write-only, sealed). What has no such system — Meta's System User token, Google's service account file, an AI key — is entered the same way. Nothing here
 * ever sees a value's content beyond checking its shape.
 */
import { inspectServiceAccount } from "./service-account";
import { checkExternalModelUrl, checkInternalModelUrl, checkModelName, checkUsdPer1k } from "./model-values";
import { checkChatId, checkChatList } from "./chat-ids";
import { checkApiVersion, checkDatasetId, checkTestCode } from "./meta-values";
import { DEFAULT_API_VERSION, versionsHint } from "./meta-versions";
import { checkN8nBase, checkWebhookList } from "./n8n-paths";
import { checkHostList } from "./web-hosts";

export type FieldKind = "secret" | "file" | "text" | "url" | "hosts" | "version" | "dataset" | "code" | "names" | "origin" | "chatids" | "chatid" | "modelurl" | "modelurl_public" | "modelname" | "usd" | "driveid";

export interface ConnField {
  /** the environment variable it stands for (and the name it is stored under) */
  name: string;
  label: string;
  kind: FieldKind;
  hint?: string;
  example?: string;
}

export interface ConnRow {
  key: string;
  title: string;
  /** external = a key from a company (Meta, Google); internal = a token from one of our systems; info = nothing to enter */
  kind: "external" | "internal" | "info";
  fields: readonly ConnField[];
  /** a real read-only call exists for it */
  testable: boolean;
  note?: string;
}

export const ROWS: readonly ConnRow[] = [
  {
    key: "meta",
    title: "ميتا (System User)",
    kind: "external",
    fields: [
      { name: "META_SYSTEM_USER_TOKEN", label: "توكن المستخدم النظامي", kind: "secret", hint: "من Business Settings ← System Users. بيظهر مرة وحدة عند ميتا." },
      { name: "META_API_VERSION", label: "إصدار ميتا (اختياري)", kind: "version", example: DEFAULT_API_VERSION, hint: `${versionsHint()} بتغيّره بس إذا ميتا طلبت.` },
      { name: "META_DATASET_ID", label: "معرّف مجموعة بيانات الأحداث (اختياري)", kind: "dataset", example: "123456789012345", hint: "من مدير الأحداث عند ميتا. إذا تركته فاضي بياخد أول وحدة انسحبت من الحساب. مش سرّ." },
      { name: "CAPI_TEST_EVENT_CODE", label: "كود تجربة الأحداث (اختياري)", kind: "code", example: "TEST12345", hint: "من تبويب «Test Events» عند ميتا. إذا انكتب، كل حدث بينبعت بيطلع بالتجربة بس عند ميتا. مش سرّ." },
    ],
    testable: true,
    note: "الكتابة على ميتا تجريبية دايماً لحد ما تفتحها إنت من تحت (تجريبي / حقيقي). وإرسال أحداث الشراء لميتا مطفي لحد ما تفتحه إنت من تحت.",
  },
  {
    key: "drive",
    title: "جوجل درايف (Service Account)",
    kind: "external",
    fields: [
      { name: "GOOGLE_SERVICE_ACCOUNT_JSON", label: "ملف الـService Account (JSON)", kind: "file", hint: "ارفع الملف اللي نزّلته من جوجل أو الصق محتواه. بينحفظ مشفّر وما بينعرض ولا بينرجع — بيبين بس إيميل الحساب." },
      { name: "DRIVE_PRODUCTS_FOLDER_ID", label: "مجلد «المنتجات» (الوارد)", kind: "text", example: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", hint: "معرّف المجلد من رابطه. مش سرّ." },
      { name: "DRIVE_PRODUCTION_FOLDER_ID", label: "مجلد مكتبة الفيديوهات", kind: "text", example: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345" },
      { name: "DRIVE_STUDIO_FOLDER_ID", label: "مجلد الاستوديو", kind: "text", example: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345" },
      { name: "DRIVE_REGISTER_FILE_ID", label: "ملف سجلّك (اختياري)", kind: "driveid", example: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", hint: "معرّف ملف السجل (CSV أو Sheet) من رابطه، إذا اسمه مش الاسم المعتاد. لازم مشارك مع إيميل الحساب. مش سرّ." },
      { name: "STUDIO_URL_ALLOW", label: "مواقع تنزيل فيديوهات الاستوديو (اختياري)", kind: "hosts", example: "cdn.example.com", hint: "موقع بكل سطر، باسمه الكامل، https بس. إذا كتبت قائمة الموقع بينزّل من هدول بس؛ إذا تركتها فاضية بينزّل من أي موقع عام (أبداً من عنوان داخلي)." },
    ],
    testable: true,
  },
  {
    key: "oms",
    title: "الـOMS",
    kind: "internal",
    fields: [
      { name: "OMS_BASE_URL", label: "عنوان الـOMS", kind: "url", example: "https://crm.zakiai.io" },
      { name: "OMS_TOKEN", label: "توكن النظام", kind: "secret", hint: "من الـOMS ← الإعدادات ← توكنات الأنظمة ← «الميديا باير». صلاحياته: قراءة المنتجات والعروض · قراءة تكلفة المنتج وأجرة التوصيل والإرجاع ومدة المخزون · قراءة مصدر الطلبات وحالتها · قراءة صرف الإعلانات · الإشعارات." },
      { name: "OMS_EVENT_SECRET", label: "سرّ توقيع أحداث الـOMS (اختياري)", kind: "secret", hint: "بيطلع مع التوكن. بيوقّع حدث «اوقف» اللي بيبعته الـOMS لنا." },
    ],
    testable: true,
  },
  {
    key: "replies",
    title: "نظام الردود",
    kind: "internal",
    fields: [
      { name: "REPLIES_BASE_URL", label: "عنوان نظام الردود", kind: "url", example: "https://chat.zakiai.io" },
      { name: "REPLIES_ACCOUNT_ID", label: "رقم الحساب (إذا مش 1)", kind: "text", example: "1", hint: "الرقم اللي بالرابط بعد accounts. إذا تركته فاضي = 1." },
      { name: "REPLIES_TOKEN", label: "توكن المستخدم", kind: "secret", hint: "من Chatwoot ← صورتك ← Profile settings ← Access Token. المستخدم لازم يكون بكل الصناديق، و«مدير» عشان أوقات الرد." },
    ],
    testable: true,
  },
  {
    key: "workspace",
    title: "Zaki Workspace",
    kind: "internal",
    fields: [
      { name: "WORKSPACE_BASE_URL", label: "عنوان Workspace", kind: "url", example: "https://workspace.zakiai.io" },
      { name: "WORKSPACE_BOARD_ID", label: "اللوح (إذا في أكتر من وحد)", kind: "text", example: "brd_example" },
      { name: "WORKSPACE_API_TOKEN", label: "توكن النظام", kind: "secret", hint: "من Workspace ← توكنات الأنظمة، نظام «الميديا باير». نفس المفتاح بينشر كروت المهام وبينقلها وبيقرا السجل وأرقام الناس. «اختبر الربط» بيقرا بس ولا بيعمل كرت." },
    ],
    testable: true,
  },
  {
    key: "mashhad",
    title: "المشهد (الفيديوهات الجاهزة)",
    kind: "internal",
    fields: [
      { name: "MASHHAD_BASE_URL", label: "عنوان باب القراءة عند المشهد", kind: "url", example: "https://mashhad.example.com", hint: "العنوان بتكتبو إنت هون بس، والموقع ما بياخد عنوان من أي رد." },
      { name: "MASHHAD_API_TOKEN", label: "مفتاح القراءة", kind: "secret", hint: "من المشهد: مفتاح للميديا باير بيقرا بس." },
    ],
    testable: false,
    note: "باب القراءة عند المشهد لسا مش موجود: لما ينفتح الموقع بيسجّل الفيديوهات الجاهزة منو بأوقات تكتبها إنت (الإعدادات ← متقدّم ← الأتمتة).",
  },
  {
    key: "n8n",
    title: "n8n (تنفيذ الخطوات)",
    kind: "internal",
    fields: [
      { name: "N8N_BASE_URL", label: "عنوان n8n", kind: "origin", example: "https://n8n.example.com", hint: "عنوان موقع n8n بس، بلا مسار. https لازم." },
      { name: "N8N_WEBHOOK_SECRET", label: "كلمة سر التوقيع", kind: "secret", hint: "نفس الكلمة اللي حاططها بـn8n. الموقع بيوقّع فيها كل نداء، وn8n بيرفض أي نداء مش موقّع. بتنحفظ مشفّرة." },
      { name: "N8N_ALLOWED_PATHS", label: "الـ webhooks المسموحة", kind: "names", example: "daily-ops", hint: "اسم بكل سطر (اللي بعد /webhook/ بـn8n): حروف إنجليزي وأرقام وشرطات. الموقع ما بينادي أي اسم مش هون." },
      { name: "N8N_API_KEY", label: "مفتاح n8n (API)", kind: "secret", hint: "من n8n ← Settings ← n8n API ← Create an API key. بنستعمله لقراءة قائمة الفلوهات بس (ما بيكتب ولا بيشغّل شي). بينحفظ مشفّر." },
    ],
    testable: true,
    note: "«اختبر الربط» بيسأل n8n إذا شغّال، وإذا كتبت مفتاح n8n بيقرا قائمة الفلوهات (قراءة بس) ليتأكد إنو المفتاح مقبول. ما بينادي ولا webhook ولا بيشغّل ولا فلو.",
  },
  {
    key: "web",
    title: "الويب — المواقع المسموحة",
    kind: "internal",
    fields: [{ name: "STEP_HTTP_ALLOW", label: "المواقع اللي الموقع بيقرا منها", kind: "hosts", example: "api.example.com", hint: "موقع بكل سطر، باسمه الكامل. https بس، وبلا نجمة وبلا أرقام. الموقع ما بيقرا من أي عنوان مش هون." }],
    testable: false,
    note: "الموقع ما بيقرا ولا بيبعت لأي موقع مش بهالقائمة، لا بتشغيل المهام ولا بالتجربة. بتضيف عنوان الموقع نفسه كغرض بنظام «الويب».",
  },
  {
    key: "firebase",
    title: "إشعارات الجوال (Firebase)",
    kind: "external",
    fields: [
      { name: "FIREBASE_API_KEY", label: "apiKey (من «تطبيق ويب» بمشروعك)", kind: "text", example: "AIzaSy-example", hint: "مش سرّ — بيوصل للمتصفح." },
      { name: "FIREBASE_PROJECT_ID", label: "projectId", kind: "text", example: "my-project-12345", hint: "مش سرّ." },
      { name: "FIREBASE_MESSAGING_SENDER_ID", label: "messagingSenderId", kind: "text", example: "123456789012", hint: "مش سرّ." },
      { name: "FIREBASE_APP_ID", label: "appId", kind: "text", example: "1:123456789012:web:abc123", hint: "مش سرّ." },
      { name: "FIREBASE_VAPID_KEY", label: "المفتاح العام (Web Push certificates)", kind: "text", hint: "من Cloud Messaging ← Web Push certificates. مفتاح عام، مش سرّ." },
      { name: "FIREBASE_SERVICE_ACCOUNT_JSON", label: "ملف الـService Account (JSON)", kind: "file", hint: "سرّي: ارفعه مرة وما بيرجع يظهر. من Project settings ← Service accounts." },
      { name: "FIREBASE_ANDROID_APP_ID", label: "appId تطبيق الأندرويد (اختياري)", kind: "text", example: "1:123456789012:android:abc123", hint: "من Firebase ← إضافة تطبيق أندرويد باسم app.zaki.task ← App ID. مش سرّ. بدونه تطبيق الأندرويد ما بيستلم رنّة." }
    ],
    testable: true,
    note: "بلا هالست ما بتوصل إشعارات للجوال: بتضل بالجرس بالموقع بس. كل القيم بتنلصق هون بالموقع، مش بإعدادات السيرفر.",
  },
  // «المحرّك — سيرفري (DeepSeek)» is gone from this screen by the owner's order: ENGINE_* are read from the server environment only.
  {
    key: "model_internal",
    title: "النموذج الداخلي (على جهازك)",
    kind: "external",
    fields: [
      { name: "INTERNAL_MODEL_BASE_URL", label: "عنوان النموذج الداخلي", kind: "modelurl", example: "http://ollama:11434/v1", hint: "نموذجك على شبكتك (Ollama أو vLLM). العنوان بينتهي بـ v1." },
      { name: "INTERNAL_MODEL_NAME", label: "اسم النموذج (اختياري)", kind: "modelname", example: "qwen3:4b-instruct-2507-q4_K_M", hint: "إذا تركته فاضي الموقع بيستعمل الاسم الافتراضي اللي بالكود." },
      { name: "INTERNAL_MODEL_KEY", label: "المفتاح (إذا نموذجك بيطلب)", kind: "secret", hint: "اختياري. بينحفظ مشفّر وما بيرجع." },
    ],
    testable: true,
    note: "المحلّلات اللي بتتعامل مع الأسماء بتضل عالنموذج الداخلي بس، ولا شي من بيانات الزبائن بيروح لأي نموذج.",
  },
  {
    key: "model_external",
    title: "نموذج خارجي (اختياري)",
    kind: "external",
    fields: [
      { name: "EXTERNAL_MODEL_BASE_URL", label: "عنوان النموذج الخارجي", kind: "modelurl_public", example: "https://api.example.com/v1", hint: "https بس واسم موقع عام. بينتهي بـ v1." },
      { name: "EXTERNAL_MODEL_NAME", label: "اسم النموذج", kind: "modelname", example: "vendor/model-name", hint: "اسمه عند المزوّد." },
      { name: "EXTERNAL_MODEL_KEY", label: "مفتاح النموذج الخارجي", kind: "secret", hint: "بينحفظ مشفّر وما بيرجع. بلا مفتاح ما بيشتغل." },
      { name: "EXTERNAL_MODEL_USD_PER_1K", label: "سعر تقديري لكل ألف توكن (اختياري)", kind: "usd", example: "0.002", hint: "بالدولار، لتقدير كلفة الجواب الخارجي. الافتراضي 0.002." },
    ],
    testable: true,
    note: "وضع الخصوصية (internal_only) لسا بيوقّف الخارجي كله، وكل رسالة بتمرّ على فلتر الخصوصية قبل ما تطلع. هالبطاقة ما بتغيّر شي من هالحماية.",
  },
  {
    key: "routine",
    title: "منفّذ Claude",
    kind: "external",
    fields: [
      { name: "CLAUDE_ROUTINE_URL", label: "عنوان التشغيل (Fire URL)", kind: "url", example: "https://api.anthropic.com/v1/claude_code/routines/trig_example/fire", hint: "من claude.ai/code/routines ← المنفّذ ← Trigger: API ← انسخ العنوان متل ما هو." },
      { name: "CLAUDE_ROUTINE_TOKEN", label: "توكن المنفّذ", kind: "secret", hint: "نفس الصفحة ← Generate token. بيظهر عند Claude مرة وحدة." },
      { name: "CLAUDE_ROUTINE_DAILY_CAP", label: "حدّي لليوم (اختياري)", kind: "text", example: "40", hint: "أكتر عدد تشغيلات باليوم. حد Claude الموثّق: 30 بالساعة." },
    ],
    testable: false,
    note: "تجربة الربط: زر «جرّب تشغيل واحد» على أي مهمة لـClaude. التشغيل بيصير على سيرفرات Claude، مش على كمبيوترك.",
  },
  {
    key: "telegram",
    title: "تيليجرام",
    kind: "external",
    note: "التنبيهات وتقرير الصبح بتنبعت لمحادثتك. أمر «اوقف» بيرجع للموقع. الصرف وزيادة الميزانية بتضل بموافقة من الموقع دايماً.",
    fields: [
      { name: "TELEGRAM_BOT_TOKEN", label: "مفتاح البوت (Token)", kind: "secret", hint: "من تيليجرام: افتح @BotFather ← اكتب /mybots ← اختار البوت ← API Token ← انسخه (شكله 123456789:AA…). بوت جديد: /newbot." },
      { name: "TELEGRAM_OWNER_CHAT_ID", label: "رقم محادثتك", kind: "text", example: "123456789", hint: "ابعت أي رسالة للبوت أول، وبعدين ابعت رسالة لـ@userinfobot وهو بيرد برقمك (Id). البوت ما بيحكي إلا مع هالمحادثة." },
      { name: "TELEGRAM_WEBHOOK_SECRET", label: "كلمة سر الاستقبال (بتتولّد لحالها)", kind: "secret", hint: "بتنعمل لحالها أول ما تحفظ مفتاح البوت. بتحتاجها بس إذا بدك تغيّرها." },
      { name: "TELEGRAM_ALLOWED_CHAT_IDS", label: "محادثات تانية بتحكي مع البوت (اختياري)", kind: "chatids", example: "-1001234567890", hint: "رقم بكل سطر (المجموعة رقمها بيبدأ بـ -). هدول بس بيقدروا يبعتوا «اوقف» وأمثالها؛ الصرف ما بينعمل من تيليجرام لأي حدا. هاد ما بيغيّر وين بتوصل التنبيهات: دايماً لمحادثتك." },
    ],
    testable: true,
  },
  {
    key: "hermes",
    title: "هيرمز (طلبات الفيديو)",
    kind: "internal",
    fields: [
      { name: "HERMES_BASE_URL", label: "عنوان هيرمز", kind: "url", example: "https://hermes.example.com", hint: "عنوان هيرمز على سيرفرك. الموقع بيبعت له طلبات الفيديو (هوكات · سيناريو · تيست · تعب) على هالعنوان. https لازم." },
      { name: "HERMES_TOKEN", label: "مفتاح هيرمز", kind: "secret", hint: "المفتاح اللي هيرمز بيطلبه من الموقع. بينحفظ مشفّر وما بيرجع يظهر." },
      { name: "TELEGRAM_HERMES_CHAT_ID", label: "رقم محادثة هيرمز بتيليجرام (بديل)", kind: "chatid", example: "-1001234567890", hint: "إذا هيرمز بيستلم طلباته بمحادثة تيليجرام بدل العنوان. محادثة إلو لحاله، مش محادثتك. بيستعمل بوت تيليجرام اللي بالبطاقة اللي فوق." },
    ],
    testable: true,
    note: "هيرمز شغّال على سيرفرك. هالبطاقة بتحفظ بس طريق وصول طلبات الفيديو له، وما بتغيّر وين بتوصل أي تنبيه. «اختبر الربط» بيقرا بس: ما بيبعت طلب ولا رسالة.",
  },
  { key: "assistant", title: "مفتاح الذكاء الاصطناعي (Claude)", kind: "info", fields: [], testable: false, note: "من «ربط مفتاح Claude» تحت." },
];

/**
 * THE SIMPLE PAGE'S WORDS (the «الربط» list): per system, its short Arabic name, ONE sentence of what it does, the fields that are only extras (folded under «خيارات إضافية»),
 * and the short numbered steps for «كيف بجيبه؟». Words only — no behaviour: what is saved, where, and how it is checked is `ROWS` and `saveField`, untouched.
 */
export interface SystemWords {
  name: string;
  says: string;
  /** the names of the fields that are not needed to make the link work */
  extra: readonly string[];
  steps: readonly string[];
}

export const SYSTEM_WORDS: Readonly<Record<string, SystemWords>> = {
  meta: {
    name: "ميتا",
    says: "بيسحب الصرف والنتائج من حساباتك الإعلانية، وبينفّذ تغييرات الحملات بعد موافقتك.",
    extra: ["META_API_VERSION", "META_DATASET_ID", "CAPI_TEST_EVENT_CODE"],
    steps: ["افتح Business Settings عند ميتا ← System Users.", "اعمل توكن للمستخدم النظامي (بيظهر مرة وحدة، انسخه فوراً).", "الصقه بالخانة تحت واضغط «احفظ»، وبعدها «اختبر»."],
  },
  oms: {
    name: "الـOMS",
    says: "بيجيب الطلبات الحقيقية (المؤكد والمسلّم). عليها بنقرر.",
    extra: ["OMS_EVENT_SECRET"],
    steps: ["افتح الـOMS ← الإعدادات ← توكنات الأنظمة.", "اعمل توكن لنظام «الميديا باير» وانسخه.", "اكتب عنوان الـOMS والصق التوكن، واضغط «احفظ»."],
  },
  mashhad: {
    name: "المشهد",
    says: "الموقع بيقرا منو الفيديوهات اللي خلّصوها (قراءة بس)، وبيسجّل النهائي منها «جاهز» ببنك الموقع.",
    extra: [],
    steps: ["اكتب عنوان باب القراءة عند المشهد (لما ينفتح).", "الصق مفتاح القراءة اللي بيعطيك ياه، واضغط «احفظ».", "اكتب أوقات التسجيل من الإعدادات ← متقدّم ← الأتمتة."],
  },
  workspace: {
    name: "Workspace",
    says: "بيدفع مهام الفريق لكروتهم وبيرجّع «خلص» لما يخلصوها.",
    extra: ["WORKSPACE_BOARD_ID"],
    steps: ["افتح Workspace ← توكنات الأنظمة.", "اعمل توكن لنظام «الميديا باير» وانسخه.", "اكتب عنوان Workspace والصق التوكن، واضغط «احفظ»."],
  },
  telegram: {
    name: "تيليجرام",
    says: "بتوصلك التنبيهات وتقرير الصبح، وأمر «اوقف» بيرجع للموقع.",
    extra: ["TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_ALLOWED_CHAT_IDS"],
    steps: ["افتح @BotFather واكتب /mybots، اختار البوت ← API Token وانسخه (بوت جديد: /newbot).", "ابعت أي رسالة للبوت، وبعدين ابعت رسالة لـ@userinfobot وهو بيرد برقمك.", "الصق المفتاح والرقم واضغط «احفظ»."],
  },
  drive: {
    name: "جوجل درايف",
    says: "بيستلم الفيديوهات وبيرتّب مكتبتك من مجلدات درايف.",
    extra: ["DRIVE_PRODUCTION_FOLDER_ID", "DRIVE_STUDIO_FOLDER_ID", "DRIVE_REGISTER_FILE_ID", "STUDIO_URL_ALLOW"],
    steps: ["نزّل ملف الـService Account (JSON) من جوجل وارفعه هون.", "شارك مجلداتك مع إيميل الحساب (بيظهر بعد ما ترفع الملف).", "الصق معرّف مجلد «المنتجات» من رابطه، واضغط «احفظ»."],
  },
  replies: {
    name: "نظام الردود",
    says: "بيعرف قديش قدرة الفريق عالرد، وبيوقف تكبير الرسائل لما الردود تتأخر.",
    extra: ["REPLIES_ACCOUNT_ID"],
    steps: ["افتح Chatwoot، اضغط صورتك ← Profile settings.", "انسخ الـAccess Token (لازم يكون المستخدم بكل الصناديق ومدير).", "اكتب عنوان نظام الردود والصق التوكن، واضغط «احفظ»."],
  },
  firebase: {
    name: "إشعارات الجوال",
    says: "بتوصلك الإشعارات عجوالك حتى لو الموقع مسكّر.",
    extra: ["FIREBASE_ANDROID_APP_ID"],
    steps: ["افتح مشروعك بـFirebase ← تطبيق ويب، وانسخ apiKey وprojectId وmessagingSenderId وappId.", "من Cloud Messaging ← Web Push certificates انسخ المفتاح العام.", "من Project settings ← Service accounts نزّل ملف JSON وارفعه هون."],
  },
  n8n: {
    name: "n8n",
    says: "بينفّذ خطوات المهام اللي بتحتاج أتمتة برّا الموقع.",
    extra: [],
    steps: ["اكتب عنوان n8n (https، بلا مسار).", "اكتب نفس كلمة السر اللي حاططها بـn8n للتوقيع.", "من n8n ← Settings ← n8n API اعمل مفتاح جديد والصقه (للقراءة بس).", "اكتب اسم كل webhook مسموح بسطر، واضغط «احفظ» ثم «اختبر»."],
  },
  routine: {
    name: "منفّذ Claude",
    says: "بيشغّل مهام Claude بمواعيدها.",
    extra: ["CLAUDE_ROUTINE_DAILY_CAP"],
    steps: ["افتح claude.ai/code/routines ← المنفّذ ← Trigger: API وانسخ العنوان.", "من نفس الصفحة اضغط Generate token وانسخه (بيظهر مرة وحدة).", "الصق العنوان والتوكن، واضغط «احفظ»."],
  },
  model_internal: {
    name: "النموذج الداخلي",
    says: "نموذج ذكاء شغّال عندك على جهازك، وما بيطلع منه شي لبرّا.",
    extra: ["INTERNAL_MODEL_NAME", "INTERNAL_MODEL_KEY"],
    steps: ["شغّل نموذجك على شبكتك (Ollama أو vLLM).", "اكتب عنوانه، بينتهي بـ v1.", "اضغط «احفظ»."],
  },
  model_external: {
    name: "نموذج خارجي",
    says: "نموذج ذكاء من شركة تانية للتحليل والكتابة، بلا أي بيانات زبائن.",
    extra: ["EXTERNAL_MODEL_USD_PER_1K"],
    steps: ["خذ العنوان واسم النموذج والمفتاح من الشركة اللي بتزوّدك.", "العنوان https وبينتهي بـ v1.", "الصقهم واضغط «احفظ»."],
  },
  web: {
    name: "مواقع الويب",
    says: "المواقع اللي الموقع مسموح يقرا منها بمهامه.",
    extra: [],
    steps: ["اكتب موقع بكل سطر، باسمه الكامل.", "https بس، وبلا نجمة وبلا أرقام.", "اضغط «احفظ»."],
  },
  hermes: {
    name: "هيرمز",
    says: "بيوصّل طلبات الفيديو لهيرمز.",
    extra: ["TELEGRAM_HERMES_CHAT_ID"],
    steps: ["اكتب عنوان هيرمز على سيرفرك (https).", "اكتب المفتاح اللي هيرمز بيطلبه.", "أو، بدل العنوان، اكتب رقم محادثة هيرمز بتيليجرام."],
  },
};

/** Every name a person may write from the site. Anything else (the Meta write locks, MOCK_MODE, the master key itself) stays in Coolify. */
export const FIELD_NAMES: readonly string[] = ROWS.flatMap((r) => r.fields.map((f) => f.name));
export const fieldOf = (name: string): ConnField | undefined => ROWS.flatMap((r) => r.fields).find((f) => f.name === name);
export const rowOf = (key: string): ConnRow | undefined => ROWS.find((r) => r.key === key);
export const rowOfField = (name: string): ConnRow | undefined => ROWS.find((r) => r.fields.some((f) => f.name === name));

/** The keys that belong to an address: the secrets of the same row. A key is only meant for the host it was made for, so changing the address ends their pairing. */
/** the kinds that are an address a key was made for */
const isAddressKind = (k: FieldKind | undefined): boolean => k === "url" || k === "modelurl" || k === "modelurl_public";
export const pairedSecrets = (urlField: string): string[] => (isAddressKind(fieldOf(urlField)?.kind) ? (rowOfField(urlField)?.fields ?? []) : []).filter((x) => x.kind === "secret").map((x) => x.name);

/** The host part of an address (scheme + host + port), or null when it is not one. */
export function originOf(value: string | undefined | null): string | null {
  try {
    return new URL((value ?? "").trim()).origin.toLowerCase();
  } catch {
    return null;
  }
}


const SECRET_KINDS: readonly FieldKind[] = ["secret", "file"];
export const isSecretField = (f: ConnField): boolean => SECRET_KINDS.includes(f.kind);

export type Checked = { ok: true; value: string } | { ok: false; error: string };

/** What a value must look like before it is stored. The message is for the owner and never repeats the value. */
export function checkValue(f: ConnField, raw: unknown): Checked {
  if (typeof raw !== "string") return { ok: false, error: "القيمة لازم تكون نص" };
  const v = raw.trim();
  if (!v) return { ok: false, error: "اكتب القيمة (أو اضغط «امسح» لإزالتها)" };
  switch (f.kind) {
    case "secret":
      if (v.length < 8 || v.length > 4000) return { ok: false, error: "المفتاح قصير أو طويل بزيادة" };
      if (/\s/.test(v)) return { ok: false, error: "المفتاح ما بيحتوي مسافات أو سطور — انسخه من جديد" };
      return { ok: true, value: v };
    case "file": {
      // a service-account file: the real thing, pasted or uploaded as JSON (it is sealed; nothing of it is ever repeated)
      const r = inspectServiceAccount(v);
      return r.ok ? { ok: true, value: v } : { ok: false, error: r.error };
    }
    case "url": {
      let u: URL;
      try {
        u = new URL(v);
      } catch {
        return { ok: false, error: "العنوان مش صحيح (اكتبه كامل مع https://)" };
      }
      const local = u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
      if (u.protocol !== "https:" && !local) return { ok: false, error: "العنوان لازم https" };
      if (u.username || u.password || u.search || u.hash) return { ok: false, error: "العنوان بلا مستخدم أو كلمة سر أو علامات" };
      return { ok: true, value: u.origin + u.pathname.replace(/\/+$/, "") };
    }
    case "hosts": {
      const r = checkHostList(v);
      return r.ok ? { ok: true, value: r.hosts.join(",") } : { ok: false, error: r.error };
    }
    case "version":
      return checkApiVersion(v);
    case "dataset":
      return checkDatasetId(v);
    case "code":
      return checkTestCode(v);
    case "origin":
      return checkN8nBase(v);
    case "names": {
      const r = checkWebhookList(v);
      return r.ok ? { ok: true, value: r.names.join(",") } : { ok: false, error: r.error };
    }
    case "chatids": {
      const r = checkChatList(v);
      return r.ok ? { ok: true, value: r.ids.join(",") } : { ok: false, error: r.error };
    }
    case "chatid": {
      const r = checkChatId(v);
      return r.ok ? { ok: true, value: r.id } : { ok: false, error: r.error };
    }
    case "modelurl":
      return checkInternalModelUrl(v);
    case "modelurl_public":
      return checkExternalModelUrl(v);
    case "modelname":
      return checkModelName(v);
    case "usd":
      return checkUsdPer1k(v);
    case "driveid":
      if (!/^[A-Za-z0-9_-]{10,100}$/.test(v)) return { ok: false, error: "معرّف الملف حروف وأرقام وشرطة بس (الجزء الطويل من رابطه)" };
      return { ok: true, value: v };
    case "text":
      if (!/^[A-Za-z0-9_.:\/-]{1,128}$/.test(v)) return { ok: false, error: "المعرّف حروف وأرقام ونقطة وشرطة بس" };
      return { ok: true, value: v };
  }
}

/** The only part of a secret that stays readable: its last four characters (a file shows none). */
export const last4Of = (f: ConnField, value: string): string | null => (f.kind === "secret" ? value.slice(-4) : null);

// ── the in-process overlay: an in-app value wins, the environment is the fallback, a deleted value gives the environment back ──

export type EnvLike = Record<string, string | undefined>;
export interface OverlayState {
  /** what the environment held before the first overlay of that name (undefined = it held nothing) */
  originals: Map<string, string | undefined>;
  applied: Set<string>;
}
export const newOverlay = (): OverlayState => ({ originals: new Map(), applied: new Set() });

/** Puts `values` over `env`; a name that was overlaid before and is gone now gets its original back. Returns what changed. */
export function applyOverlay(env: EnvLike, state: OverlayState, values: Readonly<Record<string, string>>): { set: string[]; restored: string[] } {
  const set: string[] = [];
  const restored: string[] = [];
  for (const [name, value] of Object.entries(values)) {
    if (!state.originals.has(name)) state.originals.set(name, env[name]);
    if (env[name] !== value) set.push(name);
    env[name] = value;
    state.applied.add(name);
  }
  for (const name of [...state.applied]) {
    if (name in values) continue;
    const orig = state.originals.get(name);
    if (orig === undefined) delete env[name];
    else env[name] = orig;
    state.applied.delete(name);
    state.originals.delete(name);
    restored.push(name);
  }
  return { set, restored };
}

/** Where a value comes from now: the site, Coolify, or nowhere. */
export function sourceOf(name: string, saved: ReadonlySet<string>, env: EnvLike, state: OverlayState): "app" | "env" | "none" {
  if (saved.has(name)) return "app";
  const base = state.originals.has(name) ? state.originals.get(name) : env[name];
  return base?.trim() ? "env" : "none";
}

/** A reason in the owner's words for a failed test, from a status code only (no body, no echo). */
export function statusWords(status: number, what: string): string {
  if (status === 401) return `${what} رفض المفتاح (انتهى أو انسحب) — اعمل توكن جديد والصقه`;
  if (status === 403) return `${what} قبل المفتاح بس ما إله صلاحية لهالطلب`;
  if (status === 404) return `${what}: العنوان أو المورد مش موجود`;
  if (status === 429) return `${what}: كتير طلبات — جرّب بعد شوي`;
  if (status >= 500) return `${what} ما ردّ منيح (${status})`;
  return `${what} ردّ غير متوقع (${status})`;
}
