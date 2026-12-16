/** The owner's choice of mode for each built-in rule (`rules.modes`, src/core/rule-mode.ts): read here, written by the settings door (owner only, audited there). Nothing stored = every rule keeps doing what it does today. */
import { getSetting } from "./settings";
import { parseRuleModes, type RuleModes } from "@/core/rule-mode";
import { db } from "./db";
import { ammanKey, keyMs } from "@/core/dates";

export async function loadRuleModes(): Promise<RuleModes> {
  try {
    return parseRuleModes(await getSetting("rules.modes"));
  } catch {
    return {}; // an unreadable setting is «as today», never a widened rule
  }
}

/** A case a rule in «عارض» saw: one row per rule and target per 24 hours (the rule runs every night: the log must not pile up). */
export async function logShown(x: { rule: string; level: string; targetId: string; sentence: string }, now: Date): Promise<void> {
  const seen = await db.ruleRun.findFirst({ where: { rule: x.rule, targetId: x.targetId, action: "shown", createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } }, select: { id: true } });
  if (seen) return;
  await db.ruleRun.create({ data: { rule: x.rule, level: x.level, targetId: x.targetId, action: "shown", alertOnly: true, sentence: x.sentence } });
}

/**
 * «عارض»: the rule tells the owner what it saw and did nothing else. One notice per rule per Amman day (never one per case), with the count of the day's cases so far.
 * Written as a plain alert (no change set, no request): the rule's run log keeps each case.
 */
export async function tellShown(rule: string, title: string, count: number, now: Date): Promise<void> {
  if (!count) return;
  const kind = `rule.shown.${rule}`;
  const day = ammanKey(now);
  const told = await db.alert.findFirst({ where: { kind, createdAt: { gte: new Date(keyMs(day)) } }, select: { id: true } });
  if (told) return;
  await db.alert.create({ data: { kind, tone: "info", text: `«${rule === "video_verdict" ? "قواعد الفيديو" : title}» (عارض) شافت ${count} حالة وما نفّذت شي. شوفها من «الحكم بالألوان» أو «جرّب على بياناتي».`, href: "/rules" } });
}
