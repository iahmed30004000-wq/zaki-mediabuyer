/**
 * WHAT TO TELL THE PERSON WHEN A TEST PUSH IS REFUSED (D203) — pure. FCM answers with one word (`reason`: unregistered · sender_mismatch · bad_token …); the page says what it means for a phone
 * and the one thing to do about it, in plain words — never FCM's English alone. `unregistered` means Firebase no longer knows this phone's registration (a new SDK skips re-registering while its own
 * saved note says «registered», so the phone keeps handing out an Installation ID the server has dropped): the page re-registers it by itself once, and only if that fails does it say what is left to try.
 */

/** FCM said this phone's registration is gone or is not from this Firebase project: re-registering it from the phone may fix it. */
export const isDeadDevice = (reason: string | undefined | null): boolean => reason === "unregistered" || reason === "bad_token" || reason === "sender_mismatch";

const ADVICE: Record<string, string> = {
  unregistered: "Firebase ما عاد بيعرف تسجيل هالجهاز. الحل: «شيل» الجهاز من «أجهزتك»، وامسح بيانات الموقع من إعدادات كروم (الأيقونة جنب العنوان ← الإعدادات ← مسح البيانات)، وفعّل الإشعارات من جديد.",
  bad_token: "رمز الجهاز مش مقبول عند Firebase. الحل: «شيل» الجهاز وفعّل الإشعارات من جديد.",
  sender_mismatch: "الجهاز مسجّل على مشروع Firebase غير اللي بالربط. الحل: تأكد إنو قيم Firebase الأربعة بـ«الربط» وملف حساب الخدمة من نفس المشروع، وبعدها «شيل» الجهاز وفعّله من جديد.",
  auth_unavailable: "الموقع ما قدر ياخد إذن من Google بملف حساب الخدمة. الحل: الصق الملف من جديد بـ«الإعدادات ← الربط».",
  bad_key: "ملف حساب الخدمة مرفوض عند Google. الحل: الصقه من جديد بـ«الإعدادات ← الربط».",
  auth_expired: "إذن الموقع عند Google انتهى — جرّب كمان مرة بعد شوي.",
  quota: "Firebase طلب نخفّف — جرّب بعد دقيقة.",
  unavailable: "Firebase مش متاح هلق — جرّب بعد شوي.",
  unreachable: "الموقع ما قدر يوصل Firebase — جرّب بعد شوي.",
  bad_request: "Firebase رفض شكل الإشعار نفسه (مش الجهاز). بلّغ الدعم مع الجملة اللي تحت.",
};

/** The sentence for a refused test: the meaning and what to do. Unknown words get the general line. */
export function pushAdvice(reason: string | undefined | null): string {
  return (reason && ADVICE[reason]) || "Firebase ما قبل الإشعار. جرّب «شيل» الجهاز وفعّله من جديد.";
}

/** The Firebase project the phone registers with (the four web values) against the one the server sends through (the service account's, or the same variable). A difference is the owner's to fix and sends every push to «not found». */
export function projectProblem(env: Record<string, string | undefined>, accountProject: string | undefined): string | null {
  const web = env.FIREBASE_PROJECT_ID?.trim();
  if (!web || !accountProject) return null;
  return web === accountProject ? null : `مشروع Firebase بالقيم (${web}) غير مشروع ملف حساب الخدمة (${accountProject}) — لازم يكونوا نفس المشروع وإلا ما بيوصل أي إشعار.`;
}
