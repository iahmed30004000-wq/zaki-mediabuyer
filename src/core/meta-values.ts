/**
 * THE META VALUES THE OWNER WRITES ON THE «الربط» SCREEN (T6 · D150), pure: the Graph API version, the conversions dataset id and the Test Events code.
 * Nothing here calls Meta. What is accepted is deliberately narrow, and each rule says where it comes from:
 *
 *   • VERSION — only the versions in `src/core/meta-versions.ts` (the ONE list, D159: v25.0 · v26.0 · v27.0, default v27.0), each refusal a sentence in Arabic (expired · not in the list · wrong shape).
 *   • DATASET — a number (Meta's ids are digit strings).
 *   • TEST CODE — letters and digits only (Test Events codes look like `TEST12345`); non-secret, and it only ever tags events as «test» on Meta's side.
 */
import { checkVersionIn } from "./meta-versions";

export type ValueChecked = { ok: true; value: string } | { ok: false; error: string };

export function checkApiVersion(raw: string): ValueChecked {
  return checkVersionIn(raw);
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
