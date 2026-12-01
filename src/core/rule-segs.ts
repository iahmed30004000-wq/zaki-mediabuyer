/** S4 — the check of a rule's words for its shape, apart from the push schemas (`zod`): the sentence reader and the rules screen take this file. `lego-push.ts` says it again. */
import { RULE_SHAPES } from "./pieces";

/** The first thing wrong with a rule's words for its shape (an unknown slot, an empty value), in words; null when it is sound. */
export function ruleSegsRefusal(kind: string, segs: readonly { slot: string; value: string }[]): string | null {
  const shape = RULE_SHAPES.find((r) => r.key === kind);
  if (!shape) return "شكل القاعدة مش معروف";
  // A7: a refusal names a box by what it asks («تكون كيف؟»), never by its key
  const name = (key: string) => `«${shape.slots.find((x) => x.key === key)?.label ?? "خانة"}»`;
  const known = new Set(shape.slots.map((s) => s.key));
  const seen = new Set<string>();
  for (const s of segs) {
    if (!known.has(s.slot)) return `في خانة مش من هالقاعدة (خاناتها: ${shape.slots.map((x) => name(x.key)).join("، ")})`;
    if (seen.has(s.slot)) return `الخانة ${name(s.slot)} مكررة`;
    seen.add(s.slot);
    if (!s.value.trim()) return `الخانة ${name(s.slot)} فاضية`;
    const spec = shape.slots.find((x) => x.key === s.slot)!;
    if (spec.closed && spec.options && !spec.options.includes(s.value)) return `الخانة ${name(s.slot)}: اختار من الخيارات`;
  }
  const missing = shape.slots.filter((s) => !s.optional && s.default === undefined && !seen.has(s.key)).map((s) => name(s.key));
  if (missing.length) return `ناقص: ${missing.join("، ")}`;
  return null;
}
