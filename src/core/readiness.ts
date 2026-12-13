/**
 * WHAT EACH LINK NEEDS (v3 · R), pure. With `MOCK_MODE=0` nothing pretends: a path that writes to (or reads from) a system whose
 * key is missing stops with a sentence in Arabic that names the environment variable — never a quiet «skipped», never a made-up
 * success. `MOCK_MODE=1` is the one labelled demo and is left alone. The values of the keys are never read here: only whether
 * they are there.
 *
 * Meta has one more lock: nothing is written to Meta until the owner flips «تجريبي ← حقيقي» on the Meta card in «الربط» (D144) and confirms
 * he saw a write work on the test ad account — his own «yes, write for real now». The first time, the token must see ONLY the test ad
 * account, so the first real write can only land there (docs/LIVE_CHECKS.md). The server environment cannot flip it.
 */

import { fieldOf, rowOfField } from "./connections";
import { keyWords } from "./key-words";
import { writeModeOf, type SavedWriteMode } from "./meta-write-mode";

export type Env = Record<string, string | undefined>;

export interface Integration {
  key: string;
  label: string;
  /** every group must have at least one variable set (the names inside a group are alternatives) */
  needs: string[][];
  /** it sends something out (a message, a file, a change) — not only reads */
  writes: boolean;
  /** the worker jobs whose last successful run says «it really worked» */
  jobs: string[];
  /** where the real call is recorded when it is not a worker job (the panel reads it) */
  probe?: "telegram" | "telegramIn" | "assistant" | "n8n" | "n8nApi" | "workspace" | "hermes" | "none";
  /** said once on the panel: what it is for */
  why: string;
  /** later, by the owner's own order */
  later?: boolean;
}

export const INTEGRATIONS: Integration[] = [
  { key: "assistant", label: "المساعد الذكي (Claude)", needs: [["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"]], writes: false, jobs: [], probe: "assistant", why: "بيجاوب من أرقامك ويعمل مهام ومسودات (بدّه السماح للموديل الخارجي)" },
  { key: "meta", label: "ميتا (قراءة)", needs: [["META_SYSTEM_USER_TOKEN"]], writes: false, jobs: ["meta.sync"], why: "سحب الصرف والنتائج" },
  { key: "metaWrite", label: "ميتا (كتابة)", needs: [["META_SYSTEM_USER_TOKEN"]], writes: true, jobs: ["meta.upload"], why: "أي تغيير على الحملات — مقفولة لحد ما يتفحص على الحساب التجريبي" },
  { key: "oms", label: "الـ OMS", needs: [["OMS_BASE_URL"], ["OMS_TOKEN", "OMS_API_TOKEN"]], writes: false, jobs: ["oms.sync"], why: "الطلبات الحقيقية — الحقيقة اللي بنقرر عليها" },
  { key: "telegram", label: "تيليجرام", needs: [["TELEGRAM_BOT_TOKEN"], ["TELEGRAM_OWNER_CHAT_ID"]], writes: true, jobs: ["alerts.send"], probe: "telegram", why: "التنبيهات والتقارير و«اوقف»" },
  { key: "telegramIn", label: "تيليجرام — استقبال «اوقف»", needs: [["TELEGRAM_BOT_TOKEN"], ["TELEGRAM_OWNER_CHAT_ID"], ["TELEGRAM_WEBHOOK_SECRET"]], writes: false, jobs: [], probe: "telegramIn", why: "أي رسالة «اوقف» بتصير إيقاف مسجّل (والصرف بيتعمل من الموقع بس)" },
  { key: "workspace", label: "Zaki Workspace — مهام الفريق", needs: [["WORKSPACE_BASE_URL"], ["WORKSPACE_API_TOKEN"]], writes: true, jobs: ["workspace.sync"], probe: "workspace", why: "دفع مهام الأشخاص وسحب «خلص»" },
  { key: "mashhad", label: "المشهد — الفيديوهات الجاهزة", needs: [["MASHHAD_BASE_URL"], ["MASHHAD_API_TOKEN"]], writes: false, jobs: ["video.pull"], probe: "none", why: "قراءة الفيديوهات اللي خلّصوها (باب القراءة عندهم وقراءتها من الموقع لسا ما انبنوا، فالسطر فاضي لحد ما ينبنوا)" },
  { key: "n8n", label: "n8n (تنفيذ الخطوات)", needs: [["N8N_BASE_URL"], ["N8N_WEBHOOK_SECRET"]], writes: true, jobs: [], probe: "n8n", why: "زر «من الموقع» ومواعيد المهام" },
  { key: "n8nApi", label: "n8n (فحص الحالة)", needs: [["N8N_BASE_URL"], ["N8N_API_KEY"]], writes: false, jobs: [], probe: "n8nApi", why: "قراءة حالة الفلوهات (بيصير «مربوط» بعد ما تضغط «اختبر» وينجح)" },
  { key: "web", label: "الويب (المواقع المسموحة)", needs: [["STEP_HTTP_ALLOW"]], writes: false, jobs: [], probe: "none", why: "المواقع اللي الموقع بيقرا منها بمهامه — أي موقع مش بالقائمة ممنوع" },
  { key: "drive", label: "درايف — الوارد", needs: [["GOOGLE_SERVICE_ACCOUNT_JSON"], ["DRIVE_PRODUCTS_FOLDER_ID"]], writes: true, jobs: ["creative.intake"], why: "استلام الفيديوهات ونقلها (ولا حذف)" },
  { key: "driveLibrary", label: "درايف — مكتبة الفيديوهات", needs: [["GOOGLE_SERVICE_ACCOUNT_JSON"], ["DRIVE_PRODUCTION_FOLDER_ID"]], writes: false, jobs: ["drive.library"], why: "ربط كل فيديو بملفه وسيناريوه" },
  { key: "studioDrive", label: "درايف — الاستوديو", needs: [["GOOGLE_SERVICE_ACCOUNT_JSON"], ["DRIVE_STUDIO_FOLDER_ID"]], writes: false, jobs: ["creative.intake.studio"], why: "قراءة مجلد الاستوديو" },
  { key: "replies", label: "نظام الردود", needs: [["REPLIES_BASE_URL"], ["REPLIES_TOKEN"]], writes: false, jobs: ["replies.sync"], why: "قدرة الرد وتجميد تكبير الرسائل" },
  { key: "engine", label: "المحرّك", needs: [["ENGINE_BASE_URL"], ["ENGINE_API_KEY"]], writes: false, jobs: [], probe: "none", why: "الموقع بينفّذ مهامه بنفسه" },
  { key: "model_internal", label: "النموذج الداخلي", needs: [["INTERNAL_MODEL_BASE_URL"]], writes: false, jobs: [], probe: "none", why: "الوكلاء اللي بيشتغلوا على نموذجك لحالك (والأسماء ما بتطلع منه)" },
  { key: "model_external", label: "النموذج الخارجي", needs: [["EXTERNAL_MODEL_BASE_URL"], ["EXTERNAL_MODEL_KEY"], ["EXTERNAL_MODEL_NAME"]], writes: false, jobs: [], probe: "none", why: "وكلاء التحليل والكتابة (بلا أي بيانات زبائن، ووضع الخصوصية بيوقّفه)" },
  { key: "routine", label: "منفّذ Claude", needs: [["CLAUDE_ROUTINE_URL"], ["CLAUDE_ROUTINE_TOKEN"]], writes: true, jobs: [], probe: "none", why: "الموقع بيشغّل مهام Claude بمواعيدها" },
  { key: "hermes", label: "هيرمز (طلبات الفيديو)", needs: [["HERMES_BASE_URL", "TELEGRAM_HERMES_CHAT_ID"], ["HERMES_TOKEN", "TELEGRAM_HERMES_CHAT_ID"]], writes: true, jobs: [], probe: "hermes", why: "وصول طلبات الفيديو لهيرمز" },
  { key: "firebase", label: "الإشعارات للجوال (Firebase)", needs: [["FIREBASE_API_KEY"], ["FIREBASE_PROJECT_ID"], ["FIREBASE_MESSAGING_SENDER_ID"], ["FIREBASE_APP_ID"], ["FIREBASE_VAPID_KEY"], ["FIREBASE_SERVICE_ACCOUNT_JSON"]], writes: true, jobs: [], probe: "none", why: "إشعار على الجوال والموقع مسكّر (من «الربط»)" },
];

export const integrationOf = (key: string): Integration => {
  const i = INTEGRATIONS.find((x) => x.key === key);
  if (!i) throw new Error(`integration ${key}`);
  return i;
};

const has = (env: Env, name: string) => !!env[name]?.trim();

/** The groups that have nothing set — each as the names the owner may use («A أو B»). Empty = it is linked. */
export function missingGroups(i: Integration, env: Env = process.env): string[] {
  return i.needs.filter((g) => !g.some((n) => has(env, n))).map((g) => g.join(" أو "));
}

export const isLinked = (key: string, env: Env = process.env): boolean => missingGroups(integrationOf(key), env).length === 0;

/**
 * What is missing and WHERE it is pasted (A2/A3): a key that has a box on the site is named by that box — «ميتا (قراءة) مش مربوط — ناقص: «توكن المستخدم
 * النظامي». الصقه بالإعدادات ← الربط ← سطر «ميتا (System User)».» — and only one without a box is named as a server setting. Null when it is linked.
 */
export function missingText(key: string, env: Env = process.env): string | null {
  const i = integrationOf(key);
  const groups = i.needs.filter((g) => !g.some((n) => has(env, n)));
  if (!groups.length) return null;
  const boxes = groups.map((g) => g.map((n) => ({ field: fieldOf(n), row: rowOfField(n) })).find((x) => x.field && x.row));
  if (boxes.every(Boolean)) {
    const rows = [...new Set(boxes.map((b) => `«${b!.row!.title}»`))];
    return `${i.label} مش مربوط — ناقص: ${boxes.map((b) => `«${b!.field!.label}»`).join(" و ")}. الصق${groups.length > 1 ? "هم" : "ه"} بالإعدادات ← الربط ← سطر ${rows.join(" و ")}.`;
  }
  return `${i.label} مش مربوط — ناقص: ${missingGroups(i, env).map(keyWords).join(" و")}. ${groups.length > 1 ? "بينحطوا" : "بينحط"} بإعدادات الخادم.`;
}

/** Thrown where a path would otherwise do nothing, or pretend. Its message is the sentence for the owner. */
export class MissingKeyError extends Error {
  constructor(
    public integration: string,
    message: string,
  ) {
    super(message);
    this.name = "MissingKeyError";
  }
}

/**
 * The site's own switch for the demo (the setting `demo.enabled`, default OFF), as last read from the database by `src/server/demo.ts`.
 * Only a PRODUCTION site looks at it; a dev/test server is on the demo when `MOCK_MODE=1` (that is how the team looks at the screens).
 */
let demoSwitch = false;
export const setDemoSwitch = (on: boolean): void => {
  demoSwitch = on;
};

/** The one truth table of the demo (pure): production → only the owner's switch; anywhere else → `MOCK_MODE=1`. The env var alone NEVER turns the demo on in production. */
export const demoFor = (env: Env, switchOn: boolean): boolean => (env.NODE_ENV === "production" ? switchOn : env.MOCK_MODE === "1");

/** The demo (sample numbers, decisions, rules) is on: the one labelled mock, it never stops here. Every screen and loader asks THIS, never `MOCK_MODE` itself. */
export const isDemo = (env: Env = process.env): boolean => demoFor(env, demoSwitch);

/** Stops with the sentence when the link is not there (never in the demo). */
export function requireKeys(key: string, env: Env = process.env): void {
  if (isDemo(env)) return;
  const t = missingText(key, env);
  if (t) throw new MissingKeyError(key, t);
}

export interface WriteGate {
  /** what the code does: «live» only when everything is in place */
  mode: "dry_run" | "live";
  /** why a live write was asked for and refused (null: nothing was asked, or all is in place) */
  error: string | null;
}

/**
 * The one place that says whether Meta may be written to. `dry_run` is the default and is honest (the item records what would
 * have been sent). «حقيقي» is the owner's saved and confirmed switch (`SavedWriteMode`, never the server environment); it is refused — loudly — while the Meta
 * key is missing. The token may come from the environment or from the encrypted connection in the database, so the caller says whether there is one (`hasToken`).
 */
export function metaWriteGate(saved: SavedWriteMode, hasToken: boolean): WriteGate {
  if (writeModeOf(saved) !== "live") return { mode: "dry_run", error: null };
  if (!hasToken) return { mode: "dry_run", error: "الكتابة على ميتا ما بتمشي — ناقص توكن ميتا (الصقه بالإعدادات ← الربط ← سطر «ميتا (System User)»)" };
  return { mode: "live", error: null };
}
