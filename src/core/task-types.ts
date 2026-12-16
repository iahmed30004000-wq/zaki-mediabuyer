/**
 * TASK TYPES («أنواع المهام», T10 · D172) — the kinds of work the owner repeats, as DATA templates for «مهمة جديدة ← من نوع». A type is a structure and nothing else: its default schedule, its steps in order,
 * who starts each step and who it hands to by default, the KIND of place its result is written (never a topic's name: the owner names it on the sheet), an approximate time for each step, and EMPTY rules.
 * It carries no number, no name of a person, a chat, a store or a topic, and no rule of the owner's — what is the owner's to fill in is listed in `needs`, and the sheet says «—» until he does.
 *
 * It extends the draft (`JobDraft` → `DraftStep.sheet`) instead of making a second way to build a job: `typeDraft` gives a normal draft, `draftGraph` writes the sheet defaults on its nodes.
 * Pure: the clock is a parameter. The catalog is separate from `JOB_TEMPLATES` (six half-built drafts) and `SHAPE_TEMPLATES` (pieces): a type is about the SHEET of the task.
 */
import { DEFAULT_NOTIFY, defaultWhen, emptyDraft, suggestName, type DraftStep, type JobDraft, type Verb, type When } from "./job-draft";
import type { JobDomain } from "./jobs";
import { RESULT_KIND_WORDS, minutesWords, type ResultKind } from "./job-sheet";

export const TASK_TYPE_KEYS = ["daily", "weekly", "once", "product_test", "ads_round", "team_follow", "product_hunt", "product_hunt_digital", "product_hunt_manufacturing", "reports", "session_check", "publish", "orders_follow"] as const;
export type TaskTypeKey = (typeof TASK_TYPE_KEYS)[number];

/** A step of a type: what it does (a verb and its generic words) and the defaults of its sheet. */
interface TypeStep {
  verb: Verb;
  text: string;
  elseGoto?: number | "end";
  startedBy: "claude" | "muse" | "site";
  handoffTo: "claude" | "muse" | "site" | "owner";
  /** an approximate time, in minutes — the owner corrects it; never measured */
  min: number;
}

export interface TaskType {
  key: TaskTypeKey;
  title: string;
  /** the line under the title on the tile */
  hint: string;
  domain: JobDomain;
  /** the default schedule (a one-time or weekly type starts from a day that has not passed) */
  when: (now: Date) => When;
  steps: readonly TypeStep[];
  /** the KIND of place the result is written by default; the owner names it (a topic, a card, a sheet) on the sheet */
  resultKind: ResultKind;
  /** what the owner has to fill in for this type, in his words */
  needs: readonly string[];
}

const ALWAYS = ["قواعد المهمة بنصها", "اسم المكان اللي بتنكتب فيه النتيجة"] as const;

export const TASK_TYPES: readonly TaskType[] = [
  {
    key: "daily",
    title: "يومية",
    hint: "كل يوم بنفس الوقت",
    domain: "ops",
    when: (now) => defaultWhen("daily", now),
    resultKind: "telegram_topic",
    steps: [
      { verb: "read", text: "اقرا اللي لازم يتشاف اليوم", startedBy: "site", handoffTo: "claude", min: 5 },
      { verb: "do", text: "نفّذ المطلوب", startedBy: "claude", handoffTo: "claude", min: 15 },
      { verb: "tell", text: "بلّغني بالنتيجة", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["شو بتقرا وشو بتنفّذ بالضبط", ...ALWAYS],
  },
  {
    key: "weekly",
    title: "أسبوعية",
    hint: "مرة بالأسبوع بيوم محدد",
    domain: "ops",
    when: (now) => defaultWhen("weekly", now),
    resultKind: "sheet",
    steps: [
      { verb: "read", text: "اقرا أرقام الأسبوع", startedBy: "site", handoffTo: "claude", min: 10 },
      { verb: "compare", text: "قارنها بالأسبوع اللي قبله", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "tell", text: "بلّغني بالفرق", startedBy: "claude", handoffTo: "owner", min: 3 },
    ],
    needs: ["أي أرقام بتنقرا وأي يوم", ...ALWAYS],
  },
  {
    key: "once",
    title: "مرة وحدة",
    hint: "مرة بوقت محدد وتخلص",
    domain: "ops",
    when: (now) => defaultWhen("once", now),
    resultKind: "ws_card",
    steps: [
      { verb: "do", text: "اكتب شو لازم ينعمل", startedBy: "site", handoffTo: "claude", min: 30 },
      { verb: "tell", text: "بلّغني لما تخلص", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["شو الشغلة ومين بيعملها", "اليوم والساعة", ...ALWAYS],
  },
  {
    key: "product_test",
    title: "تيست منتج",
    hint: "جهّز ← وافق ← شغّل ← تابع ← قرّر",
    domain: "ads",
    when: () => ({ kind: "now" }),
    resultKind: "telegram_topic",
    steps: [
      { verb: "do", text: "جهّز المحتوى للتيست", startedBy: "muse", handoffTo: "owner", min: 60 },
      { verb: "wait_me", text: "استنى موافقتي قبل ما يشتغل", startedBy: "site", handoffTo: "claude", min: 120 },
      { verb: "do", text: "شغّل التيست", startedBy: "claude", handoffTo: "claude", min: 20 },
      { verb: "read", text: "اقرا نتيجة التيست", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "decide", text: "إذا النتيجة بتستاهل الكمّ", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "tell", text: "بلّغني بالقرار", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["أي منتج", "شو معنى «النتيجة بتستاهل» (الشرط)", "مدة التيست", ...ALWAYS],
  },
  {
    key: "ads_round",
    title: "جولة إعلانات",
    hint: "اقرا ← قرّر ← نفّذ ← بلّغ",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "21:30" }),
    resultKind: "telegram_topic",
    steps: [
      { verb: "read", text: "اقرا أرقام الإعلانات", startedBy: "site", handoffTo: "claude", min: 10 },
      { verb: "decide", text: "إذا في إعلان بيحتاج إجراء", elseGoto: 3, startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "do", text: "نفّذ اللي بتسمح فيه القواعد", startedBy: "claude", handoffTo: "claude", min: 15 },
      { verb: "tell", text: "بلّغني بالنتيجة", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["الحد اللي بيعتبر الإعلان بيحتاج إجراء (من قواعدك)", "أي إجراءات مسموحة", ...ALWAYS],
  },
  {
    key: "team_follow",
    title: "متابعة فريق",
    hint: "اقرا ← قارن ← ذكّر ← بلّغ",
    domain: "ops",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "12:00" }),
    resultKind: "ws_card",
    steps: [
      { verb: "read", text: "اقرا شغل الفريق", startedBy: "site", handoffTo: "claude", min: 5 },
      { verb: "compare", text: "قارنه بالمطلوب", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "decide", text: "إذا في تأخير", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 2 },
      { verb: "ask", text: "ذكّر صاحب الشغل", startedBy: "claude", handoffTo: "owner", min: 10 },
      { verb: "tell", text: "بلّغني بالمتأخر", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["مين بالفريق وشو المطلوب منه", "شو معنى «تأخير»", ...ALWAYS],
  },
  {
    key: "product_hunt",
    title: "صيد منتجات (قديم)",
    hint: "قديم: صيد واحد. اختار الرقمي أو التصنيعي تحت",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "10:00" }),
    resultKind: "sheet",
    steps: [
      { verb: "read", text: "دوّر على منتجات جديدة", startedBy: "site", handoffTo: "claude", min: 30 },
      { verb: "compare", text: "قارنها بالمعايير", startedBy: "claude", handoffTo: "claude", min: 15 },
      { verb: "decide", text: "إذا في منتج مناسب", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "do", text: "سجّل المنتجات المناسبة", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "tell", text: "بلّغني بالمنتجات", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["وين بيدوّر", "المعايير اللي بتحدد «مناسب»", ...ALWAYS],
  },
  {
    key: "product_hunt_digital",
    title: "صيد المنتجات الرقمية",
    hint: "دوّر ← اتأكد إنو جديد ← قارن ← سجّل ← بلّغ",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "10:00" }),
    resultKind: "sheet",
    steps: [
      { verb: "read", text: "دوّر على منتجات رقمية جديدة", startedBy: "site", handoffTo: "claude", min: 30 },
      { verb: "compare", text: "اتأكد إنو ما شفناه من قبل (سجل «شفناه» تبع الصيد الرقمي)", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "compare", text: "قارنها بالمعايير", startedBy: "claude", handoffTo: "claude", min: 15 },
      { verb: "decide", text: "إذا في منتج مناسب", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "do", text: "سجّل المنتجات المناسبة (نتيجة الصيد الرقمي)", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "tell", text: "بلّغني بالمنتجات", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["وين بيدوّر (مصادر الصيد الرقمي)", "المعايير اللي بتحدد «مناسب»", "سجل «شفناه» للصيد الرقمي", ...ALWAYS],
  },
  {
    key: "product_hunt_manufacturing",
    title: "صيد المنتجات التصنيعية",
    hint: "دوّر ← اتأكد إنو جديد ← اقترح التركيبة ← سجّل ← بلّغ",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "10:00" }),
    resultKind: "sheet",
    steps: [
      { verb: "read", text: "دوّر على منتجات تصنيعية (حسب خطوط الصيد اللي بتحددها)", startedBy: "site", handoffTo: "claude", min: 30 },
      { verb: "compare", text: "اتأكد إنو ما شفناه من قبل (سجل «شفناه» تبع الصيد التصنيعي)", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "compare", text: "قارنها بالمعايير", startedBy: "claude", handoffTo: "claude", min: 15 },
      { verb: "decide", text: "إذا في منتج مناسب", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 5 },
      { verb: "do", text: "اقترح التركيبة وسجّل: المنتج والتركيبة المقترحة ومن أي منصة إجت الفكرة والرابط", startedBy: "claude", handoffTo: "claude", min: 20 },
      { verb: "tell", text: "بلّغني بالمنتجات", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["وين بيدوّر (مصادر الصيد التصنيعي)", "المعايير اللي بتحدد «مناسب»", "دورة الصيد بالأيام", "سجل «شفناه» للصيد التصنيعي", ...ALWAYS],
  },
  {
    key: "reports",
    title: "تقارير",
    hint: "اجمع ← اكتب ← ابعت",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "21:00" }),
    resultKind: "telegram_topic",
    steps: [
      { verb: "read", text: "اجمع الأرقام", startedBy: "site", handoffTo: "claude", min: 10 },
      { verb: "do", text: "اكتب التقرير", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "tell", text: "ابعت التقرير", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["أي أرقام بتدخل التقرير", "كل قديش (يومي ولا أسبوعي)", ...ALWAYS],
  },
  {
    key: "session_check",
    title: "تشيك جلسة",
    hint: "كل ساعتين: اقرا ← إذا انقطعت ← بلّغ",
    domain: "ops",
    when: () => ({ kind: "hourly", from: "10:00", to: "22:00", everyHours: 2 }),
    resultKind: "telegram_topic",
    steps: [
      { verb: "read", text: "افحص إذا الجلسة شغّالة", startedBy: "site", handoffTo: "claude", min: 3 },
      { verb: "decide", text: "إذا انقطعت", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 1 },
      { verb: "tell", text: "بلّغني فوراً", startedBy: "claude", handoffTo: "owner", min: 1 },
    ],
    needs: ["أي جلسة بتنفحص", ...ALWAYS],
  },
  {
    key: "publish",
    title: "نشر محتوى",
    hint: "جهّز ← وافق ← انشر ← بلّغ",
    domain: "ads",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "18:00" }),
    resultKind: "ws_card",
    steps: [
      { verb: "do", text: "جهّز المحتوى", startedBy: "muse", handoffTo: "owner", min: 45 },
      { verb: "wait_me", text: "استنى موافقتي قبل النشر", startedBy: "site", handoffTo: "claude", min: 60 },
      { verb: "do", text: "انشر المحتوى", startedBy: "claude", handoffTo: "claude", min: 10 },
      { verb: "tell", text: "بلّغني إنه اننشر", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["شو بيننشر ووين", "شروط الموافقة", ...ALWAYS],
  },
  {
    key: "orders_follow",
    title: "متابعة طلبات",
    hint: "اقرا ← قارن ← تابع ← بلّغ",
    domain: "ops",
    when: (now) => defaultWhen("daily", now, { kind: "daily", time: "11:00" }),
    resultKind: "ws_card",
    steps: [
      { verb: "read", text: "اقرا حالة الطلبات", startedBy: "site", handoffTo: "claude", min: 10 },
      { verb: "decide", text: "إذا في طلب متأخر", elseGoto: "end", startedBy: "claude", handoffTo: "claude", min: 3 },
      { verb: "ask", text: "تابع مع المسؤول", startedBy: "claude", handoffTo: "owner", min: 15 },
      { verb: "tell", text: "بلّغني بالمتأخر", startedBy: "claude", handoffTo: "owner", min: 2 },
    ],
    needs: ["أي طلبات (مين بيتابعها)", "شو معنى «متأخر»", ...ALWAYS],
  },
];

export const taskType = (key: string): TaskType | undefined => TASK_TYPES.find((t) => t.key === key);

/** The minutes of a type's steps added up by code («نحو 40 دقيقة»); a type's time is an approximation, never a measurement. */
export const typeMinutes = (t: TaskType): number => t.steps.reduce((s, x) => s + x.min, 0);
export const typeMinutesWords = (t: TaskType): string => minutesWords(typeMinutes(t));
export const typeResultWords = (t: TaskType): string => RESULT_KIND_WORDS[t.resultKind];

/**
 * The draft a type starts from (null for a key that is not a type). `assigneeKey` is «claude» (an agent, who carries the steps), the owner changes it; the name is suggested from the first step.
 * Every step carries its sheet defaults in `sheet`; the rules stay empty.
 */
export function typeDraft(key: string, now: Date): JobDraft | null {
  const t = taskType(key);
  if (!t) return null;
  const steps: DraftStep[] = t.steps.map((s) => ({
    verb: s.verb,
    text: s.text,
    ...(s.elseGoto !== undefined ? { elseGoto: s.elseGoto } : {}),
    sheet: { startedBy: s.startedBy, handoffTo: s.handoffTo, expectedMin: s.min },
  }));
  const draft = emptyDraft({ domain: t.domain, assigneeKey: "claude", when: t.when(now), steps, notifyOn: [...DEFAULT_NOTIFY] });
  return { ...draft, name: suggestName(steps) };
}
