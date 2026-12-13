/**
 * Step 7 · D266 (the Coordinator's 21:40 order): the bar is built from the permissions themselves. Not one link of the bar, the sidebar or «المزيد» may lead a role to «مش من صلاحياتك»
 * or to a redirect; and a role that may open a place's address is given the place (the viewer reads «النتائج»).
 */
import { describe, expect, it } from "vitest";
import { ROLES, ROLE_START, canOpenPath } from "@/core/roles";
import { barFor } from "@/lib/nav";
import { resultLinkFor } from "@/core/tasks-view";

describe("the bar follows the permissions", () => {
  for (const role of ROLES) {
    it(`${role}: every place of the bar and of «المزيد» opens`, () => {
      const bar = barFor(role);
      for (const p of [...bar.places, ...bar.more]) expect(canOpenPath(role, p.href), `${role} → ${p.href}`).toBe(true);
    });
  }
  it("the member is not given «النتائج» (it may not read it) and reaches its own board from «⋯»: «مهامي» → /tasks/team, never the list of the work", () => {
    expect(barFor("MEMBER").places.map((p) => p.key)).toEqual([]);
    const more = barFor("MEMBER").more;
    expect(more.map((p) => [p.key, p.label, p.href])).toEqual([["tasks", "مهامي", "/tasks/team"]]);
  });
  it("the others keep the place's own name and address", () => {
    for (const r of ["OWNER", "MANAGER", "ADS_MANAGER", "OPS_MANAGER", "TEAM_LEAD", "ANALYST"] as const) expect(barFor(r).more.find((p) => p.key === "tasks"), r).toMatchObject({ label: "المهام", href: "/tasks" });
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
  it("«النتائج» is in the bar of exactly the roles that hold work.view and a place to read it", () => {
    const has = (r: (typeof ROLES)[number]) => barFor(r).places.some((p) => p.key === "results");
    for (const r of ["OWNER", "MANAGER", "ADS_MANAGER", "OPS_MANAGER", "TEAM_LEAD", "ANALYST", "VIEWER"] as const) expect(has(r), r).toBe(true);
    expect(has("MEMBER")).toBe(false);
  });
  it("what a viewer's results lead to is readable: a job's own pages are not its to open, so the board's links go to the result", () => {
    expect(canOpenPath("VIEWER", "/tasks/some-job")).toBe(false);
    expect(canOpenPath("VIEWER", "/tasks/some-job/runs/r1")).toBe(false);
    expect(canOpenPath("VIEWER", "/tasks/results/run%3Ar1")).toBe(true);
    expect(resultLinkFor("VIEWER", "some-job", "r1")).toBe("/tasks/results/run%3Ar1");
    expect(resultLinkFor("VIEWER", "some-job", null)).toBe("/tasks/results?v=list&job=some-job");
    expect(resultLinkFor("OWNER", "some-job", "r1")).toBe("/tasks/some-job/runs/r1");
    expect(resultLinkFor(null, "some-job", "r1")).toBe("/tasks/some-job/runs/r1");
    expect(canOpenPath("VIEWER", "/tasks/all")).toBe(false);
  });
  it("the member lands on the team board, the only page it may open", () => {
    expect(canOpenPath("MEMBER", "/tasks/team")).toBe(true);
    expect(ROLE_START.MEMBER).toBe("/tasks/team");
  });
});
