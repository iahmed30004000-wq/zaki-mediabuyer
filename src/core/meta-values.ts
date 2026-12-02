/**
 * THE META VALUES THE OWNER WRITES ON THE «الربط» SCREEN (T6 · D150), pure: the Graph API version, the conversions dataset id and the Test Events code.
 * Nothing here calls Meta. What is accepted is deliberately narrow, and each rule says where it comes from:
 *
 *   • VERSION — Meta names a Graph API version `v<major>.0` (the official SDK installed with the site, `facebook-nodejs-business-sdk`, targets `v24.0`, and every field the
 *     site sends was checked against it). So only that shape is accepted, and nothing older than the version the site was checked against. A newer one is accepted (the owner may
 *     move up when Meta retires `v24.0`); the «اختبر الربط» button then asks Meta for his own account's name with it, which is the real proof. The Meta developer pages were not
 *     reachable from the build session, so the list of live versions is NOT hard-coded here: the shape and the floor are all this file claims.
 *   • DATASET — a number (Meta's ids are digit strings).
 *   • TEST CODE — letters and digits only (Test Events codes look like `TEST12345`); non-secret, and it only ever tags events as «test» on Meta's side.
 */
export const CHECKED_API_VERSION = "v24.0";
const FLOOR = 24;

export type ValueChecked = { ok: true; value: string } | { ok: false; error: string };

export function checkApiVersion(raw: string): ValueChecked {
  const v = raw.trim().toLowerCase();
  const m = /^v(\d{2})\.0$/.exec(v);
  if (!m) return { ok: false, error: "اكتب الإصدار هيك: v24.0 (حرف v، رقمين، نقطة، صفر)" };
  if (Number(m[1]) < FLOOR) return { ok: false, error: `الموقع مجرَّب على ${CHECKED_API_VERSION} وما فوق — الأقدم ما بينقبل` };
  return { ok: true, value: v };
}

export function checkDatasetId(raw: string): ValueChecked {
  const v = raw.trim();
  if (!/^\d{8,20}$/.test(v)) return { ok: false, error: "معرّف مجموعة البيانات أرقام بس (من مدير الأحداث عند ميتا)" };
  return { ok: true, value: v };
}

export function checkTestCode(raw: string): ValueChecked {
  const v = raw.trim();
  if (!/^[A-Za-z0-9]{4,40}$/.test(v)) return { ok: false, error: "كود التجربة حروف وأرقام بس، من تبويب «Test Events» عند ميتا" };
  return { ok: true, value: v };
}
