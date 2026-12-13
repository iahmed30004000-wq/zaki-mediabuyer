/** v7 · step 4-B (D248) — the door: PATCH /api/workflow/<key> tells the owner BEFORE a time lands on another task of the same doer (409 + names, nothing saved), and saves with `overlapOk`; and the task page's save sees it as a warning, not a clash. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true, demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { PATCH } from "@/app/api/workflow/[key]/route";
import { patchJob } from "@/lego/tasks/actions";

const OLD = new Date(Date.UTC(2026, 10, 1));
const patch = (key: string, body: unknown) => PATCH(new Request("http://x.test", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ key }) });
const json = async (r: Response) => (await r.json()) as Record<string, any>;
const sched = (k: string) => (h.db.workflow as unknown as { rows: Record<string, any>[] }).rows.find((w) => w.key === k)!.schedule;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.allowed = true;
  h.demo = false;
  await h.db.workflow.create({ data: { ...jobRow("a", ["x"], { name: "المهمة أ" }), assigneeKey: "claude", schedule: "0 8 * * *", createdAt: OLD } });
  await h.db.workflow.create({ data: { ...jobRow("b", ["x"], { name: "المهمة ب" }), assigneeKey: "claude", schedule: "0 9 * * *", createdAt: OLD } });
});

describe("PATCH /api/workflow/<key> and the overlap warning", () => {
  it("for the owner only", async () => {
    h.allowed = false;
    expect((await patch("a", { schedule: "0 9 * * *" })).status).toBe(403);
    expect(sched("a")).toBe("0 8 * * *");
  });
  it("in demo it answers demo and never reaches the check", async () => {
    h.demo = true;
    const r = await patch("a", { schedule: "0 9 * * *" });
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ demo: true });
    expect(sched("a")).toBe("0 8 * * *");
  });
  it("a time on top of another task of the same doer: 409 with the sentence and the names, nothing saved; again with overlapOk it is saved", async () => {
    const r = await patch("a", { schedule: "0 9 * * *" });
    expect(r.status).toBe(409);
    const b = await json(r);
    expect(b.overlap).toEqual(["المهمة ب"]);
    expect(String(b.error)).toContain("«المهمة ب»");
    expect(sched("a")).toBe("0 8 * * *");
    expect((await patch("a", { schedule: "0 9 * * *", overlapOk: true })).status).toBe(200);
    expect(sched("a")).toBe("0 9 * * *");
  });
  it("a time of its own, or a change that is not about the time, is saved with no word", async () => {
    expect((await patch("a", { schedule: "30 10 * * *" })).status).toBe(200);
    expect((await patch("a", { name: "اسم" })).status).toBe(200);
  });
});

describe("the task page's save", () => {
  it("reads this 409 as «فوق موعد تاني» (a warning to press again), not «حدا عدّلها قبلك»", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "هالموعد بيوقع فوق موعد «المهمة ب»", overlap: ["المهمة ب"] }), { status: 409, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const o = await patchJob("a", { schedule: "0 9 * * *" }, "ok");
    expect(o).toMatchObject({ ok: false, overlap: true, status: 409 });
    expect(o.message).toContain("«المهمة ب»");
    const other = vi.fn(async () => new Response(JSON.stringify({ error: "x" }), { status: 409, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", other);
    expect((await patchJob("a", { schedule: "0 9 * * *" }, "ok")).message).toContain("حدّث الصفحة");
    vi.unstubAllGlobals();
  });
});
