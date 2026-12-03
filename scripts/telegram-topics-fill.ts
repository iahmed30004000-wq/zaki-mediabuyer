/**
 * Fills the Telegram topics register from a FILE that lives outside the repository (T9 · D168) — the same lines the screen «الإعدادات ← الإشعارات ← تيليجرام» takes in its paste box:
 *
 *   الادارة (chat -100…): ملخصات ميوز 12 · الموافقات 34
 *   أبحاث (chat -100…): ترندات انستا 2 · بحث المنتجات 4
 *
 * Without `--apply` it only reads the file and says what it understood (counts and what each topic still lacks — never a number back). With `--apply` it writes the register through the same
 * checked path as the screen (`telegram.topics`, a new version). No number is in the repository, the tests or the seed: they live in the file he keeps, and in the database.
 *
 *   npx tsx scripts/telegram-topics-fill.ts /path/to/file.txt            (read only)
 *   npx tsx --env-file=.env scripts/telegram-topics-fill.ts /path/to/file.txt --apply
 */
import { readFileSync } from "node:fs";
import { checkBook, emptyBook, mergeBook, normalizeBook, parseTopicsText, topicRows } from "../src/core/telegram-topics";

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file || file.startsWith("--")) {
    console.error("usage: telegram-topics-fill.ts <file> [--apply]");
    process.exit(2);
  }
  const text = readFileSync(file, "utf8");

  let saved = emptyBook();
  let db: typeof import("../src/server/db").db | null = null;
  if (apply) {
    ({ db } = await import("../src/server/db"));
    saved = normalizeBook((await db.setting.findUnique({ where: { key: "telegram.topics" } }))?.value);
  }
  const patch = parseTopicsText(text, saved);
  const merged = mergeBook(saved, patch);
  const checked = checkBook({ chats: merged.chats, threads: merged.threads, groups: merged.groups, topics: merged.topics }, saved, new Date());
  console.log(`groups added: ${patch.groups.length} · topics added: ${patch.topics.length} · numbers read: ${Object.keys(patch.threads).length} topic · ${Object.keys(patch.chats).length} group`);
  for (const n of patch.notes) console.log(`note: ${n}`);
  if (!checked.ok) {
    console.error(`refused: ${checked.error}`);
    process.exit(1);
  }
  const rows = topicRows(checked.book);
  for (const r of rows) console.log(`${r.gap === null ? "ready  " : "missing"}  ${r.groupName} / ${r.name}${r.gap ? `  (${r.gap})` : ""}`);
  if (!apply) {
    console.log("read only — nothing was saved (add --apply to save)");
    return;
  }
  const { setSetting } = await import("../src/server/settings");
  const version = await setSetting("telegram.topics", checked.book, null);
  console.log(`saved — version ${version}`);
  await db?.$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
