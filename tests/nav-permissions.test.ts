/**
 * Step 7 · D266 (the Coordinator's 21:40 order): the bar is built from the permissions themselves. Not one link of the bar, the sidebar or «المزيد» may lead a role to «مش من صلاحياتك»
 * or to a redirect; and a role that may open a place's address is given the place (the viewer reads «النتائج»).
 */
import { describe, expect, it } from "vitest";
import { ROLES, canOpenPath } from "@/core/roles";
import { barFor } from "@/lib/nav";

describe("the bar follows the permissions", () => {
  for (const role of ROLES) {
    it(`${role}: every place of the bar and of «المزيد» opens`, () => {
      const bar = barFor(role);
      for (const p of [...bar.places, ...bar.more]) expect(canOpenPath(role, p.href), `${role} → ${p.href}`).toBe(true);
    });
  }
  it("the member is given neither «النتائج» nor «المهام» (it may not read them): only what it can open", () => {
    expect(barFor("MEMBER").places.map((p) => p.key)).toEqual([]);
    expect(barFor("MEMBER").more.map((p) => p.key)).toEqual([]);
  });
  it("the viewer reads «النتائج»: in its bar, after nothing it cannot open", () => {
    const v = barFor("VIEWER");
    expect(v.places.map((p) => p.key)).toEqual(["results", "ads", "numbers"]);
    expect(v.more).toEqual([]);
    expect(canOpenPath("VIEWER", "/tasks/results")).toBe(true);
    expect(canOpenPath("VIEWER", "/dashboard")).toBe(true);
    // read only: the viewer still has no task list, no team board, no new job
    for (const p of ["/tasks", "/tasks/day", "/tasks/all", "/tasks/team", "/tasks/new", "/office", "/rules", "/inbox"]) expect(canOpenPath("VIEWER", p), p).toBe(false);
  });
  it("a role without work.view never gets «النتائج»", () => {
    for (const role of ROLES) if (!canOpenPath(role, "/tasks/results")) expect(barFor(role).places.map((p) => p.key)).not.toContain("results");
  });
});
