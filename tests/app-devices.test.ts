/** «الأجهزة» (D337, C-2): the list of a person's own programs and «سحب». */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const h = vi.hoisted(() => ({ devices: [] as Record<string, any>[], caller: null as Record<string, any> | null, audits: [] as string[] }));
vi.mock("@/server/db", () => ({
  db: {
    appDevice: {
      findMany: async ({ where }: { where: Record<string, any> }) => h.devices.filter((d) => d.userId === where.userId && d.revokedAt === null),
      updateMany: async ({ where, data }: { where: Record<string, any>; data: Record<string, any> }) => {
        const hit = h.devices.filter((d) => d.id === where.id && d.userId === where.userId && d.revokedAt === null);
        hit.forEach((d) => Object.assign(d, data));
        return { count: hit.length };
      },
    },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void h.audits.push(action) }));
vi.mock("@/server/auth", () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    errorResponse: (e: unknown) => (e instanceof HttpError ? Response.json({ error: e.message }, { status: e.status }) : Response.json({ error: "x" }, { status: 500 })),
    requireSignedIn: async () => {
      if (!h.caller) throw new HttpError(401, "لازم تسجّل دخول");
      return h.caller;
    },
  };
});
import { DELETE } from "@/app/api/app-devices/[id]/route";
import { listAppDevices } from "@/server/app-sign-in";

const call = (id: string) => DELETE(new Request("http://x.test"), { params: Promise.resolve({ id }) });
const row = (id: string, userId: string) => ({ id, userId, label: "برنامج Zaki Tasks على ويندوز", createdAt: new Date(), lastSeenAt: new Date(), revokedAt: null as Date | null });
beforeEach(() => {
  h.devices = [row("device-mine-1", "u1"), row("device-other-1", "u2")];
  h.caller = { id: "u1", demo: false };
  h.audits = [];
});

describe("«سحب»", () => {
  it("ends the person's own device, once, and audits it", async () => {
    expect((await call("device-mine-1")).status).toBe(200);
    expect(h.devices[0]!.revokedAt).toBeInstanceOf(Date);
    expect(h.audits).toEqual(["auth.app_device_revoked"]);
    expect((await call("device-mine-1")).status).toBe(404);
  });
  it("never another person's device; nobody signed in gets 401; a made-up id 404", async () => {
    expect((await call("device-other-1")).status).toBe(404);
    expect(h.devices[1]!.revokedAt).toBeNull();
    expect((await call("../../x")).status).toBe(404);
    h.caller = null;
    expect((await call("device-mine-1")).status).toBe(401);
  });
  it("the list holds only the person's own live devices", async () => {
    expect((await listAppDevices("u1")).map((d) => d.id)).toEqual(["device-mine-1"]);
    await call("device-mine-1");
    expect(await listAppDevices("u1")).toEqual([]);
  });
  it("the settings page draws the card, and the card pulls through the shared call and the kit's two-step button", () => {
    expect(readFileSync("src/app/(app)/settings/page.tsx", "utf8")).toContain("<AppDevices devices={devices} />");
    const c = readFileSync("src/components/settings/app-devices.tsx", "utf8");
    expect(c).toContain("callJson(");
    expect(c).toContain("confirm=");
  });
});
