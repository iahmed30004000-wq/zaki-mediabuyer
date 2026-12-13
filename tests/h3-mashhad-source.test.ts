/**
 * v7 · H3 (D264) — «المشهد» as a source on the «الربط» page: an address and a read-only key the owner types (the repo holds neither), one readiness line from the registration job's last real run,
 * and the words that say its door is not there yet. The line of a run that only said «skipped» is not a real call (as for every source).
 */
import { describe, expect, it } from "vitest";
import { ROWS, SYSTEM_WORDS, fieldOf, isSecretField, rowOf } from "@/core/connections";
import { ROW_JOBS } from "@/core/connection-status";
import { INTEGRATIONS, integrationOf } from "@/core/readiness";
import { OPTIONAL, systemsOf } from "@/core/connections-list";

describe("«المشهد» on the «الربط» page", () => {
  it("is an internal read-only link: a typed address and a sealed key; nothing real in the repo", () => {
    const r = rowOf("mashhad")!;
    expect(r.kind).toBe("internal");
    expect(r.testable).toBe(false);
    expect(r.fields.map((f) => f.name)).toEqual(["MASHHAD_BASE_URL", "MASHHAD_API_TOKEN"]);
    expect(fieldOf("MASHHAD_BASE_URL")!.kind).toBe("url");
    expect(isSecretField(fieldOf("MASHHAD_API_TOKEN")!)).toBe(true);
    expect(fieldOf("MASHHAD_BASE_URL")!.example).toMatch(/example\.com/);
    expect(r.note).toContain("لسا مش موجود");
  });
  it("has its words, a place among the optional systems, and its one readiness line fed by the registration job", () => {
    expect(SYSTEM_WORDS.mashhad!.steps.length).toBeGreaterThan(0);
    expect(OPTIONAL).toContain("mashhad");
    expect(ROW_JOBS.mashhad).toEqual(["video.pull"]);
    const i = integrationOf("mashhad");
    expect(i).toMatchObject({ writes: false, jobs: ["video.pull"], needs: [["MASHHAD_BASE_URL"], ["MASHHAD_API_TOKEN"]] });
    expect(i.why).toContain("لسا ما انبنوا");
  });
  it("every row of the page is still a system with words; a read-only link never writes", () => {
    for (const r of systemsOf(ROWS.map((x) => ({ ...x, linked: false, status: null })))) expect(SYSTEM_WORDS[r.key], r.key).toBeTruthy();
    expect(INTEGRATIONS.find((x) => x.key === "mashhad")!.writes).toBe(false);
  });
});
