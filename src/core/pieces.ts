/**
 * LEGO · THE PIECES (docs/lego/SPEC.md, Appendix A) — the catalog of what a task is built from, as DATA, and the pure functions around it.
 *
 * A piece is one plain Arabic sentence («اقرا {what} من {sys}»). The words that can change are SLOTS; the screen draws each slot as a white chip.
 * A task is a trigger piece plus a chain of pieces; each one is saved as a node of the existing `Workflow` graph (`piece`, `slots`, `otherwise` on the node),
 * so a task built from pieces is still the same `Workflow` the tools already read, and a node without `piece` is a legacy step («نص حر»).
 *
 * Nothing in here knows the owner's business: the systems are a generic starter list (seeded as data and renamable), the objects of a system, the people and the
 * agents come in from the database through `PieceContext`. The repo is public — no name, price, threshold or topic is written in this file.
 * Pure: no database, no clock, no network.
 */
import { privacyHits } from "../gateway/privacy";
import { SET_KEYS } from "./numbers";
import { assigneeOfExecutor } from "./assignee";
import { WATCH_METRICS } from "./watch-metrics";
import type { NodeType, Permission, WfNode } from "./workflow";

// ───────────────────────────── A.1 · the six families ─────────────────────────────

export const FAMILY_KEYS = ["get", "proc", "ai", "flow", "ppl", "out"] as const;
export type FamilyKey = (typeof FAMILY_KEYS)[number];

/** Who can do the pieces of a family: whoever reaches the system · the site (no model) · an actor that thinks · the site and the owner · the one named. */
export type DoerRule = "reach" | "site" | "think" | "owner" | "named";

export interface Family {
  key: FamilyKey;
  name: string;
  /** one line, shown under the tabs of the tray */
  hint: string;
  doer: DoerRule;
}

export const FAMILIES: readonly Family[] = [
  { key: "get", name: "جيب", hint: "جيب معلومات من أي مكان", doer: "reach" },
  { key: "proc", name: "رتّب", hint: "فلتر وعدّ وقارن، بلا موديل", doer: "site" },
  { key: "ai", name: "فكّر", hint: "افهم واكتب واعمل", doer: "think" },
  { key: "flow", name: "قرّر", hint: "استنّى وتأكد ووافق", doer: "owner" },
  { key: "ppl", name: "ناس", hint: "سلّم واطلب وذكّر", doer: "named" },
  { key: "out", name: "طلّع", hint: "انشر واحفظ ونفّذ", doer: "reach" },
];
export const familyOf = (key: FamilyKey): Family => FAMILIES.find((f) => f.key === key)!;

// ───────────────────────────── A.2 · slot types ─────────────────────────────

/** The slot types of A.2 plus `day` (a one-time trigger needs a day: «اليوم» · «بكرا» · a date). */
export const SLOT_TYPES = ["sys", "what", "pick", "num", "dur", "time", "actor", "actors", "cond", "metric", "text", "day"] as const;
export type SlotType = (typeof SLOT_TYPES)[number];

/** The durations the owner picks from: key (what is saved) · words · minutes (null = it depends on the clock). */
export const DURATIONS = [
  { key: "30m", ar: "30 دقيقة", minutes: 30 },
  { key: "1h", ar: "ساعة", minutes: 60 },
  { key: "2h", ar: "ساعتين", minutes: 120 },
  { key: "eod", ar: "لآخر اليوم", minutes: null },
  { key: "none", ar: "بلا مهلة", minutes: null },
] as const;
export type DurationKey = (typeof DURATIONS)[number]["key"];
export const durationAr = (key: string): string | undefined => DURATIONS.find((d) => d.key === key)?.ar;

/** The word for «nobody» in an actor slot that may be left out. */
export const NO_ONE = "none";
/** The word for «everybody» in an actor slot. */
export const EVERYONE = "all";

export interface SlotSpec {
  key: string;
  type: SlotType;
  /** the title of the sheet that opens when the chip is tapped */
  label: string;
  /** the choices offered (the owner's own saved values come after them) */
  options?: readonly string[];
  /** true: only the options are valid (days · durations); false: the owner may type his own */
  closed?: boolean;
  /** the value a new piece arrives with */
  default?: string;
  optional?: boolean;
  /** for `what`: the key of the `sys` slot of the same piece whose objects are offered (none: the objects of any system with the piece's capability) */
  of?: string;
  /** for `actor` / `actors`: people only */
  peopleOnly?: boolean;
  /** for `actor`: «بلا» is a valid choice */
  noOne?: boolean;
  /** several values, joined by a comma (hours of a trigger · days) */
  multi?: boolean;
  /** for `dur`: the subset of DURATIONS offered */
  durations?: readonly DurationKey[];
}

export interface TailSpec {
  /** the small second line: «وإذا رفضت:» · «المنشن:» */
  text: string;
  slot: SlotSpec;
  /** `otherwise`: the value is the «وإذا…» of the node · `line`: it is an ordinary slot shown on a second line */
  stores: "otherwise" | "line";
}

export interface PieceDef {
  key: string;
  family: FamilyKey | "start" | "legacy";
  /** the name of a lucide-react icon (the kit maps it; a test holds that each one exists) */
  icon: string;
  /** the sentence, slots in braces */
  sentence: string;
  /** a second sentence used instead of the first when `when` has a value (the wait that goes to a clock time) */
  alt?: { when: string; sentence: string };
  slots: readonly SlotSpec[];
  tail?: TailSpec;
  /** the capability the system of the piece must have */
  cap?: Capability;
  /** the node type when it is not a plain step */
  node?: NodeType;
  /** who can do it (defaults to the family's) */
  doer?: DoerRule;
  /** what an agent reads about it, besides the sentence */
  hint: string;
  /** the permission badge a new node gets */
  permission: Permission;
  /** not offered in the tray (the legacy free text) */
  hidden?: boolean;
}

// ───────────────────────────── systems and capabilities ─────────────────────────────

export const CAPABILITIES = ["read", "search", "watch", "post", "msg", "card", "act", "upload", "save", "rows", "publish", "image", "voice", "video"] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const CAPABILITY_AR: Record<Capability, string> = {
  read: "قراءة",
  search: "بحث",
  watch: "مراقبة",
  post: "نشر برسالة",
  msg: "إرسال رسالة",
  card: "تحديث كرت",
  act: "تنفيذ",
  upload: "رفع",
  save: "حفظ",
  rows: "تسجيل صفوف",
  publish: "نشر منشور",
  image: "صورة",
  voice: "صوت",
  video: "فيديو",
};

export interface StarterSystem {
  key: string;
  name: string;
  icon: string;
  capabilities: readonly Capability[];
}

/**
 * The generic starter list (A.4): what `SystemRow` is seeded with and nothing else. The owner renames, adds and removes; his objects (a sheet, a folder, a page)
 * are data. The same list is written into the migration `20261130100000_lego_foundation` and a test holds that the two agree.
 */
export const STARTER_SYSTEMS: readonly StarterSystem[] = [
  { key: "orders", name: "نظام الطلبات", icon: "ShoppingCart", capabilities: ["read", "act"] },
  { key: "workspace", name: "الورك سبيس", icon: "LayoutGrid", capabilities: ["read", "watch", "post", "msg", "card"] },
  { key: "landing", name: "صفحات الهبوط", icon: "LayoutTemplate", capabilities: ["read", "act"] },
  { key: "replies", name: "نظام الردود", icon: "MessagesSquare", capabilities: ["read"] },
  { key: "videobank", name: "بنك الفيديوهات", icon: "Film", capabilities: ["read", "save"] },
  { key: "mediabuyer", name: "الميديا باير", icon: "Gauge", capabilities: ["read"] },
  { key: "adsmanager", name: "مدير الإعلانات", icon: "Megaphone", capabilities: ["read", "act", "upload"] },
  { key: "adlibrary", name: "مكتبة الإعلانات", icon: "BookMarked", capabilities: ["search"] },
  { key: "fbgroups", name: "جروبات فيسبوك", icon: "Users", capabilities: ["search"] },
  { key: "fbpages", name: "صفحات فيسبوك", icon: "Flag", capabilities: ["search", "read", "publish"] },
  { key: "instagram", name: "انستغرام", icon: "Instagram", capabilities: ["search", "msg"] },
  { key: "tiktok", name: "تيكتوك", icon: "Music2", capabilities: ["search"] },
  { key: "youtube", name: "يوتيوب", icon: "Youtube", capabilities: ["search", "upload"] },
  { key: "x", name: "X", icon: "Twitter", capabilities: ["search"] },
  { key: "store", name: "متجر خارجي", icon: "Store", capabilities: ["read"] },
  { key: "whatsapp", name: "واتساب", icon: "MessageCircle", capabilities: ["read"] },
  { key: "telegram", name: "تيليجرام", icon: "Send", capabilities: ["read", "watch", "post", "msg"] },
  { key: "email", name: "الإيميل", icon: "Mail", capabilities: ["read"] },
  { key: "sheets", name: "Google Sheets", icon: "Sheet", capabilities: ["read", "rows"] },
  { key: "drive", name: "Google Drive", icon: "HardDrive", capabilities: ["read", "watch", "save"] },
  { key: "shipping", name: "موقع شركة الشحن", icon: "Truck", capabilities: ["read"] },
  { key: "web", name: "الويب", icon: "Globe", capabilities: ["search", "read"] },
  { key: "imagetool", name: "أداة صور", icon: "ImagePlus", capabilities: ["image"] },
  { key: "voicetool", name: "أداة صوت", icon: "AudioLines", capabilities: ["voice"] },
  { key: "videotool", name: "أداة فيديو", icon: "Clapperboard", capabilities: ["video"] },
  { key: "device", name: "جهاز المالك", icon: "Smartphone", capabilities: ["read", "save"] },
  { key: "n8n", name: "n8n", icon: "Workflow", capabilities: ["act"] },
];

// ───────────────────────────── A.4 · the pieces ─────────────────────────────

const sys = (cap: string): SlotSpec => ({ key: "sys", type: "sys", label: `اختار النظام (${cap})` });
const what = (label: string, of?: string): SlotSpec => ({ key: "what", type: "what", label, ...(of ? { of } : {}) });
const pick = (key: string, label: string, options: readonly string[], extra: Partial<SlotSpec> = {}): SlotSpec => ({ key, type: "pick", label, options, default: options[0], ...extra });
const actor = (key: string, label: string, extra: Partial<SlotSpec> = {}): SlotSpec => ({ key, type: "actor", label, ...extra });
const cond = (): SlotSpec => ({ key: "cond", type: "cond", label: "الشرط" });

const GUARD_READ = "اقرا بس، وما تعدّل ولا تحذف شي.";

/** What the owner can pick for «وإذا…» on the pieces that wait for somebody. */
export const IF_REFUSED = ["وقّف", "ذكّرني بعد ساعة", "رجّعها لـClaude يعدّل"] as const;
const IF_FALSE = ["خلّص بهدوء", "نبّهني ووقّف", "رجّعها لـClaude"] as const;
const IF_NO_REPLY = ["تذكير كل ساعة", "بلّغني", "حوّلها لحدا تاني", "كمّل بدون رد"] as const;

const NAMING_PATTERNS = ["اسم حملة", "اسم مجموعة إعلانية", "اسم إعلان"] as const;

const DAYS = ["الأحد", "الإثنين", "التلات", "الأربعا", "الخميس", "الجمعة", "السبت"] as const;
const PERIODS = ["15 دقيقة", "30 دقيقة", "ساعة", "ساعتين", "4 ساعات"] as const;
const EVENTS = ["وصل ملف جديد", "كرت انعلّم منجز", "وصلت رسالة بتبدأ بكلمة", "خلصت مهمة تانية", "رقم عدّى حد", "هدف تأخّر"] as const;

export const PIECES: readonly PieceDef[] = [
  // ── get
  { key: "read", family: "get", icon: "BookOpen", sentence: "اقرا {what} من {sys}", cap: "read", slots: [what("اقرا شو؟", "sys"), sys("قراءة")], hint: GUARD_READ, permission: "green" },
  { key: "search", family: "get", icon: "Search", sentence: "دوّر على {what} بـ{sys}", cap: "search", slots: [what("دوّر على شو؟", "sys"), sys("بحث")], hint: "دوّر وجيب النتائج بس، وما تتفاعل مع شي.", permission: "green" },
  { key: "watch", family: "get", icon: "Eye", sentence: "راقب {what} على {sys}", cap: "watch", slots: [what("راقب شو؟", "sys"), sys("مراقبة")], hint: "راقب وبلّغ بالجديد بس، وما تعدّل شي.", permission: "green" },
  // ── proc (the site, no model)
  { key: "dedupe", family: "proc", icon: "Layers", sentence: "شيل المكرر مقابل {against}", slots: [pick("against", "مقابل شو؟", ["السجل", "الشيت", "البنك", "آخر 30 يوم"])], hint: "شيل اللي انعمل قبل هيك، وخلّي الجديد بس.", permission: "green" },
  { key: "filter", family: "proc", icon: "Filter", sentence: "خلّي بس اللي {cond}", slots: [cond()], hint: "خلّي اللي بيحقق الشرط وارمي الباقي.", permission: "green" },
  { key: "top", family: "proc", icon: "Trophy", sentence: "اختار أقوى {n} حسب {by}", slots: [{ key: "n", type: "num", label: "كم واحد؟", default: "5" }, pick("by", "حسب شو؟", ["التقييم", "المبيعات", "الأحدث", "الأرخص"])], hint: "رتّب حسب المعيار وخذ الأولين.", permission: "green" },
  { key: "calc", family: "proc", icon: "Calculator", sentence: "احسب {metric}", slots: [{ key: "metric", type: "metric", label: "احسب شو؟" }], hint: "الرقم بيحسبه الموقع بكوده، مش بالتخمين.", permission: "green" },
  { key: "compare", family: "proc", icon: "Scale", sentence: "قارن مع {with}", slots: [pick("with", "مع شو؟", ["مبارح", "آخر 7 أيام", "الأسبوع الماضي", "مرجع القواعد"])], hint: "قارن الأرقام وقول الفرق.", permission: "green" },
  { key: "count", family: "proc", icon: "Hash", sentence: "عدّ لكل {per}", slots: [pick("per", "لكل شو؟", ["شخص", "منتج", "صفحة", "يوم", "سبب"])], hint: "عدّ لكل مجموعة لحالها.", permission: "green" },
  { key: "match", family: "proc", icon: "Link2", sentence: "طابق مع {what}", slots: [what("طابق مع شو؟")], hint: "طابق السجلات مع بعض وبيّن اللي ما طابق.", permission: "green" },
  { key: "split", family: "proc", icon: "Split", sentence: "وزّع على {actors} {how}", slots: [{ key: "actors", type: "actors", label: "على مين؟" }, pick("how", "كيف؟", ["حسب الأداء", "بالتساوي", "بالدور"])], hint: "وزّع الشغل على الأسماء المذكورة.", permission: "green" },
  { key: "name", family: "proc", icon: "Tag", sentence: "سمّي ورقّم بنمط {pattern}", slots: [pick("pattern", "أي نمط؟", NAMING_PATTERNS, { closed: true })], hint: "الاسم بيطلع بنمط التسمية المعتمد بالموقع، ما تخترع نمط.", permission: "green" },
  // ── ai
  { key: "sum", family: "ai", icon: "FileText", sentence: "لخّص بـ{size}", slots: [pick("size", "قديش؟", ["سطرين", "12 سطر", "تقرير كامل"])], hint: "لخّص من المعطيات اللي قدامك بس.", permission: "green" },
  { key: "classify", family: "ai", icon: "FolderTree", sentence: "صنّف لـ{into}", slots: [{ key: "into", type: "pick", label: "لشو؟", options: [] }], hint: "حط كل عنصر بمكان واحد من التصنيفات المذكورة.", permission: "green" },
  { key: "score", family: "ai", icon: "Star", sentence: "قيّم {scale}", slots: [pick("scale", "من قديش؟", ["من 10", "من 100"])], hint: "التقييم بيكون بسبب مكتوب بسطر، مش رقم بلا سبب.", permission: "green" },
  { key: "write", family: "ai", icon: "PenLine", sentence: "اكتب {kind}", slots: [pick("kind", "شو بدك تكتب؟", ["قائمة", "رسالة", "تقرير قصير", "سكربت فيديو", "منشور"])], hint: "اكتب بلغة المالك البسيطة، وما تحط اسم زبون ولا هاتفه.", permission: "green" },
  { key: "extract", family: "ai", icon: "Sparkles", sentence: "طلّع {what}", slots: [pick("what", "طلّع شو؟", ["الشكاوى", "الأسعار", "الروابط", "الأسماء"])], hint: "طلّع من النص اللي قدامك بس.", permission: "green" },
  { key: "see", family: "ai", icon: "ScanEye", sentence: "شوف الفيديو واقرا {what}", slots: [pick("what", "شو بدك تقرا؟", ["اسم العبوة وشكلها", "النص على الشاشة", "ملاحظات السياسة"])], hint: "اوصف اللي بتشوفه بالفيديو، وما تحكم على شي ما شفته.", permission: "green" },
  { key: "deep", family: "ai", icon: "Telescope", sentence: "ابحث بعمق عن {topic}", slots: [{ key: "topic", type: "text", label: "عن شو؟" }], hint: "ابحث وجيب المصدر مع كل معلومة.", permission: "green" },
  { key: "image", family: "ai", icon: "Image", sentence: "اعمل صورة: {what} بـ{sys}", cap: "image", slots: [what("شو الصورة؟", "sys"), sys("صور")], hint: "اعمل الصورة المطلوبة بس، وما تنشرها.", permission: "green" },
  { key: "voice", family: "ai", icon: "Mic", sentence: "اعمل صوت: {what} بـ{sys}", cap: "voice", slots: [what("شو الصوت؟", "sys"), sys("صوت")], hint: "اعمل الصوت المطلوب بس، وما تنشره.", permission: "green" },
  { key: "video", family: "ai", icon: "Video", sentence: "اعمل فيديو: {what} بـ{sys}", cap: "video", slots: [what("شو الفيديو؟", "sys"), sys("فيديو")], hint: "اعمل الفيديو المطلوب بس، وما تنشره.", permission: "green" },
  // ── flow
  {
    key: "approve",
    family: "flow",
    icon: "ShieldCheck",
    sentence: "استنّى موافقتي على {text}",
    node: "approval",
    doer: "owner",
    slots: [{ key: "text", type: "text", label: "على شو؟" }],
    tail: { text: "وإذا رفضت:", slot: pick("otherwise", "وإذا رفضت؟", IF_REFUSED, { closed: true }), stores: "otherwise" },
    hint: "وقّف هون ولا تكمّل قبل ما المالك يوافق.",
    permission: "red",
  },
  {
    key: "if",
    family: "flow",
    icon: "GitBranch",
    sentence: "كمّل بس إذا {cond}",
    node: "condition",
    doer: "site",
    slots: [cond()],
    tail: { text: "وإلا:", slot: pick("otherwise", "وإلا؟", IF_FALSE, { closed: true }), stores: "otherwise" },
    hint: "تأكد من الشرط من الأرقام، ولو ما تحقق اعمل اللي مكتوب بـ«وإلا».",
    permission: "green",
  },
  {
    key: "wait",
    family: "flow",
    icon: "Timer",
    sentence: "استنّى {dur}",
    alt: { when: "until", sentence: "استنّى لحد الساعة {until}" },
    node: "wait",
    doer: "site",
    slots: [{ key: "dur", type: "dur", label: "قديش؟", default: "1h", durations: ["30m", "1h", "2h", "eod"], optional: true }, { key: "until", type: "time", label: "لأي ساعة؟", optional: true }],
    hint: "استنّى وبعدين كمّل.",
    permission: "green",
  },
  // ── ppl
  {
    key: "hand",
    family: "ppl",
    icon: "Handshake",
    sentence: "سلّم لـ{actor} واستنّى «تم»، مهلة {dur}",
    slots: [actor("actor", "لمين؟"), { key: "dur", type: "dur", label: "المهلة", default: "2h" }],
    tail: { text: "وإذا ما إجا رد:", slot: pick("otherwise", "وإذا ما إجا رد؟", IF_NO_REPLY, { closed: true }), stores: "otherwise" },
    hint: "ابعت الشغل للشخص المذكور واستنّى جوابه «تم»، وما تنفّذه بدالو.",
    permission: "green",
  },
  { key: "ask", family: "ppl", icon: "MessageCircleQuestion", sentence: "اطلب من {actor}: {text}", slots: [actor("actor", "من مين؟"), { key: "text", type: "text", label: "شو بدك منه؟" }], hint: "اطلب بسؤال واضح، واستنّى الجواب.", permission: "green" },
  { key: "remind", family: "ppl", icon: "BellRing", sentence: "ذكّر {actor} {when}", slots: [actor("actor", "مين؟"), pick("when", "إيمتى؟", ["مرة وحدة", "كل ساعة لحد وقت", "بعد 48 ساعة"])], hint: "ذكّر بجملة قصيرة، وما تكرر أكتر من المكتوب.", permission: "green" },
  { key: "draft", family: "ppl", icon: "FilePen", sentence: "جهّز مسودة لـ{actor} على {where}", slots: [actor("actor", "لمين؟", { peopleOnly: true }), pick("where", "على أي تطبيق؟", ["واتساب", "تيليجرام", "الورك سبيس"], { closed: true })], hint: "جهّز المسودة بس. المالك هو اللي بيبعتها بإيده، ولا تبعتها.", permission: "green" },
  { key: "audit", family: "ppl", icon: "ClipboardCheck", sentence: "شيّك {n} عيّنات من شغل {actor}", slots: [{ key: "n", type: "num", label: "كم عيّنة؟", default: "3" }, actor("actor", "شغل مين؟")], hint: "خذ العيّنات عشوائياً، وقول شو لقيت لكل واحدة.", permission: "green" },
  { key: "msg", family: "ppl", icon: "Send", sentence: "ابعت رسالة لـ{actor} على {sys}", cap: "msg", slots: [actor("actor", "لمين؟"), sys("رسالة")], hint: "رسالة قصيرة وواضحة، بلا اسم زبون ولا هاتفه.", permission: "green" },
  // ── out
  { key: "post", family: "out", icon: "Megaphone", sentence: "انشر بـ{what} على {sys}", cap: "post", slots: [what("انشر شو؟", "sys"), sys("نشر")], tail: { text: "المنشن:", slot: actor("mention", "منشن مين؟", { noOne: true, optional: true, default: NO_ONE }), stores: "line" }, hint: "انشر النص المجهّز بس، بلا تعديل.", permission: "yellow" },
  { key: "rows", family: "out", icon: "Table2", sentence: "سجّل بـ{what} على {sys}", cap: "rows", slots: [what("سجّل وين؟", "sys"), sys("تسجيل")], hint: "أضف صفوف جديدة بس، وما تعدّل ولا تحذف صفوف قديمة.", permission: "green" },
  { key: "save", family: "out", icon: "Save", sentence: "احفظ بـ{what} على {sys}", cap: "save", slots: [what("احفظ وين؟", "sys"), sys("حفظ")], hint: "احفظ نسخة جديدة، وما تكتب فوق ملف موجود.", permission: "green" },
  { key: "upload", family: "out", icon: "Upload", sentence: "ارفع على {what} بـ{sys}", cap: "upload", slots: [what("ارفع على شو؟", "sys"), sys("رفع")], hint: "ارفع الملف المجهّز بس. أي إنشاء على ميتا بيمرّ على موافقة المالك.", permission: "yellow" },
  { key: "publish", family: "out", icon: "Globe", sentence: "انشر منشور على {what}", cap: "publish", slots: [what("على أي صفحة؟")], hint: "انشر المنشور المجهّز بس.", permission: "yellow" },
  { key: "card", family: "out", icon: "ListTodo", sentence: "حدّث الكرت: {what}", cap: "card", slots: [what("أي كرت؟")], hint: "حدّث الكرت المذكور بس.", permission: "green" },
  { key: "act", family: "out", icon: "Zap", sentence: "نفّذ {what} بـ{sys}", cap: "act", slots: [what("نفّذ شو؟", "sys"), sys("تنفيذ")], hint: "نفّذ اللي مكتوب بس، وصلاحية الشي نفسه بتقرّر: الأصفر ضمن القاعدة والسقف، والأحمر بيسأل المالك أول.", permission: "yellow" },
  { key: "actif", family: "out", icon: "Zap", sentence: "إذا {cond} نفّذ {what} بـ{sys}", cap: "act", slots: [cond(), what("نفّذ شو؟", "sys"), sys("تنفيذ")], hint: "تأكد من الشرط أول، ولو ما تحقق ما تنفّذ.", permission: "yellow" },
  { key: "notify", family: "out", icon: "Bell", sentence: "نبّهني {how}", node: "notify", doer: "site", slots: [pick("how", "كيف؟", ["بصمت", "برنّة", "برنّة عالية"], { closed: true, default: "برنّة" })], hint: "نبّه المالك بجملة وحدة.", permission: "green" },
];

/** The legacy step, shown as free text. Not in the tray; nodes without `piece` are this. */
export const FREE_PIECE: PieceDef = {
  key: "free",
  family: "legacy",
  icon: "Type",
  sentence: "{text}",
  slots: [{ key: "text", type: "text", label: "النص" }],
  hint: "",
  permission: "green",
  hidden: true,
};

// ───────────────────────────── A.3 · the trigger patterns ─────────────────────────────

const hours = (): SlotSpec => ({ key: "hours", type: "time", label: "الساعة", multi: true, default: "09:00" });

export const TRIGGERS: readonly PieceDef[] = [
  { key: "t_daily", family: "start", icon: "Sun", sentence: "كل يوم الساعة {hours}", node: "trigger", doer: "site", slots: [hours()], hint: "", permission: "green" },
  { key: "t_days", family: "start", icon: "CalendarDays", sentence: "كل {days} الساعة {hours}", node: "trigger", doer: "site", slots: [{ key: "days", type: "pick", label: "أي أيام؟", options: DAYS, closed: true, multi: true, default: DAYS[0] }, hours()], hint: "", permission: "green" },
  {
    key: "t_every",
    family: "start",
    icon: "Repeat",
    sentence: "كل {period} من {from} لـ{to}",
    node: "trigger",
    doer: "site",
    slots: [pick("period", "كل قديش؟", PERIODS, { closed: true, default: "ساعة" }), { key: "from", type: "time", label: "من الساعة", default: "10:00" }, { key: "to", type: "time", label: "لحد الساعة", default: "22:00" }],
    hint: "",
    permission: "green",
  },
  { key: "t_once", family: "start", icon: "CalendarCheck", sentence: "مرة وحدة {day} الساعة {hour}", node: "trigger", doer: "site", slots: [{ key: "day", type: "day", label: "أي يوم؟", default: "today" }, { key: "hour", type: "time", label: "الساعة", default: "09:00" }], hint: "", permission: "green" },
  {
    key: "t_when",
    family: "start",
    icon: "Zap",
    sentence: "لما {event}",
    node: "trigger",
    doer: "site",
    slots: [pick("event", "لما شو؟", EVENTS, { closed: true })],
    tail: { text: "التفاصيل:", slot: { key: "detail", type: "text", label: "كلمة أو رقم أو اسم مهمة", optional: true }, stores: "line" },
    hint: "",
    permission: "green",
  },
  { key: "t_manual", family: "start", icon: "MousePointerClick", sentence: "بكبسة مني", node: "trigger", doer: "site", slots: [], hint: "", permission: "green" },
];

const ALL_DEFS: readonly PieceDef[] = [...PIECES, ...TRIGGERS, FREE_PIECE];
const BY_KEY = new Map(ALL_DEFS.map((d) => [d.key, d]));

export const pieceDef = (key: string | undefined | null): PieceDef | undefined => (key ? BY_KEY.get(key) : undefined);
export const isPieceKey = (key: unknown): key is string => typeof key === "string" && BY_KEY.has(key) && key !== FREE_PIECE.key;
/** The pieces of a family, in the order the tray shows them. */
export const piecesOf = (family: FamilyKey): PieceDef[] => PIECES.filter((p) => p.family === family);
export const doerRuleOf = (def: PieceDef): DoerRule => def.doer ?? (def.family === "start" || def.family === "legacy" ? "site" : familyOf(def.family).doer);

// ───────────────────────────── A.4 · what comes after what ─────────────────────────────

/** The three suggestions shown under a piece («شو بعدها؟»), the first three of each row. `start` is the row for an empty chain (or a trigger). */
export const NEXT: Record<string, readonly string[]> = {
  start: ["read", "search", "watch", "hand"],
  read: ["filter", "calc", "count"],
  search: ["dedupe", "extract", "score"],
  watch: ["dedupe", "see", "name"],
  dedupe: ["score", "top", "rows"],
  filter: ["top", "write", "count"],
  top: ["approve", "deep", "post"],
  calc: ["actif", "compare", "post"],
  compare: ["sum", "notify", "post"],
  count: ["sum", "post", "rows"],
  match: ["name", "save", "notify"],
  split: ["act", "post", "msg"],
  name: ["save", "upload", "rows"],
  sum: ["post", "msg", "approve"],
  classify: ["count", "if", "post"],
  score: ["top", "rows", "filter"],
  write: ["approve", "hand", "post"],
  extract: ["dedupe", "score", "rows"],
  see: ["match", "name", "classify"],
  deep: ["rows", "approve", "post"],
  image: ["approve", "publish", "save"],
  voice: ["video", "save", "approve"],
  video: ["upload", "approve", "post"],
  approve: ["act", "publish", "post"],
  if: ["notify", "act", "post"],
  wait: ["read", "search", "remind"],
  hand: ["act", "msg", "card"],
  ask: ["sum", "audit", "post"],
  remind: ["wait", "notify", "card"],
  draft: ["approve", "notify", "post"],
  audit: ["post", "notify", "card"],
  msg: ["card", "wait", "post"],
  post: ["card", "msg", "notify"],
  rows: ["post", "card", "top"],
  save: ["post", "upload", "card"],
  upload: ["post", "card", "msg"],
  publish: ["card", "post", "notify"],
  card: ["post", "msg", "notify"],
  act: ["post", "card", "notify"],
  actif: ["actif", "post", "card"],
  notify: ["card", "post", "msg"],
};

/**
 * The pieces to offer after `prev` (the key of the piece above it; nothing, a trigger or an unknown key = the start of the chain). With `capabilities` (what the
 * owner's systems can do) a piece that no system could carry out is left out and the next one of the row takes its place. Never more than `limit` (3).
 */
export function suggestNext(prev: string | null | undefined, opts: { limit?: number; capabilities?: Iterable<string> } = {}): string[] {
  const limit = opts.limit ?? 3;
  const row = NEXT[prev && NEXT[prev] ? prev : "start"]!;
  const caps = opts.capabilities ? new Set(opts.capabilities) : null;
  const can = (key: string) => {
    const cap = pieceDef(key)?.cap;
    return !caps || !cap || caps.has(cap);
  };
  return row.filter(can).slice(0, limit);
}

// ───────────────────────────── A.5 · the eight shapes ─────────────────────────────

/** The shapes a template starts from: only the order of the pieces (no number, no name, no system). */
export const SHAPES: readonly { key: string; name: string; pieces: readonly string[] }[] = [
  { key: "hunt", name: "صيد وتسجيل", pieces: ["search", "dedupe", "score", "rows", "post"] },
  { key: "round", name: "جولة أرقام وحكم", pieces: ["read", "calc", "actif", "post"] },
  { key: "assign", name: "تكليف ومتابعة", pieces: ["read", "write", "hand", "card"] },
  { key: "monitor", name: "مراقبة وتنبيه", pieces: ["read", "if", "post"] },
  { key: "produce", name: "إنتاج ونشر", pieces: ["write", "video", "upload", "post"] },
  { key: "intake", name: "استلام وفحص", pieces: ["watch", "dedupe", "see", "name", "save"] },
  { key: "report", name: "تقرير موحّد", pieces: ["read", "ask", "sum", "post"] },
  { key: "delegate", name: "فوّض وشيّك", pieces: ["hand", "audit", "card"] },
];

// ───────────────────────────── A.6 · the actor presets ─────────────────────────────

export type PresetGroup = "agent" | "doer" | "person" | "custom";
export interface ActorPreset {
  key: string;
  name: string;
  group: PresetGroup;
  /** understands and writes (a model) */
  thinks: boolean;
}
/** The desks a new office offers; an actor is a row and the list has no limit (a «وكيل تاني» is a custom one). */
export const ACTOR_PRESETS: readonly ActorPreset[] = [
  { key: "claude", name: "Claude", group: "agent", thinks: true },
  { key: "chatgpt", name: "ChatGPT", group: "agent", thinks: true },
  { key: "gemini", name: "Gemini", group: "agent", thinks: true },
  { key: "grok", name: "Grok", group: "agent", thinks: true },
  { key: "deepseek", name: "DeepSeek", group: "agent", thinks: true },
  { key: "glm", name: "GLM", group: "agent", thinks: true },
  { key: "kimi", name: "Kimi", group: "agent", thinks: true },
  { key: "muse", name: "ميوز", group: "agent", thinks: true },
  { key: "hermes", name: "هيرمز", group: "agent", thinks: true },
  { key: "server_agent", name: "وكيل على السيرفر", group: "agent", thinks: true },
  { key: "custom_agent", name: "وكيل تاني", group: "custom", thinks: true },
  { key: "site", name: "الموقع", group: "doer", thinks: false },
  { key: "n8n", name: "n8n", group: "doer", thinks: false },
  { key: "telegram_bot", name: "بوت تيليجرام", group: "doer", thinks: false },
  { key: "workspace_bot", name: "بوت الورك سبيس", group: "doer", thinks: false },
  { key: "staff", name: "موظف / موظفة", group: "person", thinks: false },
];

/** How an agent gets its work (`ActorReach.way`), worded for the owner: by itself with its own key · the site sends to it · from a browser under a person's eye. */
export const REACH_WAYS = [
  { key: "tools", name: "بيوصل للموقع لحاله" },
  { key: "push", name: "الموقع بيبعتله" },
  { key: "browser", name: "بيشتغل من متصفّح تحت عين شخص" },
] as const;
export const REACH_STATES = ["ok", "limited", "cut"] as const;
export type ReachState = (typeof REACH_STATES)[number];

// ───────────────────────────── A.7 · the rule shapes ─────────────────────────────

export type RuleTone = "red" | "green" | "gold";
export interface RuleShape {
  key: string;
  tone: RuleTone;
  sentence: string;
  slots: readonly SlotSpec[];
}
/** A free word of a rule; `options` are suggestions only — he may always write his own. */
const ruleText = (key: string, label: string, options?: readonly string[]): SlotSpec => ({ key, type: "text", label, ...(options ? { options } : {}) });
/** What «لازم N٪ من المصادر تكون …» is usually asked to be. */
export const MIX_VALUES = ["عربية", "إنجليزي", "فيها فيديو", "من صفحاتنا"] as const;

/** «وإذا انكسرت» — what happens when a rule is broken. */
export const BREAK_ACTIONS = ["ارفضه وكمّل", "وقّف وارجع لـClaude", "اسألني", "نبّهني بس", "صلّحه لحالك", "أجّله للوقت المسموح", "بدّل الصياغة", "كمّل من غيره"] as const;

export const RULE_SHAPES: readonly RuleShape[] = [
  { key: "ban", tone: "red", sentence: "ممنوع {kind} اللي {field} {value}", slots: [pick("kind", "شو الممنوع؟", ["المحتوى", "الأفكار", "الفيديوهات", "المصادر", "الرسائل والمنشورات"], { closed: true }), pick("field", "اللي شو؟", ["بلده", "لغته", "فئته", "عمره", "فيه"], { closed: true }), ruleText("value", "القيمة")] },
  { key: "banact", tone: "red", sentence: "ممنوع على {who} {act}", slots: [actor("who", "على مين؟", { default: EVERYONE }), pick("act", "شو الممنوع؟", ["تسجيل الخروج من أي موقع", "الموافقة بدال المالك", "النشر من حساب غير حسابه", "الدفع أو كتابة كلمة سر"])] },
  { key: "once", tone: "red", sentence: "ممنوع يتكرر {what} خلال {period}", slots: [pick("what", "شو؟", ["نفس المنتج", "نفس الفكرة", "نفس الفيديو", "نفس الرسالة"]), pick("period", "خلال قديش؟", ["ساعة", "يوم", "أسبوع", "شهر"], { closed: true, default: "يوم" })] },
  { key: "halt", tone: "red", sentence: "وقّف كل شي إذا {what}", slots: [pick("what", "إذا شو؟", ["طلع تحذير نشاط غير عادي بأي موقع", "فشلت 3 قطع ورا بعض", "انقطعت وصلة مهمة"])] },
  { key: "must", tone: "green", sentence: "لازم {target} {how} {value}", slots: [pick("target", "شو؟", ["كل تشغيل", "كل رسالة", "كل منشور", "كل فيديو"]), pick("how", "كيف؟", ["يكون فيها", "تكون بصيغة", "يخلص مع"]), ruleText("value", "القيمة")] },
  { key: "mix", tone: "green", sentence: "لازم {percent} على الأقل من {what} تكون {value}", slots: [{ key: "percent", type: "num", label: "كم بالمية؟", default: "50" }, pick("what", "من شو؟", ["المصادر", "الفيديوهات المرجعية", "الأفكار"]), ruleText("value", "تكون كيف؟", MIX_VALUES)] },
  { key: "time", tone: "gold", sentence: "{what} بس {window}", slots: [pick("what", "شو؟", ["أي قطعة بدها موافقتي", "تغييرات الحملات", "الرسائل للفريق", "النشر على الصفحات"]), { key: "window", type: "text", label: "بأي وقت؟ (من ساعة لساعة)", default: "10:00-22:00" }] },
  { key: "appr", tone: "gold", sentence: "{what} لازم بموافقتي", slots: [pick("what", "شو؟", ["حملة جديدة", "صرف زيادة", "رسالة لزبون", "تغيير سعر", "أي حذف نهائي"])] },
  { key: "limit", tone: "gold", sentence: "إذا {cond}", slots: [cond()] },
];

// ───────────────────────────── the words around a value ─────────────────────────────

/** What a sentence needs to show a key as a name: the systems and the actors come from the tables; with none given, the starter list stands in. */
export interface PieceContext {
  systems?: readonly { key: string; name: string; capabilities: readonly string[]; active?: boolean }[];
  objects?: readonly { system: string; capability: string; label: string; active?: boolean }[];
  actors?: readonly { key: string; name: string; kind: "person" | "agent"; active?: boolean }[];
  metricLabels?: Readonly<Record<string, string>>;
}

export type Slots = Record<string, string>;
export interface PieceInput {
  key: string;
  slots?: Slots;
  otherwise?: string;
}

const METRIC_LABELS: Record<string, string> = Object.fromEntries(WATCH_METRICS.map((m) => [m.key, m.label]));

/** `بـ` / `لـ` + a word: the tatweel goes when an Arabic word follows («بـ» + «الويب» = «بالويب», «لـ» + «الموقع» = «للموقع»); a Latin word keeps it («بـClaude»). */
export function joinPrefix(prefix: string, word: string): string {
  const arabic = /^[؀-ۿ]/.test(word);
  if (!arabic) return prefix + word;
  const bare = prefix.replace(/ـ$/, "");
  return bare === "ل" && word.startsWith("ال") ? "لل" + word.slice(2) : bare + word;
}

const SLOT_TOKEN = /\{(\w+)\}/g;

export type Segment = { t: "text"; text: string } | { t: "slot"; slot: SlotSpec; value: string | null; display: string };
export type Line = Segment[];

function systemName(key: string, ctx?: PieceContext): string {
  return ctx?.systems?.find((s) => s.key === key)?.name ?? STARTER_SYSTEMS.find((s) => s.key === key)?.name ?? key;
}
function actorName(key: string, ctx?: PieceContext): string {
  if (key === EVERYONE) return "أي منفّذ";
  if (key === NO_ONE) return "بلا";
  return ctx?.actors?.find((a) => a.key === key)?.name ?? ACTOR_PRESETS.find((p) => p.key === key)?.name ?? key;
}

/** What the number-and-limit slot means: a number of the numbers set or a counter, above or below a value (a number or a named rule value), or the owner's own words. */
export type Cond =
  | { kind: "metric"; source: "set" | "counter"; key: string; op: ">" | "<"; value: { num: number } | { rule: string } }
  | { kind: "words"; text: string };

const COND_RE = /^(set|counter):([A-Za-z][A-Za-z0-9_-]{0,39})\s*([<>])\s*(@[A-Za-z][A-Za-z0-9_-]{0,39}|-?\d+(?:\.\d+)?)$/;

/** Reads a `cond` value. A text that starts like a number test («set:» / «counter:») but is not one is `null`, so a typo is refused, not read as words. */
export function parseCond(raw: string): Cond | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(set|counter):/.test(s)) {
    const m = COND_RE.exec(s);
    if (!m) return null;
    const source = m[1] as "set" | "counter";
    const key = m[2]!;
    if (source === "set" && !(SET_KEYS as readonly string[]).includes(key) && !METRIC_LABELS[key]) return null;
    const v = m[4]!;
    const value = v.startsWith("@") ? { rule: v.slice(1) } : { num: Number(v) };
    return { kind: "metric", source, key, op: m[3] as ">" | "<", value };
  }
  return { kind: "words", text: s };
}
export function formatCond(c: { source: "set" | "counter"; key: string; op: ">" | "<"; value: number | string }): string {
  return `${c.source}:${c.key} ${c.op} ${typeof c.value === "string" ? "@" + c.value : c.value}`;
}
function condText(c: Cond, ctx?: PieceContext): string {
  if (c.kind === "words") return c.text;
  const label = (ctx?.metricLabels ?? METRIC_LABELS)[c.key] ?? METRIC_LABELS[c.key] ?? c.key;
  const op = c.op === ">" ? "أكتر من" : "أقل من";
  return `${label} ${op} ${"num" in c.value ? c.value.num : `قيمة القاعدة (${c.value.rule})`}`;
}

/** The words a slot shows inside the sentence. An empty slot is «…» (an optional one that is left out shows nothing special). */
export function slotDisplay(spec: SlotSpec, value: string | null | undefined, ctx?: PieceContext): string {
  const v = value?.trim();
  if (!v) return spec.optional && spec.type !== "dur" && spec.type !== "time" ? "بلا" : "…";
  switch (spec.type) {
    case "sys":
      return systemName(v, ctx);
    case "actor":
      return actorName(v, ctx);
    case "actors":
      return splitList(v).map((k) => actorName(k, ctx)).join(" و") || "…";
    case "dur":
      return durationAr(v) ?? v;
    case "cond": {
      const c = parseCond(v);
      return c ? condText(c, ctx) : "…";
    }
    case "metric": {
      const key = v.replace(/^counter:/, "");
      return (ctx?.metricLabels ?? METRIC_LABELS)[key] ?? METRIC_LABELS[key] ?? key;
    }
    case "day":
      return v === "today" ? "اليوم" : v === "tomorrow" ? "بكرا" : v;
    case "pick":
      return spec.multi ? splitList(v).join(" و") : v;
    default:
      return v;
  }
}
export const splitList = (v: string): string[] => v.split(",").map((x) => x.trim()).filter(Boolean);

/** A sentence template cut into text and chips for any list of slots (a piece's, or a sentence rule's): the same grammar everywhere. */
export function lineFromTemplate(template: string, specs: readonly SlotSpec[], values: Slots, ctx?: PieceContext): Line {
  const def = { slots: specs, tail: undefined } as unknown as PieceDef;
  return lineOf(template, def, values, undefined, ctx);
}

function lineOf(template: string, def: PieceDef, slots: Slots, otherwise: string | undefined, ctx?: PieceContext): Line {
  const specs = new Map<string, SlotSpec>([...def.slots.map((s) => [s.key, s] as const), ...(def.tail ? [[def.tail.slot.key, def.tail.slot] as const] : [])]);
  const out: Line = [];
  let last = 0;
  for (const m of template.matchAll(SLOT_TOKEN)) {
    if (m.index! > last) out.push({ t: "text", text: template.slice(last, m.index) });
    const spec = specs.get(m[1]!);
    if (spec) {
      const value = spec.key === "otherwise" ? otherwise : slots[spec.key];
      out.push({ t: "slot", slot: spec, value: value?.trim() || null, display: slotDisplay(spec, value, ctx) });
    }
    last = m.index! + m[0].length;
  }
  if (last < template.length) out.push({ t: "text", text: template.slice(last) });
  return out;
}

/** The sentence cut into text and chips (what the screen draws), and the small second line when the piece has one. */
export function sentenceSegments(piece: PieceInput, ctx?: PieceContext): { main: Line; tail: Line | null } {
  const def = pieceDef(piece.key) ?? FREE_PIECE;
  const slots = piece.slots ?? {};
  const template = def.alt && slots[def.alt.when]?.trim() ? def.alt.sentence : def.sentence;
  const main = lineOf(template, def, slots, piece.otherwise, ctx);
  let tail: Line | null = null;
  if (def.tail) {
    const value = def.tail.stores === "otherwise" ? piece.otherwise : slots[def.tail.slot.key];
    tail = [{ t: "text", text: def.tail.text + " " }, { t: "slot", slot: def.tail.slot, value: value?.trim() || null, display: slotDisplay(def.tail.slot, value, ctx) }];
  }
  return { main, tail };
}

/** A line as plain text: the prefix `بـ`/`لـ` before a chip is joined to its word. */
export function lineText(line: Line): string {
  let out = "";
  for (const seg of line) {
    if (seg.t === "text") out += seg.text;
    else if (/[بل]ـ$/.test(out)) out = out.slice(0, -2) + joinPrefix(out.slice(-2), seg.display);
    else out += seg.display;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** The whole sentence as plain Arabic: this is the node's `label` (cut to 120 characters by `pieceToNode`). */
export function renderSentence(piece: PieceInput, ctx?: PieceContext): string {
  return lineText(sentenceSegments(piece, ctx).main);
}
/** The small second line («وإذا رفضت: وقّف») or null. */
export function renderTail(piece: PieceInput, ctx?: PieceContext): string | null {
  const t = sentenceSegments(piece, ctx).tail;
  return t ? lineText(t) : null;
}

/** Cut to the node's `label` limit without breaking the sentence mid-word when it can be helped. */
export function cutLabel(text: string, max = 120): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > max - 20 ? cut.slice(0, sp) : cut).trimEnd() + "…";
}

// ───────────────────────────── defaults ─────────────────────────────

/** The slots a new piece arrives with: the default of each slot, and — with the owner's systems — the first active system that has the capability. What has no sensible default stays empty (the chip says «…»). */
export function defaultSlots(key: string, ctx?: PieceContext): { slots: Slots; otherwise?: string } {
  const def = pieceDef(key);
  if (!def) return { slots: {} };
  const slots: Slots = {};
  const systems = ctx?.systems ?? STARTER_SYSTEMS.map((s) => ({ ...s, active: true }));
  for (const spec of def.slots) {
    if (spec.type === "sys" && def.cap) {
      const first = systems.find((s) => s.active !== false && s.capabilities.includes(def.cap!));
      if (first) slots[spec.key] = first.key;
    } else if (spec.default !== undefined) slots[spec.key] = spec.default;
  }
  for (const spec of def.slots) if (spec.type === "dur" && !spec.optional && !slots[spec.key]) slots[spec.key] = "1h";
  const tail = def.tail;
  if (tail && tail.stores === "line" && tail.slot.default !== undefined) slots[tail.slot.key] = tail.slot.default;
  return { slots, ...(tail && tail.stores === "otherwise" && tail.slot.default !== undefined ? { otherwise: tail.slot.default } : {}) };
}

// ───────────────────────────── validation ─────────────────────────────

export interface PieceCheck {
  ok: boolean;
  /** the refusals, one plain sentence each */
  errors: string[];
  /** the slots that are still empty (the chips that say «…») */
  missing: string[];
}

const ACTOR_KEY = /^[a-z][a-z0-9_-]{1,31}$/;
const SYS_KEY = /^[a-z][a-z0-9_-]{1,31}$/;
const COUNTER_KEY = /^[a-z][a-z0-9_-]{1,39}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_SLOT_VALUE = 300;
export const MAX_SLOT_KEYS = 12;

function checkValue(spec: SlotSpec, raw: string, def: PieceDef, ctx: PieceContext | undefined, errors: string[]): void {
  const where = spec.label;
  const bad = (why: string): void => {
    errors.push(`${where}: ${why}`);
  };
  const v = raw.trim();
  if (v.length > MAX_SLOT_VALUE) return bad("طويل كتير");
  if (privacyHits(v).length) return bad("فيه رقم هاتف أو إيميل أو مفتاح — هاي ما بتنحط بقطعة");
  const many = (spec.multi || spec.type === "actors") && v.includes(",") ? splitList(v) : [v];
  switch (spec.type) {
    case "sys": {
      if (!SYS_KEY.test(v)) return bad("اختار نظام من القائمة");
      if (ctx?.systems) {
        const s = ctx.systems.find((x) => x.key === v);
        if (!s) return bad("هاد النظام مش موجود");
        if (s.active === false) return bad(`${s.name} مطفي`);
        if (def.cap && !s.capabilities.includes(def.cap)) return bad(`${s.name} ما بيعمل «${CAPABILITY_AR[def.cap]}»`);
      } else if (def.cap) {
        const s = STARTER_SYSTEMS.find((x) => x.key === v);
        if (s && !s.capabilities.includes(def.cap)) return bad(`${s.name} ما بيعمل «${CAPABILITY_AR[def.cap]}»`);
      }
      return;
    }
    case "what":
    case "text":
      return v.length > (spec.type === "text" && def.key === "free" ? 120 : MAX_SLOT_VALUE) ? bad("طويل كتير") : undefined;
    case "pick": {
      for (const one of many) {
        if (one.length > 80) return bad("طويل كتير");
        if (spec.closed && spec.options && !spec.options.includes(one)) return bad("اختار من القائمة");
      }
      return;
    }
    case "num": {
      if (!/^\d{1,6}$/.test(v) || Number(v) < 1) return bad("اكتب رقم أكبر من صفر");
      return;
    }
    case "dur": {
      const allowed = spec.durations ?? DURATIONS.map((d) => d.key);
      if (!(allowed as readonly string[]).includes(v)) return bad("اختار مدة من القائمة");
      return;
    }
    case "time": {
      for (const one of many) if (!HHMM.test(one)) return bad("اكتب الساعة هيك 14:30");
      if (!spec.multi && many.length > 1) return bad("ساعة وحدة بس");
      return;
    }
    case "day": {
      if (v !== "today" && v !== "tomorrow" && !ISO_DAY.test(v)) return bad("اختار اليوم");
      return;
    }
    case "actor": {
      if (v === EVERYONE) return spec.peopleOnly ? bad("اختار شخص") : undefined;
      if (v === NO_ONE) return spec.noOne ? undefined : bad("اختار حدا");
      if (!ACTOR_KEY.test(v)) return bad("اختار من القائمة");
      const a = ctx?.actors?.find((x) => x.key === v);
      if (ctx?.actors && !a) return bad("هاد الشخص مش موجود بالفريق");
      if (a && spec.peopleOnly && a.kind !== "person") return bad("اختار شخص، مش وكيل");
      return;
    }
    case "actors": {
      if (!many.length) return bad("اختار واحد على الأقل");
      for (const one of many) {
        if (!ACTOR_KEY.test(one)) return bad("اختار من القائمة");
        if (ctx?.actors && !ctx.actors.some((x) => x.key === one)) return bad("واحد من الأسماء مش موجود بالفريق");
      }
      return;
    }
    case "metric": {
      const key = v.replace(/^counter:/, "");
      const ok = v.startsWith("counter:") ? COUNTER_KEY.test(key) : (SET_KEYS as readonly string[]).includes(v) || !!METRIC_LABELS[v];
      return ok ? undefined : bad("اختار رقم من القائمة");
    }
    case "cond": {
      const c = parseCond(v);
      if (!c) return bad("اكتب الشرط بشكل صح");
      if (c.kind === "metric" && c.source === "counter" && !COUNTER_KEY.test(c.key)) return bad("اسم العدّاد مش صح");
      return;
    }
  }
}

/**
 * Is this piece ready to be saved? Refuses: an unknown piece · a slot the piece does not have · a value of the wrong kind · a system without the capability the piece
 * needs (or one that is off, or not there) · a missing slot · both a wait and a clock time · a phone, an e-mail or a key in any value. `missing` lists the empty chips apart,
 * so a screen can show «…» for them without calling the whole piece wrong.
 */
export function validatePiece(piece: PieceInput, ctx?: PieceContext): PieceCheck {
  const def = pieceDef(piece.key);
  const errors: string[] = [];
  const missing: string[] = [];
  if (!def) return { ok: false, errors: ["قطعة مش معروفة"], missing };
  const slots = piece.slots ?? {};
  const keys = Object.keys(slots);
  if (keys.length > MAX_SLOT_KEYS) errors.push("كتير كلمات بالقطعة");
  const known = new Set([...def.slots.map((s) => s.key), ...(def.tail && def.tail.stores === "line" ? [def.tail.slot.key] : [])]);
  for (const k of keys) if (!known.has(k)) errors.push(`«${k}» مش من هالقطعة`);
  const specs = [...def.slots, ...(def.tail && def.tail.stores === "line" ? [def.tail.slot] : [])];
  for (const spec of specs) {
    const raw = slots[spec.key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      const exempt = spec.optional || (def.alt && (spec.key === def.alt.when || spec.key === def.slots[0]?.key));
      if (!exempt) missing.push(spec.key);
      continue;
    }
    checkValue(spec, value, def, ctx, errors);
  }
  if (def.alt) {
    const first = slots[def.slots[0]!.key]?.trim();
    const second = slots[def.alt.when]?.trim();
    if (first && second) errors.push("اختار مدة أو ساعة، مش الاتنين");
    if (!first && !second) missing.push(def.slots[0]!.key);
  }
  if (def.tail?.stores === "otherwise") {
    const o = piece.otherwise?.trim();
    if (!o) missing.push("otherwise");
    else checkValue(def.tail.slot, o, def, ctx, errors);
  } else if (piece.otherwise?.trim()) errors.push("هالقطعة ما عندها «وإذا»");
  if (missing.length) {
    const labels = missing.map((k) => (k === "otherwise" ? def.tail?.slot.label : specs.find((s) => s.key === k)?.label)).filter(Boolean);
    errors.push(`ناقص: ${labels.join("، ")}`);
  }
  return { ok: errors.length === 0, errors, missing };
}

// ───────────────────────────── a piece ⇄ a node of the graph ─────────────────────────────

/** Who carries a piece out: an agent (an Actor key), a person (an Actor key) or the site itself. */
export interface Doer {
  key: string;
  kind: "agent" | "person" | "site";
}
export const SITE_DOER: Doer = { key: "site", kind: "site" };

export interface NodeOpts {
  id: string;
  doer?: Doer;
  /** the permission of the object the piece touches (the object's own permission wins over the piece's default; black stays black) */
  objectPermission?: Permission;
  /** only for the free text: the type of the legacy node */
  type?: NodeType;
  ctx?: PieceContext;
}

const SEVERITY: Permission[] = ["green", "yellow", "red", "black"];
const stricter = (a: Permission, b: Permission): Permission => (SEVERITY.indexOf(a) >= SEVERITY.indexOf(b) ? a : b);

function clean(slots: Slots | undefined): Slots | undefined {
  const out: Slots = {};
  for (const [k, v] of Object.entries(slots ?? {})) {
    const t = typeof v === "string" ? v.trim() : "";
    if (t) out[k] = t;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * The node a piece is saved as. `label` is the sentence (≤ 120); `piece` · `slots` · `otherwise` say what it is made of; the doer becomes the executor `agent`
 * (with the actor key as `assignee`), `person` (the person's key) or `system` (the site). A piece nobody was chosen for keeps no executor: the one the task already has.
 * The free text writes no `piece` at all — it is the legacy step, exactly as before.
 */
export function pieceToNode(piece: PieceInput, opts: NodeOpts): WfNode {
  const def = pieceDef(piece.key) ?? FREE_PIECE;
  const slots = clean(piece.slots);
  const otherwise = piece.otherwise?.trim() || undefined;
  const label = cutLabel(renderSentence({ key: def.key, slots, otherwise }, opts.ctx)) || "قطعة";
  const rule = doerRuleOf(def);
  const doer = opts.doer ?? (rule === "site" ? SITE_DOER : rule === "owner" ? ({ key: "owner", kind: "person" } as Doer) : undefined);
  const node: WfNode = {
    id: opts.id,
    type: def.key === "free" ? (opts.type ?? "step") : (def.node ?? "step"),
    label,
    permission: opts.objectPermission ? stricter(def.permission, opts.objectPermission) : def.permission,
    ...(doer ? { executor: doer.kind === "agent" ? "agent" : doer.kind === "person" ? "person" : "system", assignee: doer.key } : {}),
    ...(def.key === "free" ? {} : { piece: def.key, ...(slots ? { slots } : {}), ...(otherwise ? { otherwise } : {}) }),
  };
  return node;
}

export interface PieceOfNode extends PieceInput {
  slots: Slots;
  doer?: Doer;
  /** a node written before pieces existed (no `piece`, or one this build does not know): it shows as free text */
  legacy: boolean;
  type: NodeType;
}

/** The piece a node shows as. A node without `piece` is the free text with its label as the words, and keeps its type and its doer. */
export function nodeToPiece(node: Pick<WfNode, "type" | "label" | "piece" | "slots" | "otherwise" | "executor" | "assignee">): PieceOfNode {
  const key = node.piece && isPieceKey(node.piece) ? node.piece : null;
  const assignee = node.assignee ?? (node.executor ? assigneeOfExecutor(node.executor) : null) ?? undefined;
  const doer: Doer | undefined = assignee ? { key: assignee, kind: node.executor === "person" ? "person" : assignee === "site" ? "site" : "agent" } : undefined;
  if (!key) return { key: FREE_PIECE.key, slots: { text: node.label }, ...(doer ? { doer } : {}), legacy: true, type: node.type };
  return { key, slots: { ...(node.slots ?? {}) }, ...(node.otherwise ? { otherwise: node.otherwise } : {}), ...(doer ? { doer } : {}), legacy: false, type: node.type };
}

// ───────────────────────────── what an agent reads ─────────────────────────────

const GUARD_PEOPLE = "ما تكتب ولا تبعت اسم زبون ولا هاتفه ولا عنوانه، بأي مكان.";

/**
 * The words an agent reads for one piece (`get_jobs` hands them out in L4): what to do, the «وإذا…», what the piece must not do, and what to do when the system cannot
 * be reached (stop and hand it over — never guess). Built from the catalog, so a new agent needs no code.
 */
export function instructionFor(piece: PieceInput, ctx?: PieceContext): string {
  const def = pieceDef(piece.key);
  if (!def) return "";
  const { main, tail } = sentenceSegments(piece, ctx);
  const lines = [`المطلوب: ${lineText(main)}`];
  if (tail) lines.push(lineText(tail));
  if (def.hint) lines.push(def.hint);
  const sysKey = piece.slots?.sys;
  if (sysKey) lines.push(`إذا ما قدرت توصل لـ«${systemName(sysKey, ctx)}»، وقّف وسلّم القطعة لحدا يكمّلها، وما تخمّن.`);
  if (def.family === "legacy") return lines.slice(0, 1).concat(GUARD_PEOPLE).join("\n");
  lines.push(GUARD_PEOPLE);
  return lines.join("\n");
}

// ───────────────────────────── the words of a piece in the tray ─────────────────────────────

/** The verb of a piece: the first words of its sentence, up to its first chip («اقرا» · «شيل المكرر»). Shown in the heavy weight. */
export function pieceVerb(key: string): string {
  const def = pieceDef(key);
  if (!def) return "";
  const head = def.sentence.split("{")[0]!.trim();
  return head || def.sentence.replace(/\{\w+\}/g, "…").trim();
}

/** «اقرا … من …»: the sentence with its chips empty, a few words for the tray under the verb. */
export function pieceBlurb(key: string): string {
  const def = pieceDef(key);
  if (!def) return "";
  return def.sentence.replace(/\{\w+\}/g, "…").replace(/\s+/g, " ").trim();
}

/** A piece's name for a tile (the tray, «شو بعدها؟»): its verb without the word that waits for a chip («ابعت رسالة لـ» → «ابعت رسالة», «حدّث الكرت:» → «حدّث الكرت»). */
export const pieceTitle = (key: string): string => pieceVerb(key).replace(/[:：]\s*$/, "").replace(/\s+[لبك]ـ?$/, "").trim();

/** The name of the family a piece is in, for a screen reader. */
export const familyName = (key: FamilyKey | "start" | "legacy"): string => (key === "start" ? "إيمتى" : key === "legacy" ? "نص حر" : familyOf(key).name);

// ───────────────────────────── the words the owner typed ─────────────────────────────

/**
 * The words in a drawing that the owner chose himself and the catalog does not offer (an open pick he typed into, an object he named): they are remembered
 * (`SlotValue`) and offered the next time. Only pieces of the catalog count; a word that is one of the offered ones is not new.
 */
export function typedValues(nodes: readonly Pick<WfNode, "piece" | "slots" | "otherwise">[]): { piece: string; slot: string; value: string }[] {
  const out: { piece: string; slot: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const n of nodes) {
    const def = n.piece && isPieceKey(n.piece) ? pieceDef(n.piece) : undefined;
    if (!def || !n.slots) continue;
    for (const spec of def.slots) {
      const raw = n.slots[spec.key]?.trim();
      if (!raw || raw.length > 80) continue;
      const open = (spec.type === "pick" && !spec.closed && !(spec.options ?? []).includes(raw)) || spec.type === "what";
      if (!open || spec.multi || privacyHits(raw).length) continue;
      const id = `${def.key}|${spec.key}|${raw}`;
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ piece: def.key, slot: spec.key, value: raw });
      }
    }
  }
  return out;
}

// ───────────────────────────── the context a screen builds from what it loaded ─────────────────────────────

/** The names and capabilities a screen loaded (systems, their objects, the team) as the context the pure functions take. `metricLabels` are the names of the numbers («نسبة التأكيد»). */
export function pieceContext(c: { systems: readonly { key: string; name: string; capabilities: readonly string[]; active: boolean }[]; objects?: readonly { system: string; capability: string; label: string }[]; actors: readonly { key: string; name: string; kind: "person" | "agent" }[] }, metricLabels?: Readonly<Record<string, string>>): PieceContext {
  return {
    systems: c.systems.map((s) => ({ key: s.key, name: s.name, capabilities: s.capabilities, active: s.active })),
    objects: (c.objects ?? []).map((o) => ({ system: o.system, capability: o.capability, label: o.label })),
    actors: c.actors.map((a) => ({ key: a.key, name: a.name, kind: a.kind })),
    ...(metricLabels ? { metricLabels: { ...METRIC_LABELS, ...metricLabels } } : {}),
  };
}

/** What the owner's active systems can do, all together: the tray and «شو بعدها؟» leave out a piece nothing could carry out. */
export const capabilitiesOf = (systems: readonly { capabilities: readonly string[]; active: boolean }[]): string[] => [...new Set(systems.filter((s) => s.active).flatMap((s) => s.capabilities))];

/** What a builder offers when nothing was loaded (a test, a fresh database): the generic starter systems, no objects, no team, no remembered words. */
export function starterCatalog(): { systems: { key: string; name: string; icon: string; capabilities: string[]; active: boolean }[]; objects: { system: string; capability: string; label: string; permission: string }[]; actors: { key: string; name: string; kind: "person" | "agent"; thinks: boolean; deskOrder: number | null }[]; slotValues: { piece: string; slot: string; value: string }[]; reach: { actorKey: string; system: string; state: string }[] } {
  return { systems: STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: [...s.capabilities], active: true })), objects: [], actors: [], slotValues: [], reach: [] };
}

// ───────────────────────────── what a model is told about the pieces ─────────────────────────────

const SLOT_HELP: Record<SlotType, string> = {
  sys: "مفتاح نظام (من الأنظمة المتاحة)",
  what: "نص قصير (اسم الغرض)",
  pick: "كلمة قصيرة",
  num: "رقم",
  dur: "30m|1h|2h|eod|none",
  time: "HH:MM",
  actor: "مفتاح شخص أو وكيل (أو all / none)",
  actors: "مفاتيح مفصولة بفاصلة",
  cond: "set:<رقم> > 12 | counter:<عدّاد> < 5000 | كلام المالك",
  metric: "مفتاح رقم",
  text: "نص",
  day: "today|tomorrow|YYYY-MM-DD",
};

/**
 * The catalog as lines a model can read (the assistant's `draft_job` description): one line per piece, its sentence, and what each word in braces is. A step may name a piece with its words
 * (`piece`, `slots`, `otherwise`) instead of free text; the site checks it against the owner's own systems and team and says what is wrong, so a model never needs to guess a key.
 */
export function pieceCatalogForModel(): string {
  return PIECES.map((p) => {
    const slots = [...p.slots, ...(p.tail?.stores === "line" ? [p.tail.slot] : [])].map((s) => `${s.key}=${SLOT_HELP[s.type]}${s.options && s.closed ? ` [${s.options.join("|")}]` : ""}`);
    const otherwise = p.tail?.stores === "otherwise" ? ` · otherwise ${p.tail.slot.options ? `[${p.tail.slot.options.join("|")}]` : ""}` : "";
    return `${p.key}: ${p.sentence}${slots.length ? ` — ${slots.join("، ")}` : ""}${otherwise}${p.cap ? ` (النظام لازم يعمل ${p.cap})` : ""}`;
  }).join("\n");
}

/** The systems that can do a piece, for the sentence that tells a model what to use instead («read: orders، web …»). */
export function systemsFor(cap: Capability, systems: readonly { key: string; name: string; capabilities: readonly string[]; active?: boolean }[]): string {
  const list = systems.filter((s) => s.active !== false && s.capabilities.includes(cap));
  return list.length ? list.map((s) => `${s.key} (${s.name})`).join("، ") : "ما في نظام بيعمل هالشي";
}
