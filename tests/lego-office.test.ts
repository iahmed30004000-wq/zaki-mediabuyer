/**
 * LEGO · L5 — the office as the site sees it: a desk says only what was seen (a run's node state, an approval, a request somebody took, a call at the door, a reach an agent reported). Never a guess.
 */
import { describe, expect, it } from "vitest";
import { BIG_OFFICE, buildOffice, presentLine, searchDesks, toneOfKey, type OfficeActor, type OfficeInput } from "@/core/office";
import type { WfGraph } from "@/core/workflow";

const NOW = new Date("2026-11-30T10:00:00Z");
const min = (m: number) => new Date(NOW.getTime() - m * 60_000);
const actor = (key: string, over: Partial<OfficeActor> = {}): OfficeActor => ({ key, name: key, kind: "agent", team: null, active: true, thinks: true, preset: null, lastSeenAt: min(2), deskOrder: null, ...over });
const graph: WfGraph = {
  nodes: [
    { id: "start", type: "trigger", label: "t" },
    { id: "s1", type: "step", label: "اقرا الطلبات من نظام الطلبات", piece: "read", slots: { what: "الطلبات", sys: "orders" }, assignee: "gemini", executor: "agent" },
    { id: "s2", type: "approval", label: "استنّى موافقتي على النشر", piece: "approve", slots: { text: "النشر" }, otherwise: "وقّف", executor: "person", assignee: "owner" },
    { id: "s3", type: "step", label: "اقرا: الأرقام" },
  ],
  edges: [],
};
const base = (over: Partial<OfficeInput> = {}): OfficeInput => ({ now: NOW, actors: [], systems: { orders: "نظام الطلبات", sheets: "الشيت" }, reach: [], runs: [], jobs: [{ id: "j1", key: "daily", name: "الفحص اليومي", assigneeKey: "claude", graph }], approvals: [], requests: [], taskAssignees: [], ...over });
const desk = (v: ReturnType<typeof buildOffice>, key: string) => v.rooms.flatMap((r) => r.desks).find((d) => d.key === key)!;

describe("a desk says what the site saw", () => {
  it("an agent that spoke a minute ago and has nothing is «جاهز»; one that did not speak for an hour says how long; one never seen says so — never «شغّال» without a run", () => {
    const v = buildOffice(base({ actors: [actor("claude", { lastSeenAt: min(1) }), actor("grok", { lastSeenAt: min(60) }), actor("kimi", { lastSeenAt: null })] }));
    expect(desk(v, "claude")).toMatchObject({ state: "ready", line: "جاهز", silent: false });
    expect(desk(v, "grok")).toMatchObject({ state: "ready", silent: true });
    expect(desk(v, "grok").line).toBe("ساكت من ساعة");
    expect(desk(v, "kimi")).toMatchObject({ state: "ready", line: "ما ظهر لسا", silent: true });
    expect(v.counters).toEqual({ working: 0, waiting: 0, cut: 0 });
  });

  it("a running step is the desk's work, in the owner's words: «عم يقرا الطلبات من نظام الطلبات», with the icon of its piece and its task", () => {
    const runs = [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" } } }];
    const v = buildOffice(base({ actors: [actor("gemini"), actor("claude")], runs }));
    expect(desk(v, "gemini")).toMatchObject({ state: "working", line: "عم يقرا الطلبات من نظام الطلبات", work: { jobKey: "daily", jobName: "الفحص اليومي", nodeId: "s1", icon: "BookOpen" } });
    expect(desk(v, "claude").state).toBe("ready");
    expect(v.counters.working).toBe(1);
  });

  it("a run that is going with no step marked is its carrier at work: the site saw the run, not the step", () => {
    const v = buildOffice(base({ actors: [actor("claude")], runs: [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: {} }] }));
    expect(desk(v, "claude")).toMatchObject({ state: "working", line: "عم ينفّذ: الفحص اليومي", work: { nodeId: null } });
  });

  it("a gate that waits for the owner is «ناطر موافقتك» (it beats working); an approval the site holds for a job lands on whoever carries the job", () => {
    const runs = [{ id: "r1", workflowId: "j1", status: "waiting", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" }, s2: { status: "approval" as const, at: "x" } } }];
    const v = buildOffice(base({ actors: [actor("gemini"), actor("owner", { kind: "person" }), actor("claude")], runs, approvals: [{ id: "a1", title: "رفع الميزانية", workflowKey: "daily" }, { id: "a2", title: "بلا مهمة", workflowKey: null }] }));
    expect(desk(v, "owner")).toMatchObject({ state: "waiting", line: "ناطر موافقتك", kind: "owner" });
    expect(desk(v, "gemini").state).toBe("working");
    expect(desk(v, "claude")).toMatchObject({ state: "waiting", line: "ناطر موافقتك", work: { sentence: "رفع الميزانية" } });
    expect(v.counters.waiting).toBe(2);
    expect(v.deciding).toBe(2);
  });

  it("a request somebody took is his work; a request nobody took waits in his queue (and only his)", () => {
    const requests = [
      { assignee: "hermes", status: "claimed", claimedBy: "hermes", workflowKey: "daily", title: "هوكات للمنتج" },
      { assignee: "claude", status: "open", claimedBy: null, workflowKey: "daily", title: "x" },
      { assignee: "claude", status: "open", claimedBy: null, workflowKey: "daily", title: "y" },
    ];
    const v = buildOffice(base({ actors: [actor("hermes"), actor("claude"), actor("muse")], requests }));
    expect(desk(v, "hermes")).toMatchObject({ state: "working", line: "عم ينفّذ: هوكات للمنتج" });
    expect(desk(v, "claude")).toMatchObject({ state: "ready", queued: 2, line: "جاهز — عنده 2 بالانتظار" });
    expect(desk(v, "muse").queued).toBe(0);
  });

  it("a reach that is cut: an idle desk is «مقطوع عن …» (the red plug, the character cut); a working desk keeps working and shows the plug; the fix is what the agent said", () => {
    const reach = [{ actorKey: "gemini", system: "sheets", state: "cut", note: "الجلسة انتهت", checkedAt: min(5) }, { actorKey: "gemini", system: "orders", state: "ok", note: null, checkedAt: min(5) }, { actorKey: "claude", system: "sheets", state: "cut", note: null, checkedAt: null }];
    const runs = [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" } } }];
    const v = buildOffice(base({ actors: [actor("gemini"), actor("claude")], reach, runs }));
    expect(desk(v, "gemini")).toMatchObject({ state: "working", cut: true });
    expect(desk(v, "gemini").cutFrom).toEqual([{ system: "sheets", name: "الشيت", note: "الجلسة انتهت", checkedAt: min(5).toISOString() }]);
    expect(desk(v, "claude")).toMatchObject({ state: "cut", line: "مقطوع عن الشيت", cut: true });
    expect(v.counters.cut).toBe(2);
    // «limited» is not cut
    const lim = buildOffice(base({ actors: [actor("gemini")], reach: [{ actorKey: "gemini", system: "sheets", state: "limited", note: null, checkedAt: null }] }));
    expect(desk(lim, "gemini")).toMatchObject({ cut: false, state: "ready" });
  });

  it("the sheet's facts: everything he reported about the systems, and the jobs that are his (a carried job goes to its carrier: claude takes the old ones)", () => {
    const reach = [{ actorKey: "gemini", system: "sheets", state: "cut", note: "الجلسة انتهت", checkedAt: min(5) }, { actorKey: "gemini", system: "orders", state: "ok", note: null, checkedAt: min(1) }];
    const carried = [{ key: "a", name: "مهمة أ", assigneeKey: "gemini" }, { key: "b", name: "مهمة ب", assigneeKey: null }, { key: "c", name: "مهمة ج", assigneeKey: "claude" }];
    const v = buildOffice(base({ actors: [actor("gemini"), actor("claude")], reach, carried }));
    expect(desk(v, "gemini").reach.map((r) => `${r.name}:${r.state}`)).toEqual(["الشيت:cut", "نظام الطلبات:ok"]);
    expect(desk(v, "gemini").carries).toEqual([{ key: "a", name: "مهمة أ" }]);
    expect(desk(v, "claude").carries.map((j) => j.key)).toEqual(["b", "c"]);
  });

  it("a piece whose doer cannot reach its system says so on the desk: the system, and what he said about it", () => {
    const reach = [{ actorKey: "gemini", system: "orders", state: "cut", note: "الجلسة انتهت", checkedAt: min(5) }];
    const runs = [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" } } }];
    const v = buildOffice(base({ actors: [actor("gemini")], reach, runs }));
    expect(desk(v, "gemini").work).toMatchObject({ system: "orders", blocked: { system: "orders", name: "نظام الطلبات", note: "الجلسة انتهت" } });
    // a cut link to a system the piece is not on does not block it
    const other = buildOffice(base({ actors: [actor("gemini")], reach: [{ actorKey: "gemini", system: "sheets", state: "cut", note: null, checkedAt: null }], runs }));
    expect(desk(other, "gemini").work).toMatchObject({ system: "orders", blocked: null });
  });

  it("an inactive actor is an empty chair: «موقوف», whatever else the rows say", () => {
    const v = buildOffice(base({ actors: [actor("gemini", { active: false })], runs: [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" } } }] }));
    expect(desk(v, "gemini")).toMatchObject({ state: "off", line: "موقوف", inactive: true, work: null });
    expect(v.counters.working).toBe(0);
  });

  it("a person: what is on his board, never a claim that he is «جاهز» (the site does not see him)", () => {
    const v = buildOffice(base({ actors: [actor("sara", { kind: "person", team: "confirm", lastSeenAt: null }), actor("omar", { kind: "person", team: "confirm" })], taskAssignees: ["sara", "sara", "sara", "omar", null] }));
    expect(desk(v, "sara")).toMatchObject({ state: "ready", line: "عنده 3 مهام", tasks: 3 });
    expect(desk(v, "omar").line).toBe("عنده مهمة وحدة");
    expect(buildOffice(base({ actors: [actor("lina", { kind: "person" })] })).rooms[0]!.desks[0]!.line).toBe("ما عنده شي هلق");
  });

  it("an empty office has no rooms and no invented desks", () => {
    const v = buildOffice(base());
    expect(v.rooms).toEqual([]);
    expect(v.total).toBe(0);
    expect(v.counters).toEqual({ working: 0, waiting: 0, cut: 0 });
  });
});

describe("the rooms", () => {
  it("agents in one room two to a row; one room per team of the directory, three to a row; people with no team in «الفريق»; an unknown team keeps its own room", () => {
    const v = buildOffice(base({ actors: [actor("claude"), actor("sara", { kind: "person", team: "confirm" }), actor("omar", { kind: "person", team: "ads" }), actor("lina", { kind: "person" }), actor("zed", { kind: "person", team: "newteam" })] }));
    expect(v.rooms.map((r) => r.name)).toEqual(["الوكلاء", "الإعلانات", "التأكيد", "بلا فريق", "الفريق"]);
    expect(v.rooms.map((r) => r.columns)).toEqual([2, 3, 3, 3, 3]);
    expect(v.rooms[0]).toMatchObject({ key: "agents", kind: "agents" });
    expect(v.total).toBe(5);
  });

  it("the order of desks is the owner's (deskOrder) and then by name; the same key is always the same colour", () => {
    const v = buildOffice(base({ actors: [actor("b", { name: "ب", deskOrder: 2 }), actor("a", { name: "أ", deskOrder: 1 }), actor("c", { name: "ج" })] }));
    expect(v.rooms[0]!.desks.map((d) => d.key)).toEqual(["a", "b", "c"]);
    expect(toneOfKey("claude")).toBe(toneOfKey("claude"));
    expect(toneOfKey("claude")).toBeGreaterThanOrEqual(1);
    expect(toneOfKey("claude")).toBeLessThanOrEqual(6);
  });

  it("a big office (more than 12 desks): the silent ones go to the end of their room, an inactive one last of all; a small one keeps the order", () => {
    const many = Array.from({ length: BIG_OFFICE + 1 }, (_, i) => actor(`ag${String(i).padStart(2, "0")}`, { name: `وكيل ${String(i).padStart(2, "0")}`, lastSeenAt: i === 0 ? min(300) : min(1) }));
    many[1] = { ...many[1]!, active: false };
    const v = buildOffice(base({ actors: many }));
    expect(v.big).toBe(true);
    const keys = v.rooms[0]!.desks.map((d) => d.key);
    expect(keys[0]).toBe("ag02");
    expect(keys.slice(-2)).toEqual(["ag00", "ag01"]);
    const small = buildOffice(base({ actors: many.slice(0, 3) }));
    expect(small.big).toBe(false);
    // a small office keeps its order (the silent one stays where it is); an empty chair (inactive) is always last
    expect(small.rooms[0]!.desks.map((d) => d.key)).toEqual(["ag00", "ag02", "ag01"]);
  });

  it("the search finds a desk by his name, or by a word of what he is doing", () => {
    const runs = [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" as const, at: "x" } } }];
    const v = buildOffice(base({ actors: [actor("gemini", { name: "Gemini" }), actor("claude", { name: "Claude" })], runs }));
    expect(searchDesks(v, "gem").map((d) => d.key)).toEqual(["gemini"]);
    expect(searchDesks(v, "الطلبات").map((d) => d.key)).toEqual(["gemini"]);
    expect(searchDesks(v, "الفحص").map((d) => d.key)).toEqual(["gemini"]);
    expect(searchDesks(v, "").length).toBe(2);
    expect(searchDesks(v, "nobody")).toEqual([]);
  });
});

describe("what he is doing, in words", () => {
  it("turns the verb of a piece into «عم …»; an old step keeps its words; anything else says «عم ينفّذ»; long ones are cut", () => {
    expect(presentLine("اقرا الطلبات من نظام الطلبات")).toBe("عم يقرا الطلبات من نظام الطلبات");
    expect(presentLine("دوّر على إعلانات المنافسين بالويب")).toBe("عم يدوّر على إعلانات المنافسين بالويب");
    expect(presentLine("اكتب تقرير قصير")).toBe("عم يكتب تقرير قصير");
    expect(presentLine("اقرا: الأرقام")).toBe("عم ينفّذ: الأرقام");
    expect(presentLine("جولة الليل")).toBe("عم ينفّذ: جولة الليل");
    expect(presentLine("اقرا " + "ب".repeat(100)).length).toBeLessThanOrEqual(64);
  });
});
