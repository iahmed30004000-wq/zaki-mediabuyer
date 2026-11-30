/**
 * WHAT WENT WRONG WITH THE OMS, IN THE OWNER'S WORDS (audit fix A1, D118) — pure. The adapter's error is for the log («OMS /products answered 403
 * (SCOPE_MISSING products.economics.read)»); this turns it into one Arabic sentence that says what happened and where it is fixed. No English key, no
 * response body and no value ever reaches the sentence.
 */

const ROW = "الإعدادات ← الربط ← سطر «الـOMS»";
const TOKENS = "الـOMS ← «توكنات الأنظمة» ← «الميديا باير»";

/** The OMS's own Arabic names of the scopes the media buyer needs (src/lib/v1/system-token.ts on the OMS). */
const SCOPE_AR: Record<string, string> = {
  "products.read": "قراءة المنتجات والعروض",
  "products.economics.read": "قراءة تكلفة المنتج وأجرة التوصيل والإرجاع ومدة المخزون",
  "products.costs.read": "قراءة تكلفة المنتج ومدة المخزون",
  "orders.attribution.read": "قراءة مصدر الطلبات وحالتها",
};

const ANSWERED = /OMS (\/[a-z/_-]+) answered (\d{3})(?: \(([A-Z_]+)(?: ([a-z._]+))?\))?/.source;
/** The scope the OMS named, else the one the door needs. */
const neededScope = (path: string, scope: string | undefined): string => scope ?? (path.startsWith("/orders") ? "orders.attribution.read" : "products.economics.read");

const FIELD_AR: Record<string, string> = {
  items: "قائمة العناصر",
  order_id: "رقم الطلب",
  product_code: "رمز المنتج",
  country: "البلد",
  channel: "القناة",
  status: "حالة الطلب",
  created_at: "تاريخ الطلب",
  order_value: "قيمة الطلب",
  currency: "العملة",
  code: "رمز المنتج",
  name: "اسم المنتج",
  next_cursor: "علامة الصفحة الجاية",
};

/** The field a schema refusal names (zod writes its issues as JSON), in Arabic; null when the message is not one. */
function schemaField(raw: string): string | null {
  if (!/"(code|path)"\s*:/.test(raw)) return null;
  const path = /"path"\s*:\s*\[([^\]]*)\]/.exec(raw)?.[1] ?? "";
  const names = [...path.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
  const last = names.at(-1);
  return (last && FIELD_AR[last]) || "حقل ناقص أو بشكل غلط";
}

export function omsErrorSentence(raw: string | null | undefined): string {
  const t = (raw ?? "").trim();
  if (!t) return "ما انعرف السبب";
  const refusals = [...t.matchAll(new RegExp(ANSWERED, "g"))];
  // two permissions missing are said together: fixing one alone would only show the other an hour later
  if (refusals.length > 1 && refusals.every((m) => m[2] === "403")) {
    const names = [...new Set(refusals.map((m) => `«${SCOPE_AR[neededScope(m[1]!, m[4])] ?? "صلاحية القراءة"}»`))];
    return `التوكن ناقصه ${names.join(" و")} — ضيفهم من ${TOKENS}`;
  }
  const answered = new RegExp(ANSWERED).exec(t);
  if (answered) {
    const [, path, status, , scope] = answered;
    const door = path!.startsWith("/orders") ? "الطلبات" : "المنتجات";
    if (status === "401") return `نظام الطلبات رفض التوكن (غلط أو انتهى) — اعمل توكن جديد من ${TOKENS} والصقه بـ ${ROW}`;
    if (status === "403") {
      const needed = neededScope(path!, scope);
      return `التوكن ما إله صلاحية لباب ${door}: ناقصه «${SCOPE_AR[needed] ?? "صلاحية القراءة"}» — ضيفها من ${TOKENS}`;
    }
    if (status === "404") return `باب ${door} مش موجود بهالعنوان — راجع «عنوان الـOMS» بـ ${ROW}`;
    if (status === "429") return "نظام الطلبات قال «طلبات كتير» — بنعيد المحاولة لحالنا بعد شوي";
    if (Number(status) >= 500) return `نظام الطلبات رد بخطأ من عنده بباب ${door} (${status}) — بنعيد المحاولة لحالنا`;
    return `نظام الطلبات رد بشي غير متوقع بباب ${door} (${status})`;
  }
  if (/more than \d+ pages/.test(t)) return "الطلبات أكتر من حد السحبة الوحدة — وقف السحب لحاله";
  if (/same cursor came back/.test(t)) return "نظام الطلبات رجّع نفس الصفحة مرتين — وقفنا السحب";
  if (/phone-like value/.test(t)) return "طلب فيه رقم شبه تلفون بحقل عام — انرفض السحب (راجع اسم الإعلان أو رابط صفحة الهبوط)";
  const field = schemaField(t);
  if (field) return `نظام الطلبات رد بشكل مش المتفق عليه: ${field}`;
  if (/^interrupted$/.test(t)) return "السحب انقطع بنص الطريق (إعادة تشغيل) — بينعاد لحاله";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed? ?out|aborted/i.test(t)) return `ما قدرنا نوصل لنظام الطلبات — اتأكد من العنوان بـ ${ROW} وإنه شغّال`;
  if (/prisma|Invalid `|Unique constraint|database/i.test(t)) return "الأرقام وصلت بس صار خطأ بحفظها بقاعدة الموقع";
  if (/[؀-ۿ]/.test(t)) return t.slice(0, 300);
  return "ما انعرف السبب";
}
