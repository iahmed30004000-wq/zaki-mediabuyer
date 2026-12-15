/**
 * Step 14 · the server half of «rules per country» (the pure part is src/core/country-rules.ts).
 * Only the owner's door writes `rules.countries`; every save writes its audit row in the same transaction, with before and after.
 */
import { parseCountryOverrides } from "@/core/country-rules";
import { cleanOverride } from "@/core/rules-v2";
import { getRules } from "./rules";
import { getSetting, mutateSetting } from "./settings";

/** A save the owner can fix (a bad country code or rules): the only error the door shows him as it is. */
export class CountryRuleError extends Error {}

export async function loadCountryOverrides(): Promise<Record<string, Record<string, unknown>>> {
  try {
    return parseCountryOverrides(await getSetting("rules.countries"));
  } catch {
    // unreadable = no override: every country keeps the base rules (today's)
    return {};
  }
}

/** Saves (or, with `null`, clears) one country's overrides. Throws a plain Error when the result would not be a valid rule set. */
export async function saveCountryOverride(country: string, override: Record<string, unknown> | null, by: string): Promise<Record<string, Record<string, unknown>>> {
  if (!/^[A-Z]{2}$/.test(country)) throw new CountryRuleError("رمز البلد مش صحيح");
  let clean: Record<string, unknown> | null = null;
  if (override !== null) {
    const { rules } = await getRules();
    clean = cleanOverride(rules, override);
    if (!clean) throw new CountryRuleError("القواعد المكتوبة لهالبلد مش مقبولة (البلد بيغيّر الرقم والنسبة وأيام الحكم وحدود الإعلان والترجيع بس)");
  }
  const out = await mutateSetting(
    "rules.countries",
    async (current, tx) => {
      const all = parseCountryOverrides(current);
      const next = { ...all };
      if (!clean || Object.keys(clean).length === 0) delete next[country];
      else next[country] = clean;
      await tx.auditLog.create({ data: { actorType: "user", actorId: by, action: "rules.country", targetType: "country", targetId: country, before: all[country] ? (all[country] as never) : undefined, after: next[country] ? (next[country] as never) : undefined } });
      return { value: next as Record<string, Record<string, unknown>>, result: next };
    },
    by,
  );
  return out!.result;
}
