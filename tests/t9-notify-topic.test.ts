/**
 * T9 · D168 (the rest): the agent's `notify` can name the Telegram topic its notice goes to — by the name the owner wrote in the register («ملخصات ميوز», «تقارير وأداء»…), any urgency. The notice keeps the topic's KEY;
 * a name the register does not know is refused with the «ناقص» sentence and nothing is saved; no topic = told from its kind as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, created: [] as Record<string, unknown>[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({
  URGENCY_ICON: { red: "r", orange: "o", yellow: "y" },
  createNotification: async (i: Record<string, unknown>) => (h.created.push(i), { id: "n1", created: true }),
  dispatchNotification: async () => ({ delivered: false, delivery: "queued" }),
}));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { TOOLS } from "@/server/mcp/tools";

const notify = TOOLS.find((t) => t.name === "notify")!;
const book = { since: "2026-11-01T00:00:00.000Z", chats: { management: "-900001" }, threads: { muse_summaries: 7 }, groups: [], topics: [] };
const run = (a: object) => notify.run(notify.input.parse(a), { actor: { type: "agent", id: "mcp:Claude" }, actorKey: "claude" } as never);

beforeEach(async () => {
  h.created.length = 0;
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.setting.create({ data: { key: "telegram.topics", value: book, version: 1 } });
});

describe("notify with a topic", () => {
  it("a topic by its name is kept by its key, even for a yellow notice", async () => {
    const r = await run({ title: "ملخص اليوم", urgency: "yellow", topic: "ملخصات ميوز" });
    expect(r.isError).toBeFalsy();
    expect(h.created[0]).toMatchObject({ topic: "muse_summaries", urgency: "yellow", source: "mcp" });
  });
  it("a topic by its key is accepted too; a topic whose numbers are not written yet is still kept (the feed says «ناقص» once)", async () => {
    await run({ title: "ت", urgency: "orange", topic: "muse_summaries" });
    await run({ title: "ت2", urgency: "orange", topic: "تقارير وأداء" });
    expect(h.created.map((c) => c.topic)).toEqual(["muse_summaries", "reports"]);
  });
  it("a name the register does not know is refused with the «ناقص» sentence and nothing is saved", async () => {
    const r = await run({ title: "ت", urgency: "yellow", topic: "توبيك غايب" });
    expect(r.isError).toBe(true);
    expect(r.text).toBe("ناقص: توبيك «توبيك غايب» — ضيفه من الإعدادات ← تيليجرام");
    expect(h.created).toHaveLength(0);
  });
  it("no topic: as before", async () => {
    await run({ title: "ت", urgency: "red" });
    expect(h.created[0]!.topic).toBeUndefined();
  });
});
