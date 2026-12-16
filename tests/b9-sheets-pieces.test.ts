/** B9 · the two pieces that touch a sheet («اقرا من الشيت» and «سجّل على الشيت»), run for real: with the switch on they refuse in one sentence and never call the sheets adapter. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, off: true, reads: 0, writes: 0 }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/drive", async (orig) => ({ ...(await orig<typeof import("@/adapters/drive")>()), driveFromEnv: () => ({ account: {} }) }));
vi.mock("@/server/sheets-switch", async (orig) => ({ ...(await orig<typeof import("@/server/sheets-switch")>()), sheetsOff: async () => h.off }));
vi.mock("@/adapters/sheets", async (orig) => ({
  ...(await orig<typeof import("@/adapters/sheets")>()),
  readRows: async () => (h.reads++, { headers: ["a"], rows: [{ a: "1" }] }),
  appendRows: async (_o: unknown, _r: string, rows: unknown[]) => (h.writes++, rows.length),
}));

import { ADAPTERS } from "@/server/piece-adapters";
import { SHEETS_OFF_WORDS } from "@/server/sheets-switch";

const ctx = (slots: Record<string, string>, bag: object = {}) => ({ workflow: "job", workflowId: "w1", workflowName: "مهمة", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, bag, now: new Date("2026-12-16T10:00:00Z") });
const SHEET = "1AbCdEfGhIjKlMnOp";

beforeEach(() => Object.assign(h, { off: true, reads: 0, writes: 0 }));

describe("the pieces that touch a sheet", () => {
  it("with the switch on, «اقرا» refuses in one sentence and reads nothing", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "sheets", what: SHEET }) as never);
    expect(r).toMatchObject({ ok: false, error: SHEETS_OFF_WORDS, retryable: false });
    expect(h.reads).toBe(0);
  });
  it("with the switch on, «سجّل» refuses in one sentence and writes nothing", async () => {
    const r = await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: SHEET }, { items: [{ a: 1 }] }) as never);
    expect(r).toMatchObject({ ok: false, error: SHEETS_OFF_WORDS, retryable: false });
    expect(h.reads + h.writes).toBe(0);
  });
  it("with the switch off they work as they always did", async () => {
    h.off = false;
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: SHEET }) as never)).toMatchObject({ ok: true });
    expect(h.reads).toBe(1);
    expect(await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: SHEET }, { items: [{ a: 1 }] }) as never)).toMatchObject({ ok: true });
    expect(h.writes).toBe(1);
  });
});
