/** D203 · what the person reads when a test push is refused, the project check, and the test's answer naming the phones Firebase no longer knows. */
import { describe, expect, it } from "vitest";
import { isDeadDevice, projectProblem, pushAdvice } from "@/core/push-advice";

describe("pushAdvice", () => {
  it("UNREGISTERED says what happened and the thing to do, in Arabic", () => {
    expect(pushAdvice("unregistered")).toContain("«شيل» الجهاز");
    expect(pushAdvice("unregistered")).toContain("فعّل الإشعارات من جديد");
  });
  it("every word FCM gives has its own sentence; an unknown one gets the general line", () => {
    for (const w of ["unregistered", "bad_token", "sender_mismatch", "auth_unavailable", "bad_key", "auth_expired", "quota", "unavailable", "unreachable", "bad_request"]) expect(pushAdvice(w)).toMatch(/[ء-ي]/);
    expect(pushAdvice("weird")).toContain("شيل");
    expect(pushAdvice(undefined)).toContain("شيل");
  });
  it("only a registration that is gone counts as a dead device (the page may re-register it)", () => {
    expect(["unregistered", "bad_token", "sender_mismatch"].every(isDeadDevice)).toBe(true);
    expect(["quota", "unavailable", "bad_key", "auth_expired", "bad_request", undefined].some(isDeadDevice)).toBe(false);
  });
});

describe("projectProblem", () => {
  it("the same project, a missing one: nothing to say; two projects: says both", () => {
    expect(projectProblem({ FIREBASE_PROJECT_ID: "p1" }, "p1")).toBeNull();
    expect(projectProblem({}, "p1")).toBeNull();
    expect(projectProblem({ FIREBASE_PROJECT_ID: "p1" }, undefined)).toBeNull();
    const t = projectProblem({ FIREBASE_PROJECT_ID: "p1" }, "p2");
    expect(t).toContain("p1");
    expect(t).toContain("p2");
  });
});
