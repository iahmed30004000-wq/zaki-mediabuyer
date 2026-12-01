/** S4 — who carries a job out, apart from the workflow schemas: a screen that only needs the word does not carry `zod`. `workflow.ts` says it again. */

/**
 * Who carries a job out, from its executor (docs/rebuild-v6/01-model.md §3 — the migration fills the same way): the Claude executors are «claude», Hermes and
 * Muse keep their keys, what the site itself carries out (n8n, an HTTP address, Telegram, the system) is «site». A person's job has no key to guess: null.
 */
export function assigneeOfExecutor(executor: string): string | null {
  if (executor.startsWith("claude")) return "claude";
  if (executor === "hermes" || executor === "muse") return executor;
  if (executor === "n8n" || executor === "http" || executor === "telegram" || executor === "system") return "site";
  return null;
}
