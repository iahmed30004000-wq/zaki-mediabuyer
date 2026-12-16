/** «ابعت السجل» of the Windows program (D336): a small, bounded, open door that leaves ONE alert for the owner. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ count: 0, alerts: [] as Record<string, unknown>[], deleted: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    alert: {
      count: async () => s.count,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        s.alerts.push(data);
        return { id: s.alerts.length };
      },
      delete: async ({ where }: { where: unknown }) => void s.deleted.push(where),
    },
  },
}));
import { POST } from "@/app/api/desktop/log/route";
import { readFileSync } from "node:fs";

const req = (body: unknown) => new Request("http://x.test/api/desktop/log", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const ok = { app: "Zaki Tasks", version: "1.0.5", os: "win32 10.0 x64", electron: "45.7.0", text: "2026-12-16 start\n2026-12-16 FATAL TypeError: x" };
beforeEach(() => Object.assign(s, { count: 0, alerts: [], deleted: [] }));

describe("POST /api/desktop/log", () => {
  it("takes a log and leaves one alert with the head and the last part of the text; answers only «ok»", async () => {
    const r = await POST(req(ok));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(s.alerts).toHaveLength(1);
    expect(s.alerts[0]).toMatchObject({ kind: "desktop.log", tone: "info" });
    expect(String(s.alerts[0]!.text)).toContain("Zaki Tasks 1.0.5");
    expect(String(s.alerts[0]!.text)).toContain("FATAL TypeError");
  });
  it("refuses an empty body, a big one, bad JSON and a shape it does not know; a flood is dropped", async () => {
    expect((await POST(req(""))).status).toBe(413);
    expect((await POST(req("x".repeat(40_001)))).status).toBe(413);
    expect((await POST(req("{nope"))).status).toBe(400);
    expect((await POST(req({ ...ok, extra: 1 }))).status).toBe(400);
    expect((await POST(req({ ...ok, text: "y".repeat(32_001) }))).status).toBe(400);
    expect((await POST(req({ ...ok, app: "Other" }))).status).toBe(400);
    expect((await POST(req({ ...ok, version: "1.0.0<script>" }))).status).toBe(400);
    expect((await POST(req({ ...ok, os: "x\ny" }))).status).toBe(400);
    expect(s.alerts).toHaveLength(0);
    s.count = 11;
    expect((await POST(req(ok))).status).toBe(429);
    // the row it made is removed again: a flood leaves nothing behind
    expect(s.deleted).toEqual([{ id: 1 }]);
  });
  it("a log that carries something private (a phone, an e-mail, a key) is stored with those parts masked", async () => {
    const r = await POST(req({ ...ok, text: "user ahmad@example.com called +962 79 123 4567" }));
    expect(r.status).toBe(200);
    expect(String(s.alerts[0]!.text)).not.toContain("ahmad@example.com");
    expect(String(s.alerts[0]!.text)).not.toContain("123 4567");
    expect(String(s.alerts[0]!.text)).toContain("user");
  });
  it("the door is open to the program (it may not be signed in) and only this path", () => {
    const mw = readFileSync("src/middleware.ts", "utf8");
    expect(mw).toContain("/^\\/api\\/desktop\\/log$/");
    expect(mw).not.toContain("/^\\/api\\/desktop\\//");
  });
});
