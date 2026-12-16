/** B9 · the switch that turns every sheet read and write off: off by default, one sentence, and the callers all ask it before they touch a sheet. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ off: undefined as unknown, saved: [] as [string, unknown][], owner: true }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "sheets.off" ? h.off : null), setSetting: async (k: string, v: unknown) => (h.saved.push([k, v]), 2) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: false };
  },
}));

import { SHEETS_OFF_WORDS, sheetsOff } from "@/server/sheets-switch";
import { POST } from "@/app/api/settings/[key]/route";

beforeEach(() => Object.assign(h, { off: undefined, saved: [], owner: true }));

describe("the switch", () => {
  it("is off by default (the sheets work as they always did) and on only for an explicit true", async () => {
    expect(await sheetsOff()).toBe(false);
    for (const v of [null, false, 0, "true", 1, {}]) {
      h.off = v;
      expect(await sheetsOff(), String(v)).toBe(false);
    }
    h.off = true;
    expect(await sheetsOff()).toBe(true);
    expect(SHEETS_OFF_WORDS).toMatch(/مطفية/);
  });
  it("is a declared setting whose starting value is «not switched off»", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/server/settings.ts", "utf8")).toMatch(/"sheets\.off": false as boolean/);
  });
});

describe("the door", () => {
  const send = async (value: unknown) => {
    const r = await POST(new Request("http://x/api/settings/sheets.off", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key: "sheets.off" }) });
    return { status: r.status, body: (await r.json()) as { ok?: boolean } };
  };
  it("the owner switches it on and off; only a true or false is taken", async () => {
    expect((await send(true)).body.ok).toBe(true);
    expect((await send(false)).body.ok).toBe(true);
    expect(h.saved).toEqual([["sheets.off", true], ["sheets.off", false]]);
    for (const v of ["yes", 1, null, {}]) expect((await send(v)).status).toBe(400);
  });
  it("only the owner", async () => {
    h.owner = false;
    expect((await send(true)).status).toBe(403);
    expect(h.saved).toEqual([]);
  });
});

describe("every place that touches a sheet asks first", () => {
  it("the three callers of the sheets adapter all ask the switch before their read or write", async () => {
    const { readFileSync } = await import("node:fs");
    for (const [file, calls] of [["src/server/bank-table.ts", 1], ["src/server/work-log.ts", 1], ["src/server/piece-adapters.ts", 2]] as const) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toContain('from "./sheets-switch"');
      expect(src.match(/await sheetsOff\(\)/g)?.length, file).toBe(calls);
    }
  });
  it("no other file reaches the sheets adapter", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && p !== "src/adapters/sheets.ts" && /adapters\/sheets"|sheets\.googleapis\.com/.test(readFileSync(p, "utf8"))) users.push(p);
      }
    };
    walk("src");
    expect(users.sort()).toEqual(["src/server/bank-table.ts", "src/server/piece-adapters.ts", "src/server/work-log.ts"]);
  });
});
