/**
 * «غيّر الاسم» (D365) — pure. A group's name is not only a label: the site READS the page, the concept and the audience out of it (`AUDIENCE_PLACEMENT_PAGE_CPTnnnn_vN`, src/core/naming.ts), so a name that does not read leaves the group without them after the next sync.
 * This says whether a new name may be written, in words; it writes nothing.
 */
import { parseAdSetName } from "./naming";

export const MAX_NAME = 200;
/** what a name looks like, for the sentence that refuses one */
export const NAME_SHAPE = "جمهور_ADV_رمز الصفحة_CPT0000_v1 (مثل BROAD_ADV_SP_CPT0011_v2)";

export function renameProblem(o: { current: string; next: string; siblings: readonly string[] }): string | null {
  const name = o.next.trim();
  if (!name) return "اكتب الاسم الجديد";
  if (name.length > MAX_NAME) return `الاسم طويل (أكتر من ${MAX_NAME} حرف)`;
  // a name with a line break or a control character is no name
  if (/[\u0000-\u001f\u007f]/.test(name)) return "الاسم فيه رموز مش مسموحة";
  if (name === o.current.trim()) return "هاد هو الاسم الحالي";
  if (!parseAdSetName(name)) return `الاسم لازم يكون بصيغة الموقع: ${NAME_SHAPE} — لأنو الموقع بيقرا الصفحة والمفهوم منو`;
  if (o.siblings.some((s) => s.trim() === name)) return "في مجموعة بنفس الاسم بالحملة";
  return null;
}
