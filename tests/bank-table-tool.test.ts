/** The MCP tool `get_bank_table` (D270): Claude reads the STORED table — numbers only, no sheet link, no token, no Google call, a column the settings do not let the table tell is null. */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, EMPTY_SNAPSHOT, afterTry, buildBankTable } from "@/core/bank-table";

const h = vi.hoisted(() => ({ snap: null as unknown }));
vi.mock("@/server/bank-table", () => ({ readBankSnapshot: async () => h.snap, readBankView: async () => ({ snapshot: h.snap, nowMs: 0 }) }));

import { TOOLS } from "@/server/mcp/tools";

const tool = TOOLS.find((t) => t.name === "get_bank_table")!;
const typed = { ...DEFAULT_BANK, sheets: { SY: "sy-sheet-id-xx!bank", JO: null }, words: { fresh: ["جديد"], running: [], done: ["تم"], ignore: [] }, wrongedLimit: 1.5, successLimit: 7.5, pixelFactor: 3, wrongedTimes: 2 };

describe("get_bank_table", () => {
  it("is read only and takes nothing", () => {
    expect(tool.readOnly).toBe(true);
    expect(tool.input.safeParse({}).success).toBe(true);
    expect(tool.input.safeParse({ x: 1 }).success).toBe(false);
  });
  it("returns the stored table's numbers, with no sheet link", async () => {
    h.snap = afterTry(EMPTY_SNAPSHOT, { table: buildBankTable([{ country: "SY", product: "AA", number: 1, status: "جديد" }], [], typed as never) }, "2026-12-14T06:00:00.000Z");
    const r = (await tool.run({}, {} as never)) as { structuredContent?: unknown; content?: { text: string }[] };
    const text = JSON.stringify(r);
    expect(text).toContain("can_go_up");
    expect(text).not.toMatch(/sy-sheet-id|docs\.google|http/i);
  });
  it("before the first build it says so and invents nothing", async () => {
    h.snap = EMPTY_SNAPSHOT;
    const text = JSON.stringify(await tool.run({}, {} as never));
    expect(text).toContain("ما انبنى لسا");
  });
});
