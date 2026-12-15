/**
 * Step 12 · «مين بينفّذ» — the owner's choice per kind of action, read where a change is proposed (src/server/changes.ts).
 * Same in-memory double as propose-human-safety-level0.test.ts; the stored choices are a variable here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  sets: new Map<string, Record<string, unknown>>(),
  attempts: [] as string[],
  failOn: new Set<string>(),
  n: 0,
  level: 1,
  campaigns: [] as Record<string, unknown>[],
  mode: "dry_run" as "dry_run" | "live",
  restricted: false,
  choices: {} as Record<string, unknown>,
  reads: 0,
}));

vi.mock("@/server/db", () => {
  const find = (id: string, include?: { items?: boolean }) => {
    const r = s.sets.get(id);
    if (!r) throw new Error("not found");
    return { ...r, ...(include?.items ? {} : { items: undefined }) };
  };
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
        findMany: async () => [],
      },
      insightDaily: { aggregate: async () => ({ _sum: { spend: 0 } }) },
      adAccount: { findUnique: async () => ({ autonomyLevel: s.level, dailyCap: 100, campaigns: [] }) },
      metaConnection: { findFirst: async () => null },
      ruleRun: { findFirst: async () => null },
      freeze: { create: async () => ({}) },
      experiment: { updateMany: async () => ({ count: 0 }), findFirst: async () => null },
      killSwitchEvent: { create: async () => ({}) },
      campaign: { findMany: async () => s.campaigns },
    },
  };
});
vi.mock("@/server/settings", () => ({ getSetting: async () => { s.reads++; throw new Error("db down"); } }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/jobs/account-safety", () => ({ accountRestricted: async () => s.restricted }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => null }));
vi.mock("@/meta/write", () => ({
  writeMode: () => s.mode,
  applyItem: async (item: { objectId: string }) => {
    s.attempts.push(item.objectId);
    if (s.failOn.has(item.objectId)) throw new Error(`الحملة ${item.objectId} محذوفة على ميتا`);
    return { verified: true, response: { ok: true }, readBack: {} };
  },
}));

import { propose } from "@/server/changes";

const resume = (id: string) => ({ op: "resume" as const, objectType: "campaign" as const, objectId: id, before: { status: "PAUSED" }, after: { status: "ACTIVE", dailyBudget: 10 } });
const ask = (kind: "raise_step" | "safety_net" | "safety_pause") => propose({ source: "rule", reasonCode: "S01", sentence: "اقتراح", kind, accountMetaId: "act_1", items: [resume(`c-${kind}`)] }, { type: "user", id: "u-owner" });

beforeEach(() => {
  s.sets.clear();
  s.attempts.length = 0;
  s.n = 0;
  s.level = 2;
  s.reads = 0;
});

describe("who executes: a setting that cannot be read (the real loader, through propose)", () => {
  it("a raise the table lets a rule run by itself at level 2 now waits for a person, and nothing reaches Meta", async () => {
    const cs = await ask("raise_step");
    expect(cs.state).toBe("pending_approval");
    expect(s.attempts).toEqual([]);
    expect(s.reads).toBe(1);
  });
  it("a cut keeps today's answer, and a locked kind does not even read the setting", async () => {
    const cut = await ask("safety_pause");
    expect(cut.state).toBe("executed");
    const readsBefore = s.reads;
    const net = await ask("safety_net");
    expect(net.state).not.toBe("executed");
    expect(s.reads).toBe(readsBefore + 0);
  });
});
