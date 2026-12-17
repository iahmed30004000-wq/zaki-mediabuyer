/** D360 · one «which orders count» filter for every reader: a cancelled copy leaves, a cancelled order with NO reason stays (a null must not drop it), an empty list filters nothing. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { leavesTheCount } from "@/core/order-count";

const state = vi.hoisted(() => ({ value: undefined as unknown, fail: false }));
vi.mock("@/server/settings", () => ({ getSetting: async () => { if (state.fail) throw new Error("db down"); return state.value; } }));

import { countedFilter, countedWhere } from "@/server/counted-orders";

/** the fragment evaluated by hand on a row — it must agree with the pure rule (`leavesTheCount`) on every row */
const evalOr = (w: ReturnType<typeof countedWhere>, o: { status: string; rejectionReason: string | null }): boolean => {
  const ors = ((w as { AND?: { OR: Record<string, unknown>[] }[] }).AND?.[0]?.OR ?? []) as Record<string, unknown>[];
  if (!ors.length) return true;
  return ors.some((c) => {
    if ("status" in c) return o.status !== (c.status as { not: string }).not;
    const r = c.rejectionReason as null | { notIn: string[] };
    return r === null ? o.rejectionReason === null : o.rejectionReason !== null && !r.notIn.includes(o.rejectionReason);
  });
};


describe("the shared filter", () => {
  it("is an OR (not cancelled · no reason · a reason not on the list), never a NOT over null", () => {
    const w = countedWhere(["DUPLICATE_ORDER"]);
    expect(w).toEqual({ AND: [{ OR: [{ status: { not: "canceled" } }, { rejectionReason: null }, { rejectionReason: { notIn: ["DUPLICATE_ORDER"] } }] }] });
    expect(JSON.stringify(w)).not.toContain('"NOT"');
  });
  it("an empty list filters nothing", () => {
    expect(countedWhere([])).toEqual({});
    expect(countedWhere(new Set())).toEqual({});
  });
});

describe("the fragment agrees with the pure rule on every kind of order", () => {
  const rows = [
    { status: "canceled", rejectionReason: "DUPLICATE_ORDER" },
    { status: "canceled", rejectionReason: null },
    { status: "canceled", rejectionReason: "NO_ANSWER" },
    { status: "confirmed", rejectionReason: "DUPLICATE_ORDER" },
    { status: "new", rejectionReason: null },
  ];
  it("a cancelled copy leaves; a cancelled order with no reason, another refusal and a live order stay", () => {
    for (const list of [["DUPLICATE_ORDER"], ["DUPLICATE_ORDER", "NO_ANSWER"], []]) {
      const w = countedWhere(list);
      for (const o of rows) expect(evalOr(w, o), `${o.status}/${o.rejectionReason} on [${list}]`).toBe(!leavesTheCount(o, new Set(list)));
    }
  });
});

describe("countedFilter reads the owner's list", () => {
  it("the stored list; the starting list when nothing is stored or it cannot be read; an empty list filters nothing", async () => {
    state.fail = false;
    state.value = ["NO_ANSWER"];
    expect(await countedFilter()).toEqual(countedWhere(["NO_ANSWER"]));
    state.value = undefined;
    expect(await countedFilter()).toEqual(countedWhere(["DUPLICATE_ORDER"]));
    state.value = [];
    expect(await countedFilter()).toEqual({});
    state.fail = true;
    expect(await countedFilter()).toEqual(countedWhere(["DUPLICATE_ORDER"]));
  });
});

describe("every reader that counts orders asks the filter", () => {
  const READERS = ["src/lib/ads-table.ts", "src/server/group-plan.ts", "src/jobs/night-round.ts", "src/jobs/scale-run.ts", "src/server/video-verdict-plan.ts", "src/server/creative-performance.ts", "src/jobs/studio-performance.ts", "src/jobs/truth.ts", "src/lib/today-view.ts", "src/lib/launch-view.ts", "src/lib/source.ts", "src/server/command-snapshot.ts", "src/agents/analyst.ts"];
  for (const f of READERS) it(f, () => expect(readFileSync(f, "utf8")).toMatch(/attributedOrder\.[a-zA-Z]+\([^;]*\.\.\.(\(await countedFilter\(\)\)|counted)/s));
});
