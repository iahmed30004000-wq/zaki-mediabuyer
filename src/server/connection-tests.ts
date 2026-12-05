/**
 * «اختبر الربط»: ONE real read-only call per row, and the answer in the owner's words. Never writes, never sends a message, never echoes a value or a response body:
 * a failure says the status (or that nothing answered) and what to do. The credential is read from `process.env` — the overlay has already put the site's value there.
 */
import { driveFromEnv, forgetDriveToken, getFile } from "@/adapters/drive";
import { checkOrdersDoor, readCatalogue } from "@/adapters/oms";
import { omsErrorSentence } from "@/core/oms-error";
import { checkFcmAccess, fcmFromEnv, firebaseMissing } from "@/adapters/fcm";
import { projectProblem } from "@/core/push-advice";
import { readWaiting, repliesFromEnv } from "@/adapters/replies";
import { missingText } from "@/core/readiness";
import { pickModel } from "@/core/engine";
import { capiSendOn } from "@/core/capi";
import { statusWords } from "@/core/connections";
import { DEFAULT_API_VERSION, effectiveVersion, versionWarning } from "@/core/meta-versions";
import { siteConfigFrom } from "@/core/step-exec";
import { inspectServiceAccount } from "@/core/service-account";
import { publishLine, type PublishFacts } from "@/core/workspace-publish";
import { groupRows } from "@/core/telegram-topics";
import { audit } from "./audit";
import { db } from "./db";
import { loadBook } from "./topics";

export interface TestResult {
  ok: boolean;
  message: string;
  /** n8n only (D193): the read of the workflow list with the API key was accepted. Kept beside the result so the readiness row «n8n (فحص الحالة)» can say «مربوط» only after a real call */
  apiOk?: boolean;
}

const T = 15_000;
const hostOf = (u: string): string => {
  try {
    return new URL(u).host;
  } catch {
    return "العنوان";
  }
};
const unreachable = (what: string) => `ما قدرت أوصل لـ ${what} — اتأكد من العنوان وإنو الموقع شغّال`;

async function bearerGet(base: string, path: string, token: string, what: string, fetchImpl: typeof fetch): Promise<{ ok: true; json: unknown } | { ok: false; message: string }> {
  let res: Response;
  try {
    res = await fetchImpl(`${base.replace(/\/+$/, "")}${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, signal: AbortSignal.timeout(T) });
  } catch {
    return { ok: false, message: unreachable(what) };
  }
  if (!res.ok) return { ok: false, message: statusWords(res.status, what) };
  try {
    return { ok: true, json: await res.json() };
  } catch {
    return { ok: false, message: `${what} ردّ بشي مش JSON` };
  }
}

/** What is saved beside the token, said without calling anyone (the same read-only test; nothing new is asked of Meta). */
function metaSavedLine(): string {
  const set = (n: string) => !!process.env[n]?.trim();
  return `مجموعة البيانات: ${set("META_DATASET_ID") ? "مكتوبة" : "بتنسحب من الحساب"} · كود التجربة: ${set("CAPI_TEST_EVENT_CODE") ? "مكتوب (الأحداث بتطلع تجربة)" : "مش مكتوب"} · إرسال الشراء: ${capiSendOn() ? "شغّال" : "مطفي"}.`;
}

/** One read-only call to Telegram's API. The key is part of its address, so nothing of an error is kept: only the status. */
async function telegramRead(fetchImpl: typeof fetch, token: string, method: string, query = ""): Promise<{ ok: true; json: { result?: { username?: string; id?: number; status?: string } } } | { ok: false; status: number | null }> {
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}${query}`, { signal: AbortSignal.timeout(T) });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, json: (await res.json().catch(() => ({}))) as { result?: { username?: string; id?: number; status?: string } } };
  } catch {
    return { ok: false, status: null };
  }
}

/**
 * The groups of the topics register (T9): for each one that has a number, is the bot an administrator there? Two reads per group (`getChat`, `getChatMember` of the bot itself), at most ten groups, nothing sent. A group the bot cannot see
 * or is not an administrator in is named, because that is the one the topic messages would not reach. An empty register says nothing.
 */
async function topicGroupsLine(fetchImpl: typeof fetch, token: string, botId: number | undefined): Promise<string> {
  const book = await loadBook().catch(() => null);
  if (!book || !botId) return "";
  const groups = groupRows(book).filter((g) => g.chatId).slice(0, 10);
  if (!groups.length) return "";
  const bad: string[] = [];
  for (const g of groups) {
    const m = await telegramRead(fetchImpl, token, "getChatMember", `?chat_id=${encodeURIComponent(g.chatId!)}&user_id=${botId}`);
    if (!m.ok) bad.push(`${g.name} (ما بيشوفه)`);
    else if (m.json.result?.status !== "administrator" && m.json.result?.status !== "creator") bad.push(`${g.name} (مش مشرف)`);
  }
  return bad.length ? ` جروبات التوبيكات: ${groups.length - bad.length} من ${groups.length} البوت مشرف فيها — ناقص: ${bad.join("، ")}.` : ` جروبات التوبيكات: البوت مشرف بالـ${groups.length}.`;
}

/**
 * A model row's test (T6): ONE read of the model list (`GET {address}/models`) and a check that the typed name is on it. No question is ever sent to the model, so nothing —
 * not a number, not a name — leaves with the test. The key goes in the header only; a refused answer is said by its status, never its body.
 */
async function modelListTest(which: "INTERNAL" | "EXTERNAL", fetchImpl: typeof fetch): Promise<TestResult> {
  const base = process.env[`${which}_MODEL_BASE_URL`]?.trim().replace(/\/+$/, "");
  const key = process.env[`${which}_MODEL_KEY`]?.trim();
  const name = process.env[`${which}_MODEL_NAME`]?.trim();
  const what = which === "INTERNAL" ? "النموذج الداخلي" : "النموذج الخارجي";
  if (!base) return { ok: false, message: `اكتب عنوان ${what} أول` };
  if (which === "EXTERNAL" && !key) return { ok: false, message: "اكتب مفتاح النموذج الخارجي — بلاه ما بيشتغل" };
  if (which === "EXTERNAL" && !name) return { ok: false, message: "اكتب اسم النموذج الخارجي" };
  let res: Response;
  try {
    res = await fetchImpl(`${base}/models`, { headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, redirect: "error", signal: AbortSignal.timeout(T) });
  } catch {
    return { ok: false, message: unreachable(what) };
  }
  if (!res.ok) return { ok: false, message: statusWords(res.status, what) };
  const list = ((await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null)?.data;
  const ids = Array.isArray(list) ? list.map((m) => m.id).filter((x): x is string => typeof x === "string") : [];
  if (!ids.length) return { ok: false, message: `${what} ردّ بلا أسماء نماذج — اتأكد إنو العنوان بينتهي بـ /v1` };
  const some = ids.slice(0, 12).join(" · ");
  if (name && !ids.includes(name)) return { ok: false, message: `النموذج «${name}» مش بقائمة ${what}. الموجود: ${some}` };
  return { ok: true, message: `تمام — ${what} ردّ${name ? ` و«${name}» موجود` : ""}. قراءة بس: ما انسأل شي ولا انبعت أي نص. الموجود: ${some}` };
}

type Tester = (fetchImpl: typeof fetch) => Promise<TestResult>;

const TESTS: Record<string, Tester> = {
  async meta(fetchImpl) {
    const why = missingText("meta");
    if (why) return { ok: false, message: why };
    const version = process.env.META_API_VERSION?.trim() || DEFAULT_API_VERSION;
    let res: Response;
    try {
      res = await fetchImpl(`https://graph.facebook.com/${version}/me?fields=id,name`, { headers: { authorization: `Bearer ${process.env.META_SYSTEM_USER_TOKEN}` }, signal: AbortSignal.timeout(T) });
    } catch {
      return { ok: false, message: unreachable("ميتا") };
    }
    if (res.status === 400 || res.status === 401) return { ok: false, message: "ميتا رفض التوكن (غلط أو انتهى) — خذ توكن جديد من System Users" };
    if (!res.ok) return { ok: false, message: statusWords(res.status, "ميتا") };
    const j = (await res.json().catch(() => ({}))) as { name?: string };
    return { ok: true, message: `تمام — ميتا قبلت التوكن${j.name ? ` (${j.name})` : ""} بإصدار ${version}. قراءة بس، ما انغيّر شي. ${metaSavedLine()}${versionWarning(version) ? ` تنبيه: ${versionWarning(version)}. والموقع بيستعمل ${effectiveVersion(version).version} بداله بالمزامنة.` : ""}` };
  },

  async drive(fetchImpl) {
    // 1) the file itself, offline: is it a service-account file (nothing of it is repeated)
    const file = inspectServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "");
    if (!file.ok) return { ok: false, message: process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ? `ملف الـService Account: ${file.error}` : "ملف الـService Account ناقص — ارفعه أو الصق محتواه" };
    const o = driveFromEnv();
    if (!o) return { ok: false, message: "ملف الـService Account ناقص أو مش صحيح" };
    // 2) one fresh sign-in with it, then only READS of the folders (never a write, never a delete)
    forgetDriveToken();
    const ids = [["مجلد المنتجات", process.env.DRIVE_PRODUCTS_FOLDER_ID], ["مجلد المكتبة", process.env.DRIVE_PRODUCTION_FOLDER_ID], ["مجلد الاستوديو", process.env.DRIVE_STUDIO_FOLDER_ID], ["ملف السجل", process.env.DRIVE_REGISTER_FILE_ID]].filter((x): x is [string, string] => !!x[1]?.trim());
    const checks = ids.length ? ids : ([["حساب درايف", "root"]] as [string, string][]);
    const done: string[] = [];
    for (const [label, id] of checks) {
      try {
        const f = await getFile({ ...o, fetch: fetchImpl }, id.trim());
        done.push(`${label}: «${f.name}»`);
      } catch (e) {
        const m = /answered (\d+)/.exec(e instanceof Error ? e.message : "");
        const status = m ? Number(m[1]) : 0;
        if (status === 404) return { ok: false, message: `${label}: مش موجود أو ما انشارك مع إيميل الـService Account` };
        return { ok: false, message: status ? statusWords(status, `درايف (${label})`) : unreachable("جوجل") };
      }
    }
    return { ok: true, message: `تمام — الحساب ${file.info.email} دخل وقريت ${done.join(" · ")}. قراءة بس، ما انغيّر شي` };
  },

  async firebase(fetchImpl) {
    const missing = firebaseMissing();
    if (missing.length) return { ok: false, message: `إشعارات الجوال مش مجهّزة — ناقص: ${missing.join(" · ")}. الصقهم هون.` };
    const c = fcmFromEnv();
    if (!c) return { ok: false, message: "ملف الـService Account مش صحيح أو ما فيه رقم المشروع" };
    // D203: the phone registers with the project of the web values; the server sends through the service account's: a difference is «not found» for every push
    const different = projectProblem(process.env, c.account.project_id);
    if (different) return { ok: false, message: different };
    const r = await checkFcmAccess({ ...c, fetch: fetchImpl });
    if (r.ok) return { ok: true, message: "تمام — جوجل قبلت ملف الـService Account. ما انبعت إشعار لحدا (جرّب من «الإعدادات ← الإشعارات»)" };
    if (r.reason === "bad_key") return { ok: false, message: "المفتاح الخاص بالملف مش صحيح — نزّل ملف جديد من Service accounts" };
    if (r.reason === "key_refused") return { ok: false, message: "جوجل رفضت ملف الـService Account (انسحب أو انحذف) — اعمل مفتاح جديد وارفعه" };
    return { ok: false, message: r.status ? statusWords(r.status, "جوجل") : unreachable("جوجل") };
  },

  // the test asks exactly what the pull asks (audit fix A1/A2): the catalogue with its cost fields, then the orders door
  async oms(fetchImpl) {
    const why = missingText("oms");
    if (why) return { ok: false, message: why };
    const o = { baseUrl: process.env.OMS_BASE_URL!, token: (process.env.OMS_TOKEN ?? process.env.OMS_API_TOKEN)!, fetch: fetchImpl, sleep: async () => {} };
    try {
      const { products, costsRefused } = await readCatalogue(o);
      await checkOrdersDoor(o);
      if (costsRefused) return { ok: false, message: `الـOMS ردّ بـ ${products.length} منتج بلا تكلفة: ${omsErrorSentence(costsRefused)}` };
      return { ok: true, message: `تمام — الـOMS ردّ: ${products.length} منتج، وباب الطلبات ردّ. قراءة بس` };
    } catch (e) {
      return { ok: false, message: omsErrorSentence(e instanceof Error ? e.message : String(e)) };
    }
  },

  // the model list, then ONE tiny chat call: the model's name and how long it took
  async engine(fetchImpl) {
    const base = process.env.ENGINE_BASE_URL?.trim().replace(/\/+$/, "");
    const key = process.env.ENGINE_API_KEY?.trim();
    if (!base || !key) return { ok: false, message: "الصق عنوان سيرفرك ومفتاحه أول" };
    const r = await bearerGet(base, "/models", key, "سيرفري", fetchImpl);
    if (!r.ok) return r;
    const list = (r.json as { data?: { id?: unknown }[] } | null)?.data;
    const ids = Array.isArray(list) ? list.map((m) => m.id).filter((x): x is string => typeof x === "string") : [];
    if (!ids.length) return { ok: false, message: "السيرفر ردّ بلا أسماء نماذج — اتأكد إنو العنوان بينتهي بـ /v1" };
    const some = ids.slice(0, 12).join(" · ");
    const typed = process.env.ENGINE_MODEL?.trim();
    const model = typed || pickModel(ids);
    if (!model) return { ok: false, message: `المفتاح مقبول، بس ما في نموذج DeepSeek. اكتب اسم نموذج — الموجود: ${some}` };
    if (!ids.includes(model)) return { ok: false, message: `النموذج «${model}» مش بالقائمة. الموجود: ${some}` };
    const t0 = Date.now();
    let res: Response;
    try {
      res = await fetchImpl(`${base}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: "user", content: "قل: تمام" }] }), redirect: "error", signal: AbortSignal.timeout(45_000) });
    } catch {
      return { ok: false, message: `النموذج «${model}» ما ردّ خلال 45 ثانية` };
    }
    if (!res.ok) return { ok: false, message: statusWords(res.status, "سيرفري") };
    const answered = Array.isArray(((await res.json().catch(() => null)) as { choices?: unknown[] } | null)?.choices);
    if (!answered) return { ok: false, message: "السيرفر ردّ بشكل مش متل OpenAI" };
    return { ok: true, message: `تمام — «${model}» ردّ خلال ${Date.now() - t0} ملّي ثانية. نماذج السيرفر: ${some}` };
  },

  // Two reads, nothing written: n8n's own health address, then — when the API key is saved — ONE list of the workflows (`GET /api/v1/workflows?limit=1`, the key in the `X-N8N-API-KEY` header, the way n8n's public API takes it).
  // Nothing under /webhook/ is ever called, nothing is signed, the webhook secret never leaves, and the key is never written to a message or a log.
  async n8n(fetchImpl) {
    const c = siteConfigFrom(process.env);
    const key = process.env.N8N_API_KEY?.trim() || null;
    if (!c.n8nBase) return { ok: false, message: "اكتب عنوان n8n أول (https)" };
    // `siteConfigFrom` only ever gives an https origin (no user, no path): the same address rule the saved value passes, so a server value is held to it too
    if (!c.n8nSecret && !key) return { ok: false, message: "اكتب كلمة سر التوقيع أو مفتاح n8n (API) أول — بلاهم ما بيصير نداء" };
    const saved = `روابط n8n المسموحة: ${c.n8nPaths.length ? c.n8nPaths.length : "ولا واحد (ما رح ينفّذ شي)"}`;
    let res: Response;
    try {
      res = await fetchImpl(`${c.n8nBase}/healthz`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(T) });
    } catch {
      return { ok: false, message: unreachable("n8n") };
    }
    if (res.status >= 300 && res.status < 400) return { ok: false, message: "n8n رد بتحويل — اتأكد إنو العنوان هو عنوان n8n نفسه" };
    if (!res.ok) return { ok: false, message: statusWords(res.status, "n8n") };
    const up = "n8n شغّال وبيردّ";
    if (!key) return { ok: true, message: `تمام — ${up}. ${saved}. ما اننادى ولا رابط تنفيذ. (اكتب مفتاح n8n (API) لو بدك الفحص يقرا قائمة الفلوهات)` };
    let api: Response;
    try {
      api = await fetchImpl(`${c.n8nBase}/api/v1/workflows?limit=1`, { method: "GET", headers: { "X-N8N-API-KEY": key, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(T) });
    } catch {
      return { ok: false, apiOk: false, message: unreachable("n8n") };
    }
    if (api.status >= 300 && api.status < 400) return { ok: false, apiOk: false, message: "n8n رد بتحويل — اتأكد إنو العنوان هو عنوان n8n نفسه" };
    if (api.status === 401 || api.status === 403) return { ok: false, apiOk: false, message: "n8n رفض المفتاح (غلط أو انلغى أو بلا صلاحية قراءة) — اعمل مفتاح جديد من n8n ← Settings ← n8n API" };
    if (api.status === 404) return { ok: false, apiOk: false, message: "n8n شغّال بس الـ API مش مفتوح عنده — فعّلها من n8n ← Settings ← n8n API" };
    if (!api.ok) return { ok: false, apiOk: false, message: statusWords(api.status, "n8n") };
    const body = (await api.json().catch(() => null)) as { data?: unknown } | null;
    if (!Array.isArray(body?.data)) return { ok: false, apiOk: false, message: "n8n ردّ بشكل مش متوقّع — اتأكد إنو العنوان هو عنوان n8n نفسه" };
    const hook = c.n8nSecret ? saved : "كلمة سر التوقيع لسا ناقصة، فتنفيذ الخطوات ما بيشتغل";
    return { ok: true, apiOk: true, message: `تمام — ${up} والمفتاح مقبول (قراءة بس). ${hook}. ما اننادى ولا رابط تنفيذ` };
  },
  model_internal: (fetchImpl) => modelListTest("INTERNAL", fetchImpl),
  model_external: (fetchImpl) => modelListTest("EXTERNAL", fetchImpl),

  async replies(fetchImpl) {
    const o = repliesFromEnv(fetchImpl);
    if (!o) return { ok: false, message: missingText("replies") ?? "نظام الردود مش مربوط" };
    // ONE call: the counts of the open conversations
    try {
      const waiting = await readWaiting(o);
      return { ok: true, message: `تمام — نظام الردود ردّ: ${waiting} محادثة منتظرة بلا موظف. قراءة بس` };
    } catch (e) {
      const m = /answered (\d+)/.exec(e instanceof Error ? e.message : "");
      if (m) return { ok: false, message: statusWords(Number(m[1]), "نظام الردود") };
      if (e instanceof Error && e.name === "ZodError") return { ok: false, message: "نظام الردود ردّ بشكل مش متل Chatwoot — اتأكد من العنوان" };
      if (e instanceof Error && e.message.startsWith("رقم حساب")) return { ok: false, message: e.message };
      return { ok: false, message: unreachable(hostOf(o.baseUrl)) };
    }
  },

  async telegram(fetchImpl) {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chat = process.env.TELEGRAM_OWNER_CHAT_ID?.trim();
    if (!token) return { ok: false, message: "اكتب مفتاح البوت أول (من @BotFather)" };
    if (!chat) return { ok: false, message: "اكتب رقم محادثتك (من @userinfobot)" };
    // two reads, no message sent: who the bot is, and whether it can see the chat
    const me = await telegramRead(fetchImpl, token, "getMe");
    if (!me.ok) return { ok: false, message: me.status === 401 || me.status === 404 ? "تيليجرام رفض المفتاح (غلط أو انلغى) — خذ المفتاح من @BotFather من جديد" : me.status === null ? unreachable("تيليجرام") : statusWords(me.status, "تيليجرام") };
    const c = await telegramRead(fetchImpl, token, "getChat", `?chat_id=${encodeURIComponent(chat)}`);
    const bot = me.json.result?.username ? `@${me.json.result.username}` : "البوت";
    if (!c.ok) return { ok: false, message: c.status === 400 || c.status === 403 ? `المفتاح تمام (${bot}) بس ما قدر يشوف هالمحادثة — ابعت للبوت رسالة أول (اضغط Start) وتأكد من الرقم` : c.status === null ? unreachable("تيليجرام") : statusWords(c.status, "تيليجرام") };
    // the other chats he listed (T6): one read each, at most ten; a chat the bot cannot see is said, it does not fail the card
    const extra = (process.env.TELEGRAM_ALLOWED_CHAT_IDS ?? "").split(",").map((x) => x.trim()).filter((x) => x && x !== chat).slice(0, 10);
    let blind = 0;
    for (const id of extra) if (!(await telegramRead(fetchImpl, token, "getChat", `?chat_id=${encodeURIComponent(id)}`)).ok) blind++;
    const more = extra.length ? ` المحادثات التانية: ${extra.length - blind} من ${extra.length} بيشوفها.` : "";
    const groups = await topicGroupsLine(fetchImpl, token, me.json.result?.id);
    return { ok: true, message: `تمام — ${bot} شغّال وبيشوف محادثتك. قراءة بس، ما انبعتت رسالة.${more}${groups}` };
  },

  // T7 · D158 — Hermes: READ-ONLY, nothing is sent. The address gets ONE plain GET of its root (no key in it, no body: only «does it answer»); the chat gets Telegram's `getMe` + `getChat`.
  // Every route that is written must pass. The key itself can only be proven by a real request, so the sentence says so instead of pretending.
  async hermes(fetchImpl) {
    const base = process.env.HERMES_BASE_URL?.trim().replace(/\/+$/, "");
    const key = process.env.HERMES_TOKEN?.trim();
    const chat = process.env.TELEGRAM_HERMES_CHAT_ID?.trim();
    if (!base && !key && !chat) return { ok: false, message: "اكتب عنوان هيرمز ومفتاحه، أو رقم محادثته بتيليجرام" };
    if (base && !key) return { ok: false, message: "اكتب مفتاح هيرمز — عنوان بلا مفتاح ما بيشتغل" };
    if (key && !base && !chat) return { ok: false, message: "اكتب عنوان هيرمز" };
    const parts: string[] = [];
    if (base && key) {
      let res: Response;
      try {
        res = await fetchImpl(`${base}/`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(T) });
      } catch {
        return { ok: false, message: unreachable("هيرمز") };
      }
      if (res.status >= 300 && res.status < 400) return { ok: false, message: "هيرمز رد بتحويل — اتأكد إنو العنوان هو عنوان هيرمز نفسه" };
      if (res.status >= 500) return { ok: false, message: statusWords(res.status, "هيرمز") };
      parts.push("العنوان بيردّ (المفتاح بيتأكد من أول طلب حقيقي، لأن الفحص ما بيبعت طلب)");
    }
    if (chat) {
      const bot = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!bot) return { ok: false, message: "رقم محادثة هيرمز مكتوب بس مفتاح بوت تيليجرام ناقص — اكتبه ببطاقة تيليجرام أول" };
      const me = await telegramRead(fetchImpl, bot, "getMe");
      if (!me.ok) return { ok: false, message: me.status === 401 || me.status === 404 ? "تيليجرام رفض مفتاح البوت — اتأكد منه ببطاقة تيليجرام" : me.status === null ? unreachable("تيليجرام") : statusWords(me.status, "تيليجرام") };
      const c = await telegramRead(fetchImpl, bot, "getChat", `?chat_id=${encodeURIComponent(chat)}`);
      if (!c.ok) return { ok: false, message: c.status === 400 || c.status === 403 ? "البوت ما بيشوف محادثة هيرمز — ضيف البوت للمحادثة وتأكد من الرقم" : c.status === null ? unreachable("تيليجرام") : statusWords(c.status, "تيليجرام") };
      parts.push("البوت بيشوف محادثة هيرمز");
    }
    return { ok: true, message: `تمام — ${parts.join(" · ")}. قراءة بس: ما انبعت طلب ولا رسالة لهيرمز` };
  },

  async workspace(fetchImpl) {
    const why = missingText("workspace");
    if (why) return { ok: false, message: why };
    const r = await bearerGet(process.env.WORKSPACE_BASE_URL!, "/api/v1/boards", process.env.WORKSPACE_API_TOKEN!, "Workspace", fetchImpl);
    if (!r.ok) return r;
    // the door answers `{ data: [...] }` (workspace-door.v1, the same envelope syncWorkspace reads); a bare array or `{ boards }` still counts
    const j = r.json as { data?: unknown; boards?: unknown } | unknown[] | null;
    const list = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.boards) ? j.boards : [];
    const n = list.length;
    // W2: does the key hold the extension (moves, the card's log, the people numbers)? One read that only the new key may make
    const more = await bearerGet(process.env.WORKSPACE_BASE_URL!, "/api/v1/people/stats", process.env.WORKSPACE_API_TOKEN!, "Workspace", fetchImpl);
    const extension = more.ok ? "الباب الجديد (النقل والسجل وأرقام الناس) شغّال" : "الباب الجديد لسا مش مربوط: اعمل مفتاح جديد من «توكنات الأنظمة» بالورك سبيس والصقه هون، وبعدين الغِ القديم";
    return { ok: true, message: `تمام — Workspace ردّ: ${n} لوح. ${extension}. ${publishLine(await publishFacts(), new Date())}` };
  },
};

/** What the site knows about the cards it really sent (read-only; never fails the test). */
async function publishFacts(): Promise<PublishFacts | null> {
  try {
    const [pushed, last, refused, why] = await Promise.all([
      db.task.count({ where: { wsId: { not: null } } }),
      db.task.findFirst({ where: { wsId: { not: null }, wsSyncedAt: { not: null } }, orderBy: { wsSyncedAt: "desc" }, select: { wsSyncedAt: true } }),
      db.task.count({ where: { wsId: null, wsError: { not: null }, archivedAt: null } }),
      db.task.findFirst({ where: { wsId: null, wsError: { not: null }, archivedAt: null }, orderBy: { updatedAt: "desc" }, select: { wsError: true } }),
    ]);
    return { pushed, lastPushedAt: last?.wsSyncedAt ?? null, refused, lastRefusal: why?.wsError ?? null };
  } catch {
    return null;
  }
}

export const testableRows = Object.keys(TESTS);

/** Run the test of one row and write it to the audit log (the key and the result, nothing else). */
export async function testRow(key: string, userId: string, fetchImpl: typeof fetch = fetch): Promise<TestResult> {
  const t = TESTS[key];
  const r: TestResult = t ? await t(fetchImpl).catch(() => ({ ok: false, message: "صار خطأ بالفحص — جرّب كمان مرة" })) : { ok: false, message: "ما في فحص قراءة لهالرابط" };
  // the sentence is kept beside the result (it never holds a value or a body): the row reads «مفصول» with it (A2)
  await audit({ type: "user", id: userId }, "connection.test", { type: "connection", id: key }, { after: { ok: r.ok, message: r.message, ...(r.apiOk === undefined ? {} : { apiOk: r.apiOk }) } });
  return r;
}
