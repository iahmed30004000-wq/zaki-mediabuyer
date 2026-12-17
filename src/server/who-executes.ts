/**
 * «مين بينفّذ» on the server (step 12): reads the owner's choice per kind of action, and writes one choice with its log.
 * The pure rules are in src/core/who-executes.ts; this file only holds the setting.
 */
import { mutateSetting, getSetting } from "./settings";
import { parseChoices, widensChoice, type Choice, type Choices } from "@/core/who-executes";
import type { Prisma } from "@prisma/client";
import type { ActionKind } from "@/core/autonomy";

/** On a failed read the kinds that raise spend or create something propose instead of running: the failure can only make the site ask more, never do more. */
const FAIL_CLOSED: Choices = { resume: { mode: "suggest" }, raise_step: { mode: "suggest" }, new_ad: { mode: "suggest" }, rename: { mode: "suggest" }, test_campaign: { mode: "suggest" } };

/**
 * The saved choices. An unreadable setting never widens anything: spending and creating kinds fall back to «بيقترح» for that moment; the cuts keep today's table.
 */
export async function loadChoices(): Promise<Choices> {
  try {
    return parseChoices(await getSetting("autonomy.choices"));
  } catch {
    return FAIL_CLOSED;
  }
}

/** One row's choice. «حسب مستوى الحساب» removes the row. The log row is written in the SAME transaction as the setting (a saved choice always has its log), with before and after, and says «widened» when more can run by itself. */
export async function saveChoice(kind: ActionKind, choice: Choice, by: string): Promise<{ before: Choice | null; after: Choice | null; widens: boolean }> {
  const out = await mutateSetting(
    "autonomy.choices",
    async (current, tx) => {
      const all = parseChoices(current);
      const before = all[kind] ?? null;
      const next = { ...all };
      if (choice.mode === "level") delete next[kind];
      else next[kind] = choice;
      const after = next[kind] ?? null;
      const widens = widensChoice(before, after);
      await tx.auditLog.create({
        data: { actorType: "user", actorId: by, action: "autonomy.choice", targetType: "setting", targetId: `autonomy.choices:${kind}`, before: (before ?? { mode: "level" }) as Prisma.InputJsonValue, after: { ...(after ?? { mode: "level" }), widened: widens } as Prisma.InputJsonValue },
      });
      return { value: next as Record<string, { mode: string; maxItems?: number }>, result: { before, after, widens } };
    },
    by,
  );
  return out!.result;
}
