/**
 * v7 · 9-C part 2 (D281): `get_jobs` carries the NAMES of a task's lines (never the owner's note), with ONE read of the lines per call and none at all when no task in the answer carries one; a line the site cannot read says `null`, never «بلا خط».
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleRpc } from "@/core/mcp-rpc";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, fail: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async () => undefined }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {} }));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({}), dispatchNotification: async () => ({}) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test" }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async () => ({ mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { TOOLS, type McpCtx } from "@/server/mcp/tools";

const INFO = { name: "t", version: "1" };
const ctx: McpCtx = { tokenId: "t1", tokenName: "Claude", actor: { type: "agent", id: "mcp:Claude" }, actorKey: "claude" };
let n = 0;
const call = async (args: unknown) => {
  const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name: "get_jobs", arguments: args } }, TOOLS, ctx, INFO)).body as { result: { structuredContent?: any } };
  return r.result.structuredContent;
};
const lineRow = (key: string, nameAr: string, over: Record<string, unknown> = {}) => ({ key, nameAr, nameNorm: nameAr, note: "ملاحظة المالك السرية", countries: [], sortOrder: 0, hidden: false, mergedInto: null, ...over });

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.businessLine.create({ data: lineRow("la", "خط أ") });
  await h.db.businessLine.create({ data: lineRow("lb", "خط ب", { mergedInto: "la" }) });
  for (const [key, lines] of [["j1", ["la"]], ["j2", ["lb", "la"]], ["j3", ["all"]], ["j4", []]] as const) await h.db.workflow.create({ data: jobRow(key, ["a"], { lines: [...lines] }) });
});

describe("get_jobs and the lines", () => {
  it("each job says its lines by name («عام» for all, [] for none, a merged line as the one it stands for) and never the note", async () => {
    const r = await call({ all: true });
    const by = Object.fromEntries(r.jobs.map((j: any) => [j.key, j.lines]));
    expect(by).toEqual({ j1: ["خط أ"], j2: ["خط أ"], j3: ["عام"], j4: [] });
    expect(JSON.stringify(r)).not.toContain("ملاحظة المالك السرية");
  });
  it("says null (not []) for a task that has a line whose row is gone: it has one, we cannot name it", async () => {
    await h.db.workflow.create({ data: jobRow("j5", ["a"], { lines: ["ghost"] }) });
    expect((await call({ key: "j5" })).jobs[0].lines).toBeNull();
  });
  it("reads the lines once per call (never one per task), and not at all when no task of the answer carries one", async () => {
    const rows = h.db.businessLine as unknown as { findMany: (...a: unknown[]) => Promise<unknown> };
    const orig = rows.findMany.bind(rows);
    let reads = 0;
    rows.findMany = (...a: unknown[]) => (reads++, orig(...a));
    await call({ all: true });
    expect(reads).toBe(1);
    reads = 0;
    await call({ key: "j4" });
    expect(reads).toBe(0);
  });
  it("says null (not «بلا خط») for a task that has lines when the lines cannot be read", async () => {
    (h.db.businessLine as unknown as { findMany: () => Promise<never> }).findMany = async () => {
      throw new Error("down");
    };
    const by = Object.fromEntries((await call({ all: true })).jobs.map((j: any) => [j.key, j.lines]));
    expect(by).toEqual({ j1: null, j2: null, j3: null, j4: [] });
  });
});
