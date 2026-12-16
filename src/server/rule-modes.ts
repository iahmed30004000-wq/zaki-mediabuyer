/** The owner's choice of mode for each built-in rule (`rules.modes`, src/core/rule-mode.ts): read here, written by the settings door (owner only, audited there). Nothing stored = every rule keeps doing what it does today. */
import { getSetting } from "./settings";
import { parseRuleModes, type RuleModes } from "@/core/rule-mode";
import { db } from "./db";
import { ammanKey } from "@/core/dates";

export async function loadRuleModes(): Promise<RuleModes> {
  try {
    return parseRuleModes(await getSetting("rules.modes"));
  } catch {
    return {}; // an unreadable setting is «as today», never a widened rule
  }
}

/**
 * «عارض»: the rule tells the owner what it saw and did nothing else. One notice per rule per Amman day (never one per case), with the count of the day's cases so far.
 * Written as a plain alert (no change set, no request): the rule's run log keeps each case.
 */
export async function tellShown(rule: string, title: string, count: number, now: Date): Promise<void> {
  if (!count) return;
  const kind = `rule.shown.${rule}`;
  const day = ammanKey(now);
  const since = new Date(`${day}T00:00:00Z`);
  const told = await db.alert.findFirst({ where: { kind, createdAt: { gte: new Date(since.getTime() - 3 * 3_600_000) } }, select: { id: true } });
  if (told) return;
  await db.alert.create({ data: { kind, tone: "info", text: `«${title}» (عارض) شافت ${count} حالة وما نفّذت شي. شوفها من «الحكم بالألوان» أو «جرّب على بياناتي».`, href: "/rules" } });
}
