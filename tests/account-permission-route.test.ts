/** Step 11 — the owner-only door that sets an ad account's permission: confirmation, audit, the first-change mark cleared, real writing opened with the same confirmation. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  acct: { metaId: "act_1", name: "حساب تجريبي", writePermission: "read", realWriteCleanAt: new Date() as Date | null, permissionChangedAt: null as Date | null, permissionChangedBy: null as string | null },
  audits: [] as Record<string, unknown>[],
  switches: [] as unknown[],
  mode: "dry_run" as "dry_run" | "live",
  role: "OWNER",
}));

vi.mock("@/server/db", () => ({
  db: {
    adAccount: {
      findUnique: async ({ where }: { where: { metaId: string } }) => (where.metaId === h.acct.metaId ? h.acct : null),
      findMany: async () => [h.acct],
      update: async ({ data }: { data: Record<string, unknown> }) => void Object.assign(h.acct, data),
    },
    ad: { count: async () => 0 },
    user: { findMany: async () => [{ id: "u-owner", name: "أحمد" }] },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (actor: unknown, action: string, target: unknown, change: unknown) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/write-mode", () => ({
  refreshWriteMode: async () => ({ mode: h.mode }),
  saveWriteMode: async (req: unknown) => {
    h.switches.push(req);
    h.mode = "live";
  },
}));
vi.mock("@/server/auth", async (orig) => {
  const real = await orig<typeof import("@/server/auth")>();
  return { ...real, requireCapability: async () => { if (h.role !== "OWNER") throw new real.HttpError(403, "للمالك بس"); return { id: "u-owner", role: "OWNER", demo: false }; } };
});

import { POST } from "@/app/api/ad-accounts/[id]/permission/route";

const post = (body: unknown, id = "act_1") => POST(new Request("http://x.test/p", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  Object.assign(h.acct, { writePermission: "read", realWriteCleanAt: new Date(), permissionChangedAt: null, permissionChangedBy: null });
  h.audits.length = 0;
  h.switches.length = 0;
  h.mode = "dry_run";
  h.role = "OWNER";
});

describe("setting an account's permission", () => {
  it("is for the owner only", async () => {
    h.role = "MEDIA_BUYER";
    expect((await post({ permission: "write", confirmed: true, openRealWriting: true })).status).toBe(403);
    expect(h.acct.writePermission).toBe("read");
  });

  it("needs the confirmation and a known account", async () => {
    expect((await post({ permission: "write", confirmed: false })).status).toBe(400);
    expect((await post({ permission: "owner", confirmed: true })).status).toBe(400);
    expect((await post({ permission: "write", confirmed: true, openRealWriting: true }, "act_x")).status).toBe(404);
    expect(h.acct.writePermission).toBe("read");
  });

  it("while real writing is on trial, making an account writable needs the same confirmation to open it — and then opens it for the site (own owner-only save)", async () => {
    const refused = await post({ permission: "write", confirmed: true });
    expect(refused.status).toBe(409);
    expect(h.acct.writePermission).toBe("read");
    expect(h.switches).toEqual([]);
    const ok = await post({ permission: "write", confirmed: true, openRealWriting: true });
    expect(ok.status).toBe(200);
    expect(h.switches).toEqual([{ mode: "live", confirmed: true }]);
    expect(h.acct).toMatchObject({ writePermission: "write", realWriteCleanAt: null, permissionChangedBy: "u-owner" });
  });

  it("is logged with before → after, clears the first-change mark, and is undone by setting it back (going to «قراءة» never needs the switch)", async () => {
    h.mode = "live";
    await post({ permission: "write", confirmed: true });
    expect(h.audits[0]).toMatchObject({ action: "account.permission", target: { type: "ad_account", id: "act_1" }, change: { before: { permission: "read" }, after: { permission: "write" } } });
    h.acct.realWriteCleanAt = new Date();
    const back = await post({ permission: "read", confirmed: true });
    expect(back.status).toBe(200);
    expect(await back.json()).toMatchObject({ permission: "read", firstDone: false });
    expect(h.acct.realWriteCleanAt).toBeNull();
    expect(h.audits).toHaveLength(2);
    expect(h.switches).toEqual([]);
  });

  it("setting what it already is changes and logs nothing", async () => {
    await post({ permission: "read", confirmed: true });
    expect(h.audits).toEqual([]);
  });
});
