/** D347 · «تفاصيل الأرقام»'s door: a bad id is 400, an unknown video is 404, a good one answers the numbers; the ads' view is the key. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ ok: true, found: true }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.ok) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "u" };
  },
}));
vi.mock("@/server/bank-details", () => ({ loadVideoDetails: async () => (s.found ? { spendUsd: 5, ads: 1 } : null) }));

import { GET } from "@/app/api/bank/video/route";
const get = (id: string) => GET(new Request(`http://x/api/bank/video?id=${encodeURIComponent(id)}`));

describe("GET /api/bank/video", () => {
  beforeEach(() => Object.assign(s, { ok: true, found: true }));
  it("answers the numbers for a real id", async () => {
    const r = await get("clx0123456789abcdef");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, details: { spendUsd: 5 } });
  });
  it("400 for an id that is not one, 404 for a video that is not in the bank, nothing for a stranger", async () => {
    expect((await get("short")).status).toBe(400);
    expect((await get("a b; drop table")).status).toBe(400);
    s.found = false;
    expect((await get("clx0123456789abcdef")).status).toBe(404);
    s.ok = false;
    expect((await get("clx0123456789abcdef")).status).toBeGreaterThanOrEqual(400);
  });
});
