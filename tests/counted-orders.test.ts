/** D360 · one «which orders count» filter for every reader: a cancelled copy leaves, a cancelled order with NO reason stays (a null must not drop it), an empty list filters nothing. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countedWhere } from "@/server/counted-orders";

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

describe("every reader that counts orders asks the filter", () => {
  const READERS = ["src/lib/ads-table.ts", "src/server/group-plan.ts", "src/jobs/night-round.ts", "src/jobs/scale-run.ts", "src/server/video-verdict-plan.ts", "src/server/creative-performance.ts", "src/jobs/studio-performance.ts", "src/jobs/truth.ts", "src/lib/today-view.ts", "src/lib/launch-view.ts", "src/lib/source.ts", "src/server/command-snapshot.ts"];
  for (const f of READERS) it(f, () => expect(readFileSync(f, "utf8")).toMatch(/countedFilter\(\)|\.\.\.counted/));
});
