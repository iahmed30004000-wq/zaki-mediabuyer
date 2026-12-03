import { CLAUDE, HERMES, MUSE, SITE, titlesHash, type ChainStep, type JobChain } from "../job-chains";

/**
 * THE SEEDED JOBS as chains of pieces (T8 · D161) — the 16 jobs of `SEED_WORKFLOWS` (src/core/workflow.ts). Their original steps are in this public repo already, so the proof that a job is still the original is the hash of those
 * titles (the test checks every hash against the real seed drawings). Every number of the rules (the stop line, the scale line, the caps, the safety limits, the stock bands) lives in «مرجع القواعد»: NONE is written here. Reading
 * the site's own numbers is the site's (a real read, «—» for what is not known); judging and writing are model work and stay handoffs (Claude / Muse / Hermes) with the right doer; any change on Meta is a PROPOSAL through the change
 * set (the model never touches Meta); a stop is the only automatic move, and raising spend or changing the rules waits behind the owner's approval.
 */
const NOTIFY: ChainStep = { id: "notify", piece: "notify", slots: { how: "برنّة" }, doer: SITE };
const numbers = (id: string): ChainStep => ({ id, piece: "read", slots: { sys: "mediabuyer", what: "أرقام اليوم" }, doer: SITE });

const seed = (key: string, titles: readonly string[], steps: readonly ChainStep[], undef: readonly string[] = []): JobChain => ({ key, fromHash: titlesHash(titles), steps, undefined: undef });
const T = "تبليغ المالك";

export const seedChains: readonly JobChain[] = [
  seed("daily-check", ["قراءة مدير الإعلانات والـ OMS", "مقارنة الأرقام بالقواعد", T], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اليوم" }, doer: SITE },
    { id: "check", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "تنبيهات بس، ولا تغيير بالنهار. الرقم من القواعد، مش من راسك." },
    NOTIFY,
  ]),
  seed("night-round", ["قراءة آخر 3 أيام كاملة", "فوق نقطة التعادل؟ تحت الهدف؟", "إيقاف حسب القواعد", "تكبير ضمن السقف", "أي شي برّا القواعد (رفع السقف…)", T], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "أرقام المجموعات والإعلانات لآخر أيام كاملة" }, doer: CLAUDE, desc: "أيام كاملة بس. أول يوم لأي مجموعة بيتجاهل." },
    { id: "judge", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "فوق نقطة التعادل ولا تحت الهدف، بأرقام القواعد. الرقم الناقص بيسكّت خطوته." },
    { id: "pause", piece: "act", slots: { sys: "adsmanager", what: "إيقاف حسب قاعدة الإيقاف" }, doer: CLAUDE, desc: "اقتراح بس بمجموعة تغييرات الموقع (ما بتلمس ميتا). إذا ما انفّذ: تنبيه للمالك." },
    { id: "gate", piece: "approve", slots: { text: "أي شي برّا القواعد (رفع السقف…)" }, otherwise: "وقّف" },
    { id: "scale", piece: "act", slots: { sys: "adsmanager", what: "تكبير ضمن قاعدة التكبير والسقف" }, doer: CLAUDE, desc: "اقتراح بس بمجموعة التغييرات، وبعد الموافقة." },
    NOTIFY,
  ]),
  seed("product-tests", ["قراءة أرقام الاختبارات", "الحكم حسب قاعدة الاختبار", T], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اختبارات المنتجات" }, doer: CLAUDE },
    { id: "judge", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "قاعدة اختبار المنتج الجديد: أول يوم بيتجاهل، وبعدين الحكم بالأيام. الرابح بيوقف لحد التصنيع." },
    NOTIFY,
  ]),
  seed("video-collection", ["قراءة مجلدات الفيديوهات النهائية", "تسجيلها ببنك الفيديوهات", T], [
    { id: "read", piece: "watch", slots: { sys: "drive", what: "مجلدات الفيديوهات النهائية" }, doer: SITE },
    { id: "push", piece: "save", slots: { sys: "videobank", what: "الفيديوهات الجديدة" }, doer: CLAUDE, desc: "سجّلها ببنك الفيديوهات. قراءة بس من درايف، ولا تعديل على الفيديوهات." },
    NOTIFY,
  ], ["رابط مجلدات الفيديوهات النهائية بأغراض نظام «Google Drive»"]),
  seed("team-round", ["قراءة مهام Workspace والمحادثة", "تحديث المهام الواقفة"], [
    { id: "read", piece: "read", slots: { sys: "workspace", what: "مهام Workspace والمحادثة" }, doer: CLAUDE },
    { id: "tasks", piece: "act", slots: { sys: "mediabuyer", what: "تحويل الواقف لمهمة بالمهام ومين بيكمّلها" }, doer: CLAUDE },
  ]),
  seed("manager-comment", ["كتابة تعليق اليوم", T], [
    numbers("numbers"),
    { id: "write", piece: "write", slots: { kind: "تقرير قصير" }, doer: CLAUDE, desc: "تعليق اليوم للمدير بالأرقام اللي قدامك بس." },
    { id: "notify", piece: "msg", gap: "لمين تنبعت (المدير) وعلى أي تطبيق", doer: SITE },
  ], ["مين المدير وعلى أي تطبيق بينبعتله التعليق"]),
  seed("review-fixes", ["قراءة الإعلانات المرفوضة وأسبابها", "تجهيز مسودة الطعن", "الطعن والإرسال"], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "الإعلانات المرفوضة وأسبابها" }, doer: CLAUDE },
    { id: "draft", piece: "write", slots: { kind: "رسالة" }, doer: CLAUDE, desc: "مسودة الطعن بس. بلا إرسال." },
    { id: "person", piece: "hand", slots: { actor: "owner", dur: "eod" }, doer: { key: "owner", kind: "person" }, desc: "الطعن والإرسال بإيد شخص، مش بإيد الوكيل." },
  ]),
  seed("hermes-requests", ["تجهيز الطلب (JOB + السيناريو + الأرقام)", "هيرمز بينفّذ الطلب", T], [
    { id: "task", piece: "write", slots: { kind: "قائمة" }, doer: CLAUDE, desc: "جهّز الطلب: رقم المهمة، السيناريو، والأرقام. رابح تعبان: طلب هوكات. رابح جديد: طلب سيناريوهات." },
    { id: "hermes", piece: "hand", slots: { actor: "hermes", dur: "eod" }, doer: HERMES, desc: "هيرمز بينفّذ الطلب وبيرجع «تم»." },
    NOTIFY,
  ]),
  seed("tinnitus-experiment", ["متابعة يومية", "الحكم بآخر يوم", T], [
    { id: "track", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اختبارات المنتجات" }, doer: CLAUDE, desc: "متابعة يومية للتجربة." },
    { id: "verdict", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "الحكم بآخر يوم من الطلبات الحقيقية بالـOMS." },
    NOTIFY,
  ]),
  seed("leak-plan", ["قراءة أرقام التأكيد والتسليم", "تحديث لوحة سدّ التسريب", T], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اليوم" }, doer: SITE },
    { id: "report", piece: "act", slots: { sys: "mediabuyer", what: "تحديث لوحة سدّ التسريب" }, doer: CLAUDE },
    NOTIFY,
  ]),
  seed("basha-parcels", ["قراءة طرود الباشا", "تجهيز القائمة"], [
    { id: "read", piece: "read", slots: { sys: "orders", what: "طرود الباشا المتأخرة والمرتجعة" }, doer: CLAUDE },
    { id: "list", piece: "write", slots: { kind: "قائمة" }, doer: CLAUDE, desc: "قائمة الطرود للمتابعة. بلا أسماء ولا هواتف." },
  ]),
  seed("breakeven-refresh", ["حساب التعادل من الأرقام الحقيقية", "تغيير نقطة التعادل بالقواعد"], [
    { id: "calc", piece: "write", slots: { kind: "تقرير قصير" }, doer: CLAUDE, desc: "اقترح نقطة التعادل لكل منتج من الأرقام الحقيقية. اقتراح للمالك بس." },
    { id: "gate", piece: "approve", slots: { text: "تغيير نقطة التعادل بالقواعد" }, otherwise: "وقّف" },
  ]),
  seed("shipments-check", ["قراءة حالة الشحنات", "تحويل المتأخر لمهمة"], [
    { id: "read", piece: "read", slots: { sys: "shipping", what: "حالة الشحنات" }, doer: CLAUDE },
    { id: "flag", piece: "act", slots: { sys: "mediabuyer", what: "تحويل الشحنة المتأخرة لمهمة" }, doer: CLAUDE },
  ]),
  seed("stock-alerts", ["قراءة مخزون المنتجات", "مقارنته بحد الأمان", T], [
    { id: "read", piece: "read", slots: { sys: "orders", what: "مخزون المنتجات" }, doer: CLAUDE },
    { id: "compare", piece: "compare", slots: { with: "مرجع القواعد" }, doer: CLAUDE, desc: "قارن مخزون كل منتج بحد الأمان اللي بالقواعد." },
    NOTIFY,
  ]),
  seed("girls-training", ["ميوز بيدرّب فريق التأكيد", T], [
    { id: "muse", piece: "hand", slots: { actor: "muse", dur: "eod" }, doer: MUSE, desc: "جلسة تدريب فريق التأكيد. ولا بيانات زبون بالتدريب." },
    NOTIFY,
  ]),
  seed("one-off-verdicts", ["قراءة الأرقام", "كتابة الحكم"], [
    { id: "read", piece: "read", slots: { sys: "mediabuyer", what: "أرقام اليوم" }, doer: SITE },
    { id: "verdict", piece: "write", slots: { kind: "تقرير قصير" }, doer: CLAUDE, desc: "حكم على إعلان أو منتج بطلب المالك، من الأرقام الحقيقية بس." },
  ]),
];
