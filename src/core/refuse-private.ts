/** S4 — the privacy net for a short free text, apart from the push schemas (`zod`). `push-rows.ts` says it again. */
import { privacyHits } from "@/gateway/privacy";

/** The same privacy net for any short free text a tool takes. Returns an Arabic refusal, or null when it is clean. */
export function refuseIfPrivate(...texts: (string | undefined | null)[]): string | null {
  const hits = privacyHits(texts.filter(Boolean).join(" \n "));
  return hits.length ? `انرفض: النص فيه ${hits.map((h) => ({ phone: "رقم هاتف", email: "إيميل", token: "مفتاح" })[h]).join(" و")} — ما بيدخل بيانات زبون ولا مفاتيح` : null;
}
