/**
 * «مين بينفّذ» on the server (step 12): reads the owner's choice per kind of action, and writes one choice with its log.
 * The pure rules are in src/core/who-executes.ts; this file only holds the setting.
 */
import { audit } from "./audit";
import { mutateSetting, getSetting } from "./settings";
import { parseChoices, type Choice, type Choices } from "@/core/who-executes";
import type { ActionKind } from "@/core/autonomy";

/**
 * The saved choices. A setting that cannot be read is «no choice» = today's table: a failed read never widens anything
 * (it can only lose a «بيقترح», and the table's own guards, the level and the agent rule are still in force).
 */
export async function loadChoices(): Promise<Choices> {
  try {
    return parseChoices(await getSetting("autonomy.choices"));
  } catch {
    return {};
  }
}

/** One row's choice. «حسب مستوى الحساب» removes the row. The log carries before and after, and says when the choice makes more run by itself. */
export async function saveChoice(kind: ActionKind, choice: Choice, by: string): Promise<{ before: Choice | null; after: Choice | null; widens: boolean }> {
  const out = await mutateSetting(
    "autonomy.choices",
    async (current) => {
      const all = parseChoices(current);
      const before = all[kind] ?? null;
      const next = { ...all };
      if (choice.mode === "level") delete next[kind];
      else next[kind] = choice;
      return { value: next as Record<string, { mode: string; maxItems?: number }>, result: { before, after: next[kind] ?? null } };
    },
    by,
  );
  const { before, after } = out!.result;
  const widens = !!after && (after.mode === "own" || after.mode === "own_except") && !(before && (before.mode === "own" || before.mode === "own_except"));
  await audit({ type: "user", id: by }, "autonomy.choice", { type: "setting", id: `autonomy.choices:${kind}` }, { before, after: after ? { ...after, widened: widens } : null });
  return { before, after, widens };
}
