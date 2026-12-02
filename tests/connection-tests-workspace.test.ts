import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ pushed: 0, last: null as Date | null, refused: 0, why: null as string | null, down: false, writes: 0 }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
// the test reads the cards the site really sent (read-only): a stand-in for the task table
vi.mock("@/server/db", () => ({
  db: {
    task: {
      count: async (a: { where: { wsId: unknown } }) => (h.down ? Promise.reject(new Error("db down")) : a.where.wsId === null ? h.refused : h.pushed),
      findFirst: async (a: { where: { wsId: unknown } }) => (a.where.wsId === null ? (h.why ? { wsError: h.why } : null) : h.last ? { wsSyncedAt: h.last } : null),
      create: async () => (h.writes++, {}),
      update: async () => (h.writes++, {}),
    },
  },
}));

import { testRow } from "@/server/connection-tests";

const answer = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;

describe("«اختبر الربط» — Workspace counts the door's boards", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.WORKSPACE_BASE_URL = "https://workspace.example";
    process.env.WORKSPACE_API_TOKEN = "wsk_test_only";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("reads the door's `{ data: [...] }` envelope (the one the sync reads)", async () => {
    const r = await testRow("workspace", "u1", answer({ data: [{ id: "b1" }, { id: "b2" }, { id: "b3" }] }));
    expect(r.ok).toBe(true);
    expect(r.message).toContain("تمام — Workspace ردّ: 3 لوح. الباب الجديد (النقل والسجل وأرقام الناس) شغّال");
  });

  it("T4: it also says how publishing stands — from the cards the site really sent — and makes none", async () => {
    h.pushed = 0; h.refused = 0; h.last = null; h.why = null; h.down = false; h.writes = 0;
    const none = await testRow("workspace", "u1", answer({ data: [{ id: "b1" }] }));
    expect(none.message).toContain("ما انبعت ولا كرت لسا");
    expect(none.message).toContain("قراءة بس: ما بيعمل كرت");
    h.pushed = 12; h.last = new Date(Date.now() - 3 * 3_600_000); h.refused = 1; h.why = "الورك سبيس رفض العنوان — عدّل المهمة";
    const some = await testRow("workspace", "u1", answer({ data: [{ id: "b1" }] }));
    expect(some.message).toContain("12 كرت انبعتوا، آخر واحد من 3 ساعة");
    expect(some.message).toContain("1 انرفضوا (الورك سبيس رفض العنوان — عدّل المهمة)");
    h.down = true;
    const down = await testRow("workspace", "u1", answer({ data: [{ id: "b1" }] }));
    expect(down.ok).toBe(true);
    expect(down.message).toContain("ما قدرنا نقرا سجل الكروت");
    expect(h.writes).toBe(0);
  });

  it("W2: the old key still passes, and is told what to do", async () => {
    const old = (async (url: string) => (String(url).includes("/people/stats") ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ data: [{ id: "b1" }] })))) as unknown as typeof fetch;
    const r = await testRow("workspace", "u1", old);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("اعمل مفتاح جديد");
  });

  it("still counts a bare array or `{ boards }`", async () => {
    expect((await testRow("workspace", "u1", answer([{ id: "b1" }]))).message).toContain("1 لوح");
    expect((await testRow("workspace", "u1", answer({ boards: [{ id: "b1" }, { id: "b2" }] }))).message).toContain("2 لوح");
  });
});
