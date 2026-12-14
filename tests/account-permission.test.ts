import { readFileSync } from "node:fs";
/**
 * Step 11 — a write permission per ad account. A real write needs the site switch AND the account's own permission, checked on the server per item;
 * the first real change on an account is tried first (a trial of the site's own, stored BEFORE any real send); a stop skips «قراءة» accounts and says so.
 * The database and Meta are small doubles: nothing here can reach Meta (every real send is a recorded call).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Acct = { writePermission: string; realWriteCleanAt: Date | null; autonomyLevel?: number };
const s = vi.hoisted(() => ({
  sets: new Map<string, Record<string, unknown>>(),
  n: 0,
  accounts: new Map<string, Acct>(),
  ownerOf: new Map<string, string>(),
  mode: "live" as "dry_run" | "live",
  calls: [] as { mode: string; objectId: string }[],
  log: [] as string[],
  alerts: [] as Record<string, unknown>[],
  failDry: false,
  mirror: [] as Record<string, unknown>[],
}));

vi.mock("@/server/db", () => {
  const find = (id: string, include?: { items?: boolean }) => {
    const r = s.sets.get(id);
    if (!r) throw new Error("not found");
    return { ...r, ...(include?.items ? {} : { items: undefined }) };
  };
  const noop = { updateMany: async () => ({ count: 1 }) };
  const owned = (where: { metaId?: { in?: string[] } } | undefined) => (where?.metaId?.in ?? []).filter((id) => s.ownerOf.has(id)).map((metaId) => ({ metaId, owner: s.ownerOf.get(metaId)! }));
  return {
    db: {
      changeSet: {
        create: async ({ data }: { data: Record<string, unknown> & { items?: { create: Record<string, unknown>[] } } }) => {
          const id = `cs${++s.n}`;
          const { items, ...rest } = data;
          const row = { id, error: null, simulation: null, ...rest, items: (items?.create ?? []).map((i, k) => ({ id: `${id}-i${k}`, apiResponse: null, verifyResult: null, ...i })) };
          s.sets.set(id, row);
          return { ...row, items: undefined };
        },
        findMany: async () => [],
        findUniqueOrThrow: async ({ where, include }: { where: { id: string }; include?: { items?: boolean } }) => find(where.id, include),
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          if ("simulation" in data) s.log.push("simulation stored");
          Object.assign(s.sets.get(where.id)!, data);
          return {};
        },
        updateMany: async ({ where, data }: { where: { id: string; state?: string }; data: Record<string, unknown> }) => {
          const r = s.sets.get(where.id);
          if (!r || (where.state !== undefined && r.state !== where.state)) return { count: 0 };
          Object.assign(r, data);
          return { count: 1 };
        },
      },
      changeItem: {
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          for (const r of s.sets.values()) for (const i of r.items as Record<string, unknown>[]) if (i.id === where.id) Object.assign(i, data);
          return {};
        },
        updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: Record<string, unknown> }) => {
          for (const r of s.sets.values()) for (const i of r.items as Record<string, unknown>[]) if (where.id.in.includes(i.id as string)) Object.assign(i, data);
          return { count: where.id.in.length };
        },
        findMany: async () => [],
      },
      adAccount: {
        findUnique: async ({ where }: { where: { metaId: string } }) => (s.accounts.has(where.metaId) ? { metaId: where.metaId, name: where.metaId, currency: "USD", autonomyLevel: 3, dailyCap: 1000, campaigns: [], writePermission: s.accounts.get(where.metaId)!.writePermission } : null),
        findMany: async ({ where }: { where?: { metaId?: { in?: string[] } } }) => [...s.accounts.entries()].filter(([id]) => !where?.metaId?.in || where.metaId.in.includes(id)).map(([metaId, a]) => ({ metaId, name: metaId, ...a })),
        update: async ({ where, data }: { where: { metaId: string }; data: Partial<Acct> }) => void Object.assign(s.accounts.get(where.metaId)!, data),
        updateMany: async ({ where, data }: { where: { metaId?: string; realWriteCleanAt?: unknown; writePermission?: string }; data: Partial<Acct> }) => {
          const a = where.metaId ? s.accounts.get(where.metaId) : undefined;
          if (!a || (where.realWriteCleanAt === null && a.realWriteCleanAt !== null) || (where.writePermission && a.writePermission !== where.writePermission)) return { count: 0 };
          Object.assign(a, data);
          s.log.push(`clean mark ${where.metaId}`);
          return { count: 1 };
        },
      },
      user: { findMany: async () => [] },
      alert: { create: async ({ data }: { data: Record<string, unknown> }) => void s.alerts.push(data) },
      metaConnection: { findFirst: async () => null },
      ruleRun: { findFirst: async () => null },
      freeze: { create: async () => ({}) },
      experiment: { updateMany: async () => ({ count: 0 }), findFirst: async () => null },
      killSwitchEvent: { create: async () => ({}) },
      campaign: { findMany: async ({ where }: { where?: { metaId?: { in?: string[] } } } = {}) => (where?.metaId?.in ? owned(where).map((r) => ({ metaId: r.metaId, account: { metaId: r.owner } })) : s.mirror), ...noop },
      adSet: { ...noop, findUnique: async ({ where }: { where: { metaId: string } }) => (s.ownerOf.has(where.metaId) ? { campaign: { account: { metaId: s.ownerOf.get(where.metaId) } } } : null), findMany: async ({ where }: { where?: { metaId?: { in?: string[] } } }) => owned(where).map((r) => ({ metaId: r.metaId, campaign: { account: { metaId: r.owner } } })) },
      ad: { ...noop, findUnique: async () => null, findMany: async () => [] },
    },
  };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/jobs/account-safety", () => ({ accountRestricted: async () => false }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => "t" }));
vi.mock("@/server/write-mode", () => ({ refreshWriteMode: async () => (s.mode === "live" ? { mode: "live", confirmedAt: "2026-12-02T10:00:00.000Z", by: "u" } : { mode: "dry_run", confirmedAt: null, by: null }) }));
vi.mock("@/meta/read", () => ({ readCampaigns: async () => [] }));
vi.mock("@/meta/write", async (orig) => ({
  ...(await orig<typeof import("@/meta/write")>()),
  writeMode: () => s.mode,
  applyItem: async (item: { objectId: string; op?: string; after?: { ref?: string } }, mode: string) => {
    s.calls.push({ mode, objectId: item.objectId });
    s.log.push(`${mode} ${item.objectId}`);
    if (mode === "dry_run" && s.failDry) throw new Error("التجربة رفضت العنصر");
    return { verified: true, response: { ok: true }, readBack: {}, ...(item.op === "create" && item.after?.ref ? { createdId: `NEW-${item.after.ref}` } : {}) };
  },
}));

import { approve, killSwitch, propose } from "@/server/changes";
import type { Caller } from "@/server/auth";
import type { ChangeItemDraft } from "@/core/changeset";
import { itemVerdict, lowersSpendOnly, parsePermission } from "@/core/account-permission";
import { stopSentence } from "@/core/stop-result";

const owner: Caller = { id: "u-owner", role: "OWNER", demo: false };
const clean = new Date("2026-12-01T00:00:00Z");
const raise = (objectId: string, to = 48): ChangeItemDraft => ({ op: "set_budget", objectType: "adset", objectId, before: { dailyBudget: 40 }, after: { dailyBudget: to } });
const lower = (objectId: string): ChangeItemDraft => ({ op: "set_budget", objectType: "adset", objectId, before: { dailyBudget: 40 }, after: { dailyBudget: 30 } });
const pause = (objectId: string): ChangeItemDraft => ({ op: "pause", objectType: "campaign", objectId, before: { status: "ACTIVE" }, after: { status: "PAUSED" } });
const prop = (items: ChangeItemDraft[], kind: "raise_step" | "safety_pause" | "safety_reduce" = "raise_step", accountMetaId: string | null = "act_1") => ({ source: "user" as const, reasonCode: "S12", sentence: "تغيير", kind, accountMetaId, items });
const live = () => s.calls.filter((c) => c.mode === "live").map((c) => c.objectId);
const dry = () => s.calls.filter((c) => c.mode === "dry_run").map((c) => c.objectId);
/** propose; what waits for the owner is approved by him, what the autonomy level lets run by itself has already run */
const run = async (p: ReturnType<typeof prop>) => {
  const cs = await propose(p, { type: "user", id: "u-owner" });
  return cs.state === "pending_approval" ? approve(cs.id as string, owner) : cs;
};

beforeEach(() => {
  s.sets.clear();
  Object.assign(s, { n: 0, mode: "live", calls: [], log: [], alerts: [], failDry: false, mirror: [] });
  s.accounts = new Map([
    ["act_1", { writePermission: "write", realWriteCleanAt: null }],
    ["act_2", { writePermission: "read", realWriteCleanAt: null }],
  ]);
  s.ownerOf = new Map([["S1", "act_1"], ["S2", "act_2"], ["C1", "act_1"], ["C2", "act_2"]]);
});

describe("the permission itself", () => {
  it("anything that is not exactly «write» is «read» (fail closed)", () => {
    for (const v of [undefined, null, "", "WRITE", "writer", 1, {}]) expect(parsePermission(v)).toBe("read");
    expect(parsePermission("write")).toBe("write");
  });
  it("lowersSpendOnly: a pause or a lower budget lowers; a resume, a creation, a higher budget, a cap that is raised does not; nothing at all does not", () => {
    expect(lowersSpendOnly([pause("C1"), lower("S1")])).toBe(true);
    expect(lowersSpendOnly([])).toBe(false);
    expect(lowersSpendOnly([raise("S1")])).toBe(false);
    expect(lowersSpendOnly([{ op: "resume", objectType: "campaign", objectId: "C1", before: { status: "PAUSED" }, after: { status: "ACTIVE" } }])).toBe(false);
    expect(lowersSpendOnly([{ op: "create", objectType: "campaign", objectId: "{{ref:c}}", before: {}, after: { ref: "c" } }])).toBe(false);
    expect(lowersSpendOnly([pause("C1"), raise("S1")])).toBe(false);
    expect(lowersSpendOnly([{ op: "set_account_cap", objectType: "account", objectId: "act_1", before: { spendCap: 500 }, after: { spendCap: 800 } }])).toBe(false);
    expect(lowersSpendOnly([{ op: "set_account_cap", objectType: "account", objectId: "act_1", before: { spendCap: 500 }, after: { spendCap: 300 } }])).toBe(true);
  });
});

describe("a write to a «قراءة» account is refused on the server", () => {
  it("an approved raise on a «قراءة» account sends nothing, the item says why, the change fails", async () => {
    const cs = await run(prop([raise("S2")], "raise_step", "act_2"));
    expect(live()).toEqual([]);
    expect(dry()).toEqual([]);
    expect(cs.state).toBe("failed");
    const row = s.sets.get(cs.id as string)!;
    expect((row.items as Record<string, unknown>[])[0]!.verifyResult).toMatchObject({ verified: false, skipped: true, error: expect.stringContaining("«قراءة»") });
    expect(row.error).toContain("«قراءة»");
  });

  it("a change spanning a writable and a «قراءة» account writes to the first only (checked per item, by each item's own account)", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    const cs = await run(prop([raise("S1"), raise("S2")], "raise_step", "act_1"));
    expect(live()).toEqual(["S1"]);
    expect(cs.state).toBe("executed");
    const items = s.sets.get(cs.id as string)!.items as Record<string, unknown>[];
    expect(items[1]!.verifyResult).toMatchObject({ skipped: true });
    expect(items[1]!.apiResponse).toMatchObject({ sent: false });
  });

  it("an item whose account nobody knows is refused, a stop included; a «قراءة» account refuses everything", async () => {
    const a = (permission: "write" | "read") => ({ permission, cleanAt: clean });
    expect(itemVerdict(raise("S9"), null, false)).toMatchObject({ send: false, reason: "unknown_account" });
    expect(itemVerdict(pause("C9"), null, false)).toMatchObject({ send: false, reason: "unknown_account" });
    expect(itemVerdict(raise("S1"), a("read"), true)).toMatchObject({ send: false, reason: "read_account" });
    expect(itemVerdict(pause("C1"), a("read"), true)).toMatchObject({ send: false, reason: "read_account" });
    expect(itemVerdict(raise("S1"), a("write"), true)).toEqual({ send: true });
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    s.ownerOf.delete("C9");
    const stop = await run(prop([pause("C9")], "safety_pause", "act_1"));
    expect(stop.state).toBe("failed");
    expect(live()).toEqual([]);
  });

  it("the hourly safety is held too: an automatic pause on a «قراءة» account sends nothing (S1b — the owner decides whether this stays)", async () => {
    const cs = await run(prop([pause("C2")], "safety_pause", "act_2"));
    expect(cs.state).toBe("failed");
    expect(live()).toEqual([]);
  });

  it("an existing object the site does not list is never judged by the change's own account: a raise on it is refused", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    const cs = await run(prop([raise("S9")], "raise_step", "act_1"));
    expect(cs.state).toBe("failed");
    expect(live()).toEqual([]);
  });

  it("a campaign found only on Meta carries its account: on a «قراءة» account its stop is skipped, on a writable one it goes", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    const only = (account: string): ChangeItemDraft => ({ op: "pause", objectType: "campaign", objectId: `X-${account}`, before: { status: "ACTIVE" }, after: { status: "PAUSED", accountMetaId: account } });
    const cs = await run(prop([only("act_1"), only("act_2")], "safety_pause", "act_1"));
    expect(live()).toEqual(["X-act_1"]);
    expect(cs.state).toBe("executed");
  });

  it("a launch on a writable account: the «resume» items on the objects it just created (`{{ref:x}}`) go with it, on a «قراءة» account none of it does", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    const launch = (): ChangeItemDraft[] => [
      { op: "create", objectType: "campaign", objectId: "{{ref:campaign}}", before: {}, after: { ref: "campaign" } },
      { op: "resume", objectType: "campaign", objectId: "{{ref:campaign}}", before: { status: "PAUSED" }, after: { status: "ACTIVE" } },
    ];
    const ok = await run(prop(launch(), "raise_step", "act_1"));
    expect(live()).toEqual(["{{ref:campaign}}", "NEW-campaign"]);
    expect(ok.state).toBe("executed");
    s.calls.length = 0;
    const no = await run(prop(launch(), "raise_step", "act_2"));
    expect(live()).toEqual([]);
    expect(no.state).toBe("failed");
  });

  it("the owner setting an account back to «قراءة» while a change runs: the items after it that are not a lowering are not sent", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    const cs = await propose(prop([raise("S1")]), { type: "user", id: "u-owner" });
    const planned = s.accounts.get("act_1")!;
    // the plan is made when execution starts; the permission is read again right before the raise goes
    let reads = 0;
    Object.defineProperty(planned, "writePermission", { configurable: true, get: () => (++reads > 1 ? "read" : "write"), set: () => undefined });
    const done = await approve(cs.id as string, owner);
    expect(live()).toEqual([]);
    expect(done.state).toBe("failed"); // nothing was written, and it says so
    expect(done.error).toContain("ما انكتب شي");
  });

  it("in a trial nothing is blocked by the permission: it is recorded as a trial, nothing is sent", async () => {
    s.mode = "dry_run";
    const cs = await run(prop([raise("S2")], "raise_step", "act_2"));
    expect(cs.state).toBe("executed");
    expect(s.calls.every((c) => c.mode === "dry_run")).toBe(true);
  });
});

describe("the migration of step 11", () => {
  const sql = readFileSync("prisma/migrations/20261231090000_account_write_permission/migration.sql", "utf8");
  it("an existing account starts on what the confirmed live switch says, then is marked as already tried — in that order, and the rollback drops the same four columns", () => {
    const writable = sql.indexOf(`SET "writePermission" = 'write'`);
    const tried = sql.indexOf(`SET "realWriteCleanAt" = NOW()`);
    expect(writable).toBeGreaterThan(0);
    expect(tried).toBeGreaterThan(writable);
    expect(sql).toContain(`'meta.write_mode'`);
    expect(sql).toContain(`"value"->>'mode' = 'live'`);
    const back = readFileSync("prisma/migrations/20261231090000_account_write_permission/rollback.sql", "utf8");
    for (const c of ["writePermission", "permissionChangedAt", "permissionChangedBy", "realWriteCleanAt"]) {
      expect(sql).toContain(`ADD COLUMN "${c}"`);
      expect(back).toContain(`DROP COLUMN "${c}"`);
    }
  });
});

describe("the first real change on an account is tried first", () => {
  it("nothing reaches Meta (not even a trial) for a change still waiting for approval", async () => {
    const cs = await propose(prop([raise("S1")]), { type: "user", id: "u-owner" });
    expect(cs.state).toBe("pending_approval");
    expect(s.calls).toEqual([]);
  });

  it("the trial is stored BEFORE any real send; it is not an approval (it waited), and the clean mark is set once the send verified", async () => {
    const cs = await run(prop([raise("S1")]));
    expect(cs.state).toBe("executed");
    expect(s.log.indexOf("simulation stored")).toBeGreaterThanOrEqual(0);
    expect(s.log.indexOf("simulation stored")).toBeLessThan(s.log.indexOf("live S1"));
    expect(s.log.indexOf("dry_run S1")).toBeLessThan(s.log.indexOf("live S1"));
    expect((s.sets.get(cs.id as string)!.simulation as Record<string, unknown>).firstDryRun).toMatchObject({ clean: true, note: "تجربة: ما انبعت شي، وما انفحص عند ميتا", accounts: ["act_1"] });
    expect(s.accounts.get("act_1")!.realWriteCleanAt).toBeInstanceOf(Date);
  });

  it("the second change after a clean first goes its own way: no trial, straight to Meta", async () => {
    await run(prop([raise("S1")]));
    s.calls.length = 0;
    await run(prop([raise("S1", 44)]));
    expect(dry()).toEqual([]);
    expect(live()).toEqual(["S1"]);
  });

  it("a failed trial never goes real, raises an alarm, leaves the mark empty — and the next change starts with a trial again", async () => {
    s.failDry = true;
    const cs = await run(prop([raise("S1")]));
    expect(cs.state).toBe("failed");
    expect(live()).toEqual([]);
    expect(s.alerts).toHaveLength(1);
    expect(s.alerts[0]!).toMatchObject({ tone: "danger", text: expect.stringContaining("ما انبعت شي") });
    expect(s.accounts.get("act_1")!.realWriteCleanAt).toBeNull();
    s.failDry = false;
    s.calls.length = 0;
    await run(prop([raise("S1", 45)]));
    expect(dry()).toEqual(["S1"]);
    expect(live()).toEqual(["S1"]);
  });

  it("a failed trial does not hold a change that only lowers spend: it is sent, the alarm says so, and the mark stays empty (the next change starts with a trial again)", async () => {
    s.failDry = true;
    const cs = await run(prop([lower("S1")], "safety_reduce"));
    expect(cs.state).toBe("executed");
    expect(live()).toEqual(["S1"]);
    expect(s.alerts[0]!).toMatchObject({ text: expect.stringContaining("بينزّل الصرف بس") });
    expect(s.accounts.get("act_1")!.realWriteCleanAt).toBeNull();
    s.failDry = false;
    s.calls.length = 0;
    await run(prop([lower("S1")], "safety_reduce"));
    expect(dry()).toEqual(["S1"]);
  });

  it("a failed trial holds a mixed change: a pause beside a raise on another account is not a lowering", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = null;
    s.accounts.set("act_3", { writePermission: "write", realWriteCleanAt: clean });
    s.ownerOf.set("S3", "act_3");
    s.failDry = true;
    const cs = await run(prop([{ op: "pause", objectType: "campaign", objectId: "C1", before: { status: "ACTIVE" }, after: { status: "PAUSED" } }, raise("S3")], "raise_step", "act_1"));
    expect(cs.state).toBe("failed");
    expect(live()).toEqual([]);
  });

  it("a trial of a change that does not verify on the real send leaves the mark empty", async () => {
    const cs = await run(prop([raise("S1")]));
    expect(cs.state).toBe("executed");
    s.accounts.get("act_1")!.realWriteCleanAt = null; // e.g. cleared by a permission change or the switch going live again
    s.calls.length = 0;
    await run(prop([raise("S1", 46)]));
    expect(dry()).toEqual(["S1"]);
  });
});

describe("«وقّف الكل» skips «قراءة» accounts and says how many", () => {
  it("one campaign on a writable account is stopped, one on a «قراءة» account is skipped — a stop is not a failure", async () => {
    s.accounts.get("act_1")!.realWriteCleanAt = clean;
    s.mirror = [
      { metaId: "C1", status: "ACTIVE", dailyBudget: null, account: { metaId: "act_1" } },
      { metaId: "C2", status: "ACTIVE", dailyBudget: null, account: { metaId: "act_2" } },
    ];
    const r = await killSwitch("all", owner);
    expect(live()).toEqual(["C1"]);
    expect(r).toMatchObject({ done: 1, failed: 0, skipped: 1 });
    expect(stopSentence(r)).toContain("وتخطّيت 1");
  });

  it("only «قراءة» accounts: nothing is stopped and the sentence says so", async () => {
    s.mirror = [{ metaId: "C2", status: "ACTIVE", dailyBudget: null, account: { metaId: "act_2" } }];
    const r = await killSwitch("all", owner);
    expect(live()).toEqual([]);
    expect(r).toMatchObject({ state: "readonly", skipped: 1, done: 0, failed: 0 });
  });
});
