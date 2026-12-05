/**
 * D211 — the office's whole load is kept 4 s, and a write of this process drops it at once (the write epoch is in its key).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ db: {} }));

import { OFFICE_MEMO_MS, officeKey } from "@/server/office-bundle";
import { noteWrite, resetReadCache, writeEpoch } from "@/server/read-cache";
import { memo } from "@/server/memo";

const owner = { id: "u1", role: "owner" as never, demo: false };
const staff = { id: "u2", role: "staff" as never, demo: false };

describe("the key of the kept office", () => {
  it("is 4 seconds", () => expect(OFFICE_MEMO_MS).toBe(4000));
  it("is one per person (his role decides what he sees) and per country", () => {
    expect(officeKey(owner, "SY", 0)).not.toBe(officeKey(staff, "SY", 0));
    expect(officeKey(owner, "SY", 0)).not.toBe(officeKey(owner, "JO", 0));
    expect(officeKey(owner, "SY", 0)).toBe(officeKey({ ...owner }, "SY", 0));
    expect(officeKey(null, "SY", 0)).toContain("none");
  });
  it("any write of this process changes it: the next load reads again; a read does not", () => {
    resetReadCache();
    const e = writeEpoch();
    noteWrite("findMany", []);
    expect(writeEpoch()).toBe(e);
    noteWrite("update", { id: "x" });
    expect(writeEpoch()).toBe(e + 1);
    expect(officeKey(owner, "SY", e)).not.toBe(officeKey(owner, "SY", writeEpoch()));
  });
  it("with the memory on, the same key reads once; a new epoch reads again; after 4 s it reads again", async () => {
    let n = 0;
    let t = 1000;
    const read = async () => ++n;
    const k = (e: number) => officeKey(owner, "SY", e);
    expect(await memo(k(5), OFFICE_MEMO_MS, read, () => t, true)).toBe(1);
    expect(await memo(k(5), OFFICE_MEMO_MS, read, () => t + 3000, true)).toBe(1);
    expect(await memo(k(6), OFFICE_MEMO_MS, read, () => t + 3000, true)).toBe(2);
    expect(await memo(k(5), OFFICE_MEMO_MS, read, () => t + 4001, true)).toBe(3);
  });
});
