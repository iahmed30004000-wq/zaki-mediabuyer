/**
 * T5 · D144 — the Meta write switch «تجريبي / حقيقي»: a trial by default, «حقيقي» only from the owner's confirmed save, and the server environment can no longer open it.
 * No Meta call anywhere (the global fetch is a trap); the database is a small in-memory stand-in.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ marksCleared: 0, settings: new Map<string, Row>(), versions: [] as Row[], audits: [] as Row[], token: null as string | null, caller: { id: "u-owner", role: "OWNER" }, dbDown: false }));

vi.mock("@/server/db", () => {
  const tx = {
    setting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        if (h.dbDown) throw new Error("db down");
        return h.settings.get(where.key) ?? null;
      },
      upsert: async ({ where, create, update }: { where: { key: string }; create: Row; update: Row }) => void h.settings.set(where.key, { ...(h.settings.get(where.key) ?? create), ...update }),
    },
    settingVersion: { create: async ({ data }: { data: Row }) => void h.versions.push(data) },
    user: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id === "u-owner" ? "أحمد" : "x" }) },
    adAccount: { updateMany: async () => (h.marksCleared++, { count: 0 }) },
    $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx),
  };
  return { db: tx };
});
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => h.token }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => h.caller }));

import { checkSwitch, parseSavedWriteMode, setCurrentSavedWriteMode, TRIAL, writeModeOf } from "@/core/meta-write-mode";
import { metaWriteGate } from "@/core/readiness";
import { applyItem, writeMode } from "@/meta/write";
import { refreshWriteMode, saveWriteMode, writeModeView } from "@/server/write-mode";
import { GET, POST } from "@/app/api/meta-write-mode/route";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const post = (body: unknown) => POST(new Request("http://x.test/api/meta-write-mode", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.settings.clear();
  h.versions.length = 0;
  h.audits.length = 0;
  h.token = null;
  h.dbDown = false;
  h.marksCleared = 0;
  setCurrentSavedWriteMode(TRIAL);
  delete process.env.META_WRITE_MODE;
  delete process.env.META_LIVE_VERIFIED;
});

describe("the switch is a trial by default", () => {
  it("nothing saved, nothing in memory: «تجريبي»", async () => {
    expect(writeMode()).toBe("dry_run");
    expect((await refreshWriteMode()).mode).toBe("dry_run");
    expect(writeMode()).toBe("dry_run");
    expect(await (await GET()).json()).toMatchObject({ mode: "dry_run", confirmedAt: null, by: null, hasToken: false });
  });

  it("the server environment alone can no longer open real writes, whatever it says", async () => {
    process.env.META_WRITE_MODE = "live";
    process.env.META_LIVE_VERIFIED = "1";
    process.env.META_SYSTEM_USER_TOKEN = "t-test-token";
    await refreshWriteMode();
    expect(writeMode()).toBe("dry_run");
    expect(metaWriteGate(await refreshWriteMode(), true)).toEqual({ mode: "dry_run", error: null });
    delete process.env.META_SYSTEM_USER_TOKEN;
  });

  it("every item runs as a trial by default: it records what would be sent and never needs (or touches) a client", async () => {
    process.env.META_WRITE_MODE = "live";
    process.env.META_LIVE_VERIFIED = "1";
    await refreshWriteMode();
    const item = { op: "pause", objectType: "campaign", objectId: "120001", before: {}, after: {} } as never;
    await expect(applyItem(item, writeMode(), null)).resolves.toMatchObject({ verified: true, response: { dryRun: true, wouldPost: { id: "120001", status: "PAUSED" } } });
    expect(outbound).not.toHaveBeenCalled();
  });

  it("a row that says live without who and when, or a broken row, is a trial; a database that does not answer is a trial", async () => {
    for (const v of [null, undefined, "live", 1, {}, { mode: "live" }, { mode: "live", confirmedAt: "x", by: "u" }, { mode: "live", confirmedAt: "2026-12-02T10:00:00Z", by: "" }, { mode: "dry_run", confirmedAt: "2026-12-02T10:00:00Z", by: "u" }]) expect(parseSavedWriteMode(v)).toEqual(TRIAL);
    h.settings.set("meta.write_mode", { value: { mode: "live" } });
    expect((await refreshWriteMode()).mode).toBe("dry_run");
    setCurrentSavedWriteMode({ mode: "live", confirmedAt: "2026-12-02T10:00:00.000Z", by: "u-owner" });
    h.dbDown = true;
    expect((await refreshWriteMode()).mode).toBe("dry_run");
    expect(writeMode()).toBe("dry_run");
  });
});

describe("flipping to «حقيقي» is an explicit, confirmed owner action", () => {
  it("is refused without the confirmation, and without a Meta key — nothing is saved", async () => {
    h.token = "t";
    await expect(saveWriteMode({ mode: "live" }, "u-owner")).rejects.toThrow(/أيوه، افتحها/);
    await expect(saveWriteMode({ mode: "live", confirmed: "yes" }, "u-owner")).rejects.toThrow();
    h.token = null;
    await expect(saveWriteMode({ mode: "live", confirmed: true }, "u-owner")).rejects.toThrow(/مفتاح ميتا/);
    expect(h.settings.size).toBe(0);
    expect(writeMode()).toBe("dry_run");
    expect((await post({ mode: "live" })).status).toBe(400);
    expect((await post({ mode: "maybe" })).status).toBe(400);
  });

  it("with the confirmation and a key: saved as a setting version with who and when, audited, and read back", async () => {
    h.token = "t";
    const r = await post({ mode: "live", confirmed: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ mode: "live", by: "أحمد", hasToken: true });
    expect(writeMode()).toBe("live");
    expect(metaWriteGate(await refreshWriteMode(), true)).toEqual({ mode: "live", error: null });
    expect(h.versions).toHaveLength(1);
    expect(h.versions[0]).toMatchObject({ key: "meta.write_mode", changedBy: "u-owner", value: { mode: "live", by: "u-owner" } });
    expect(h.audits.map((a) => a.action)).toEqual(["setting.set", "meta.write_mode"]);
    expect(h.audits[1]).toMatchObject({ actor: { type: "user", id: "u-owner" }, change: { before: { mode: "dry_run" }, after: { mode: "live" } } });
    expect(typeof (await writeModeView()).confirmedAt).toBe("string");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("going from trial to «حقيقي» clears every account's first-change mark (each starts with a trial of its own again); saving the same state does not", async () => {
    h.token = "t";
    await saveWriteMode({ mode: "live", confirmed: true }, "u-owner");
    expect(h.marksCleared).toBe(1);
    await saveWriteMode({ mode: "live", confirmed: true }, "u-owner");
    expect(h.marksCleared).toBe(1);
    await saveWriteMode({ mode: "dry_run" }, "u-owner");
    expect(h.marksCleared).toBe(1);
  });

  it("the key going missing after the flip makes the gate refuse out loud (live is never quiet)", async () => {
    h.token = "t";
    await saveWriteMode({ mode: "live", confirmed: true }, "u-owner");
    expect(metaWriteGate(await refreshWriteMode(), false)).toMatchObject({ mode: "dry_run", error: expect.stringContaining("توكن ميتا") });
  });

  it("going back to «تجريبي» needs nothing, takes effect at once, and is audited", async () => {
    h.token = "t";
    await saveWriteMode({ mode: "live", confirmed: true }, "u-owner");
    h.token = null;
    const back = await saveWriteMode({ mode: "dry_run" }, "u-owner");
    expect(back.mode).toBe("dry_run");
    expect(writeMode()).toBe("dry_run");
    expect(h.versions).toHaveLength(2);
    expect(h.audits.filter((a) => a.action === "meta.write_mode")).toHaveLength(2);
    // saving the same state again writes nothing new
    await saveWriteMode({ mode: "dry_run" }, "u-owner");
    expect(h.versions).toHaveLength(2);
  });

  it("only the pure check decides: both words, the confirmation, the key", () => {
    const ctx = { hasToken: true, by: "u1", now: new Date("2026-12-02T10:00:00Z") };
    expect(checkSwitch({ mode: "dry_run" }, { ...ctx, hasToken: false })).toEqual({ ok: true, next: TRIAL });
    expect(checkSwitch({ mode: "live", confirmed: true }, ctx)).toEqual({ ok: true, next: { mode: "live", confirmedAt: "2026-12-02T10:00:00.000Z", by: "u1" } });
    for (const bad of [{ mode: "live" }, { mode: "live", confirmed: 1 }, { mode: "LIVE", confirmed: true }, {}]) expect(checkSwitch(bad, ctx).ok).toBe(false);
    expect(checkSwitch({ mode: "live", confirmed: true }, { ...ctx, hasToken: false }).ok).toBe(false);
    expect(writeModeOf(TRIAL)).toBe("dry_run");
  });
});
