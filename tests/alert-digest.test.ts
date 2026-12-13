/**
 * T4 · D137 — the quiet way to say «فاتت» (src/core/alert-digest.ts): a draft is not watched, an unconnected agent is told about once, «no log» is not «failed»,
 * and what is left goes out as ONE digest at most an hour. Pure parts here; the wiring (watchdog + sender) is in tests/alert-digest-wiring.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DIGEST_EVERY_MS, agentLink, buildDigest, digestDue, isDraftGraph, jobNameOf, jobStanding, planDigest, unlinkedNotice } from "@/core/alert-digest";
import { dayLine, type LineJob } from "@/core/timeline";
import { watchPlan, type WatchJob, type WatchSnapshot } from "@/core/watch-plan";

const node = (id: string, label: string, type = "step") => ({ id, type, label });
const draft = { nodes: [node("t", "بداية", "trigger"), node("a", "ناقص: مين بيحكي مع الزبون"), node("b", "ناقص: وين الرقم")] };

describe("a draft: every step is «ناقص»", () => {
  it("is a draft only when it has steps and all of them are incomplete", () => {
    expect(isDraftGraph(draft)).toBe(true);
    expect(isDraftGraph({ nodes: [...draft.nodes, node("c", "اقرا: الصرف")] })).toBe(false);
    expect(isDraftGraph({ nodes: [node("t", "بداية", "trigger")] })).toBe(false);
    expect(isDraftGraph(null)).toBe(false);
    expect(isDraftGraph({ nodes: [] })).toBe(false);
  });
  it("wins over «unlinked»: a draft has nobody to blame yet", () => {
    expect(jobStanding({ graph: draft, agentLinked: false })).toBe("draft");
    expect(jobStanding({ graph: { nodes: [node("a", "اقرا: x")] }, agentLinked: false })).toBe("unlinked");
    expect(jobStanding({ graph: { nodes: [node("a", "اقرا: x")] } })).toBe("normal");
  });
});

describe("is an agent connected?", () => {
  it("no token → no; a token nobody ever used → no; a token that was used → yes; a run it wrote itself → yes whatever", () => {
    expect(agentLink({ hasToken: false, lastSeenAt: null, loggedRuns: 0 })).toEqual({ linked: false, why: "no_token" });
    expect(agentLink({ hasToken: true, lastSeenAt: null, loggedRuns: 0 })).toEqual({ linked: false, why: "never_heard" });
    expect(agentLink({ hasToken: true, lastSeenAt: new Date(), loggedRuns: 0 })).toEqual({ linked: true });
    expect(agentLink({ hasToken: false, lastSeenAt: null, loggedRuns: 3 })).toEqual({ linked: true });
  });
  it("the one notice about an agent is keyed by the agent, in simple words, with the way to fix it", () => {
    const n = unlinkedNotice({ key: "muse", name: "ميوز" }, "no_token", 24);
    expect(n).toMatchObject({ kind: "agent.unlinked", key: "agent.unlinked:muse", urgency: "orange", href: "/settings/connections" });
    expect(n.title).toBe("ميوز مش مربوط");
    expect(n.body).toContain("24 مهمة");
    expect(n.body).not.toMatch(/token|webhook|cron/i);
    expect(unlinkedNotice({ key: "muse", name: "ميوز" }, "never_heard", 0).key).toBe(n.key);
  });
});

const T = new Date("2026-11-22T10:00:00Z");
const job = (key: string, over: Partial<WatchJob> = {}): WatchJob => ({ key, kind: "recurring", schedule: "0 12 * * *", runsAt: null, endsAt: null, graceMin: 15, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "self", maxRunMin: 90, createdAt: new Date("2026-11-01T00:00:00Z"), scheduleChangedAt: null, assigneeKey: "claude", ...over });
const snap = (jobs: WatchJob[], extra: Partial<WatchSnapshot> = {}): WatchSnapshot => ({ jobs, runs: [], handoffs: [], approvals: [], since: new Date("2026-11-01T00:00:00Z"), ...extra });
const now = new Date("2026-11-22T10:00:00Z"); // 13:00 Amman: the 12:00 slot (09:00Z) is past its grace

describe("the watch plan", () => {
  it("a normal job whose slot passed is «miss»; a draft is not watched at all", () => {
    expect(watchPlan(snap([job("a")]), now).map((x) => x.type)).toEqual(["miss"]);
    expect(watchPlan(snap([job("a", { draft: true })]), now)).toEqual([]);
  });
  it("24 jobs of an unconnected agent are ONE «unlinked» (and no «miss» for any of them); told once, never again", () => {
    const jobs = Array.from({ length: 24 }, (_, i) => job(`m${i}`, { assigneeKey: "muse", agentLinked: false }));
    expect(watchPlan(snap(jobs), now)).toEqual([{ type: "unlinked", agentKey: "muse", jobs: 24 }]);
    expect(watchPlan(snap(jobs, { toldUnlinked: ["muse"] }), now)).toEqual([]);
  });
  it("a draft of an unconnected agent does not count in its jobs; a connected agent's jobs still miss", () => {
    const plan = watchPlan(snap([job("d", { assigneeKey: "muse", agentLinked: false, draft: true }), job("m1", { assigneeKey: "muse", agentLinked: false }), job("c1")]), now);
    expect(plan).toEqual([{ type: "miss", jobKey: "c1", slot: "2026-11-22T09:00:00.000Z" }, { type: "unlinked", agentKey: "muse", jobs: 1 }]);
  });
});

describe("the digest", () => {
  const miss = (name: string, key: string, hh = "14:00") => ({ kind: "run.missed", href: `/tasks/${key}`, title: `${name} فاتت ${hh}` });
  it("counts «no log» and «failed» apart, by JOB — one job that missed three slots is one", () => {
    const d = buildDigest([miss("جولة الليل", "night"), miss("جولة الليل", "night", "15:00"), miss("تقرير الصبح", "morning"), { kind: "run.failed", href: "/tasks/x", title: "سحب الطلبات فشلت" }, { kind: "run.lost", href: "/tasks/y", title: "الكاش انقطعت" }]);
    expect(d).toMatchObject({ noLog: 2, failed: 2 });
    expect(d.title).toBe("2 ما وصل تسجيلها · 2 فشلوا");
    expect(d.body).toContain("جولة الليل (2 مرات)");
    expect(d.body).toContain("تقرير الصبح");
    expect(d.body).toContain("فشلت: سحب الطلبات، الكاش");
  });
  it("is short: the title is 45 characters at most and the body 200, and many names collapse into «و N غيرها»", () => {
    const many = Array.from({ length: 35 }, (_, i) => miss(`مهمة طويلة رقم ${i}`, `k${i}`));
    const d = buildDigest(many);
    expect(d.title).toBe("35 ما وصل تسجيلها");
    expect(d.title.length).toBeLessThanOrEqual(45);
    expect(d.body.length).toBeLessThanOrEqual(200);
    expect(d.body).toContain("و31 غيرها");
  });
  it("takes the job's name out of the title, whatever the verb or the hour", () => {
    expect(jobNameOf("جولة الليل فاتت 14:00")).toBe("جولة الليل");
    expect(jobNameOf("جولة الليل فشلت")).toBe("جولة الليل");
    expect(jobNameOf("اسم بلا فعل")).toBe("اسم بلا فعل");
  });
  it("is due at once the first time, then only after an hour", () => {
    expect(digestDue(null, T)).toBe(true);
    expect(digestDue(new Date(T.getTime() - DIGEST_EVERY_MS + 1), T)).toBe(false);
    expect(digestDue(new Date(T.getTime() - DIGEST_EVERY_MS), T)).toBe(true);
  });
  const r = (id: string, kind: string) => ({ id, kind, href: `/tasks/${id}`, title: `${id} فاتت` });
  it("planDigest: other kinds go on as they are; within the hour the digestible ones wait; one alone is sent as itself", () => {
    const rows = [r("a", "run.missed"), r("b", "run.missed"), r("c", "run.failed"), r("s", "stock.red")];
    expect(planDigest(rows, null, T).digest.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(planDigest(rows, null, T).plain.map((x) => x.id)).toEqual(["s"]);
    const soon = planDigest(rows, new Date(T.getTime() - 60_000), T);
    expect(soon.digest).toEqual([]);
    expect(soon.wait.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(soon.plain.map((x) => x.id)).toEqual(["s"]);
    const one = planDigest([r("a", "run.missed")], null, T);
    expect(one.single?.id).toBe("a");
    expect(one.digest).toEqual([]);
  });
});

describe("the day line (the screens)", () => {
  const lj = (muted?: boolean): LineJob => ({ key: "a", name: "مهمة", schedule: "0 10 * * *", enabled: true, graceMin: 15, since: "2026-11-01T00:00:00Z", ...(muted ? { muted } : {}) });
  const bounds = { from: new Date("2026-11-22T03:00:00Z"), to: new Date("2026-11-23T03:00:00Z") };
  it("ONE VERDICT (v7 · 1-A): a slot with no row of the clock is never «فات» by itself — it reads neutral and says why; a draft's or an unconnected agent's says so too, never blank", () => {
    expect(dayLine([lj()], [], bounds, now).counts).toMatchObject({ missed: 0, unjudged: 1 });
    expect(dayLine([lj()], [], bounds, now).dots[0]).toMatchObject({ state: "unjudged", reason: "الساعة لسا ما حكمت" });
    expect(dayLine([{ ...lj(true), mutedWhy: "draft" }], [], bounds, now).dots).toEqual([expect.objectContaining({ state: "unjudged", reason: "لسا مسوّدة" })]);
    expect(dayLine([{ ...lj(true), mutedWhy: "unlinked" }], [], bounds, now).dots).toEqual([expect.objectContaining({ state: "unjudged", reason: "الوكيل مش مربوط" })]);
  });
});
