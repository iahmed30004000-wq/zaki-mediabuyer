/**
 * LEGO · L5 — the office as the site sees it: a desk says only what was seen (a run's node state, an approval, a request somebody took, a call at the door, a reach an agent reported). Never a guess.
 */
import { SPRITE_URL } from "@/lego/sprite-url";
import { readFileSync } from "node:fs";
import { createElement as el } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { inboxHref, type InboxItem } from "@/core/inbox";
import type { WorldSnapshot } from "@/core/world";
import { mapOffice, TONE_COLOR } from "@/lego/adapter-office";
import { ammanHM, clockAngles, esc, hsh, stationSVG } from "@/lego/office/art";
import { HP } from "@/lego/office/humaaans";
import { PHOSPHOR_OF, pieceIcon, systemIcon } from "@/lego/office/icons";
import { askButtons, asksOfDesk, buildAsks, decisionRequest, fromLine } from "@/lego/office/asks";
import { Av, QueueFigure, Station } from "@/lego/office/station";
import { mapLines } from "@/lego/office/screen";
import { ICON_NAMES } from "@/lego/sprite";
import { LegoOfficeScreen } from "@/lego/office";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/office" }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: async () => undefined }), useQuery: () => ({ data: undefined }) }));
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

  it("D194: a running run makes its doer «working» (counter 1) even when a decision of his waits — the decision is a badge, never a cover — and when it ends he is back", () => {
    const running = { id: "r1", workflowId: "j1", status: "running", startedAt: min(1), nodeStates: {}, doneBy: "claude" };
    const approvals = [{ id: "a1", title: "وافق على الصرف", workflowKey: "daily" }];
    const v = buildOffice(base({ actors: [actor("claude")], runs: [running], approvals }));
    expect(desk(v, "claude")).toMatchObject({ state: "working", work: { jobKey: "daily" }, pending: { sentence: "وافق على الصرف" } });
    expect(v.counters).toMatchObject({ working: 1, waiting: 1 });
    const done = buildOffice(base({ actors: [actor("claude")], runs: [{ ...running, status: "ok" }], approvals }));
    expect(desk(done, "claude")).toMatchObject({ state: "waiting", line: "ناطر موافقتك" });
    expect(done.counters.working).toBe(0);
    const idle = buildOffice(base({ actors: [actor("claude")], runs: [{ ...running, status: "ok" }] }));
    expect(desk(idle, "claude")).toMatchObject({ state: "ready", pending: null });
    expect(idle.counters).toEqual({ working: 0, waiting: 0, cut: 0 });
  });

  it("D194: the desk of a run is the one who logged it (doneBy), not only the job's assignee; a doer that is no desk here falls back to the job's carrier", () => {
    const run = { id: "r1", workflowId: "j1", status: "running", startedAt: min(1), nodeStates: {} };
    const byMuse = buildOffice(base({ actors: [actor("claude"), actor("muse")], runs: [{ ...run, doneBy: "muse" }] }));
    expect(desk(byMuse, "muse").state).toBe("working");
    expect(desk(byMuse, "claude").state).toBe("ready");
    const unknown = buildOffice(base({ actors: [actor("claude")], runs: [{ ...run, doneBy: "site" }] }));
    expect(desk(unknown, "claude").state).toBe("working");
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

// ───────────────────────────── LEGO PARITY · P3-1: the office like the mockup ─────────────────────────────

const world = (over: Partial<WorldSnapshot> = {}): WorldSnapshot => ({ at: NOW.toISOString(), systems: [{ key: "orders", name: "نظام الطلبات", icon: "ShoppingCart", color: "#F2994A", logoUrl: null }], desks: [], events: { outages: [], fixes: [], packets: [] }, ...over });
const wdesk = (key: string, over: Partial<WorldSnapshot["desks"][number]> = {}): WorldSnapshot["desks"][number] => ({ key, name: key, kind: "agent", tone: 1, preset: null, avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...over });
const item = (over: Partial<InboxItem> = {}): InboxItem => ({ id: "approval:a1", kind: "other", domain: "ads", title: "نكبّر الحملة؟", why: null, effect: null, from: { label: "Claude", jobKey: "daily" }, at: NOW.toISOString(), urgency: "orange", expiresAt: null, actions: [{ key: "approve", label: "وافق", variant: "primary", capability: "owner_only" }, { key: "reject", label: "ارفض", variant: "secondary", capability: "owner_only" }, { key: "later", label: "أجّل", variant: "ghost", capability: "owner_only" }], ...over });
const live = () =>
  buildOffice(
    base({
      actors: [actor("claude", { name: "Claude", preset: "claude" }), actor("gemini", { name: "Gemini" }), actor("owner", { name: "المالك", kind: "person", team: "management" }), actor("laila", { name: "ليلى", kind: "person", team: "confirm" }), actor("off1", { name: "موقوف", active: false })],
      reach: [{ actorKey: "gemini", system: "sheets", state: "cut", note: "التوكن انتهى", checkedAt: null }, { actorKey: "claude", system: "orders", state: "limited", note: null, checkedAt: null }],
      runs: [{ id: "r1", workflowId: "j1", status: "running", startedAt: min(3), nodeStates: { s1: { status: "running" } } as never }],
      approvals: [{ id: "a1", title: "x", workflowKey: "daily" }],
      carried: [{ key: "daily", name: "الفحص اليومي", assigneeKey: "claude" }],
    }),
  );

describe("mapOffice — the site's office in the mockup's shape", () => {
  const v = live();
  const m = mapOffice({ office: v, world: world({ desks: [wdesk("claude", { preset: "claude", avatarUrl: "/world/chars/claude.webp" }), wdesk("laila", { kind: "person", fem: true })] }), approvals: [], decisions: [item()] });
  it("an actor per desk: bot/person, the owner is the boss, a model thinks, the picture is the site's own, never invented", () => {
    expect(m.A.claude).toMatchObject({ n: "Claude", k: "bot", ai: 1, img: "/world/chars/claude.webp", r: "بيفهم ويكتب" });
    expect(m.A.gemini).toMatchObject({ k: "bot" });
    expect(m.A.gemini!.img).toBeUndefined();
    expect(m.A.gemini!.ai).toBeUndefined();
    expect(m.A.owner).toMatchObject({ k: "person", boss: 1, r: "القرار والموافقات", c: "#FFC533" });
    expect(m.A.laila).toMatchObject({ k: "person", fem: 1, r: "التأكيد" });
    expect(m.A.off1!.off).toBe("موقوف");
    expect(TONE_COLOR).toHaveLength(6);
  });
  it("the state of a desk: working → work, waiting → wait, cut → bad, ready → idle, inactive → off; the counters are the office's own", () => {
    expect(m.desks.claude!.s).toBe("wait");
    expect(m.desks.gemini!.s).toBe("work");
    expect(m.desks.off1!.s).toBe("off");
    expect(m.desks.laila!.s).toBe("idle");
    expect(m.counters).toEqual({ work: v.counters.working, wait: v.counters.waiting, bad: v.counters.cut });
    expect(m.counters.work).toBe(1);
  });
  it("a cut link on a desk that still works is the plug, not the red state; the links map ok · limited → warn · cut → bad", () => {
    expect(m.plug.gemini).toBe(true);
    expect(m.plug.claude).toBe(false);
    expect(m.L.gemini!.sheets![0]).toBe("bad");
    expect(m.L.gemini!.sheets![2]).toBe("التوكن انتهى");
    expect(m.L.claude!.orders![0]).toBe("warn");
    expect(m.L.laila).toBeUndefined();
  });
  it("the rooms: the owner's desk apart, the agents, the people; the systems from the world; the asks from the decisions", () => {
    expect(m.order.boss).toBe("owner");
    expect(m.order.bots).toEqual(expect.arrayContaining(["claude", "gemini", "off1"]));
    expect(m.order.people).toEqual(["laila"]);
    expect(m.S.orders).toMatchObject({ n: "نظام الطلبات", ic: "shopping-cart" });
    expect(m.S.sheets!.n).toBe("الشيت");
    expect(m.asks).toEqual([{ taskId: "approval:a1", taskName: "Claude", w: "نكبّر الحملة؟" }]);
    expect(m.icon.gemini).toBeTruthy();
    expect(m.job.gemini).toEqual({ key: "daily", name: "الفحص اليومي" });
    expect(m.total).toBe(5);
  });
  it("with no decisions given the open approvals are the asks; with no world nothing breaks", () => {
    const n = mapOffice({ office: v, world: null, approvals: [{ id: "a1", title: "وافق على النشر", workflowKey: "daily" }] });
    expect(n.asks).toEqual([{ taskId: "daily", taskName: "الفحص اليومي", w: "وافق على النشر" }]);
    expect(n.A.claude!.img).toBeUndefined();
    expect(mapOffice({ office: buildOffice(base()), world: null, approvals: [] }).order).toEqual({ boss: null, bots: [], people: [] });
  });
});

describe("the asks at the owner's door", () => {
  const desks = live().rooms.flatMap((r) => r.desks);
  it("the figure at the door is the agent that carries the job; the job's name is read from the desks", () => {
    const [a] = buildAsks([item()], desks);
    expect(a).toMatchObject({ who: "claude", jobName: "الفحص اليومي" });
    expect(fromLine(a!)).toBe("من مهمة «الفحص اليومي»");
    expect(fromLine({ item: item({ from: { label: "الموقع" } }), jobName: null })).toBe("من الموقع");
    expect(asksOfDesk([a!], desks.find((d) => d.key === "claude")!)).toHaveLength(1);
    expect(asksOfDesk([a!], desks.find((d) => d.key === "laila")!)).toHaveLength(0);
  });
  it("the buttons are the decision's own, in its order: the main one ok, the refusal no, «أجّل», then «افتحها» — a hard one asks first", () => {
    const b = askButtons(item({ actions: [{ key: "approve", label: "وافق", variant: "primary", confirm: true, capability: "owner_only" }, { key: "reject", label: "ارفض", variant: "secondary", capability: "owner_only" }, { key: "choose", option: "كبّرها 20%", label: "كبّرها 20%", variant: "secondary", capability: "owner_only" }] }));
    expect(b.map((x) => [x.label, x.tone, x.confirm, x.kind])).toEqual([["وافق", "ok", true, "act"], ["ارفض", "no", false, "act"], ["كبّرها 20%", "", false, "act"], ["افتحها", "", false, "open"]]);
    expect(b[2]!.option).toBe("كبّرها 20%");
  });
  it("a press goes to the endpoint that already does it (nothing new can spend money from here)", () => {
    expect(decisionRequest({ id: "change:c1" }, "approve")).toEqual({ url: "/api/changes/c1", method: "POST", body: { action: "approve" } });
    expect(decisionRequest({ id: "change:c1" }, "reject")!.body).toEqual({ action: "reject" });
    expect(decisionRequest({ id: "approval:a1" }, "later", { until: "15m" })!.body).toEqual({ action: "postpone", until: "15m" });
    expect(decisionRequest({ id: "approval:a1" }, "choose", { option: "كبّرها" })!.body).toEqual({ action: "approve", option: "كبّرها" });
    expect(decisionRequest({ id: "handoff:h1" }, "complete")).toMatchObject({ url: "/api/handoffs/h1", method: "PATCH" });
    expect(decisionRequest({ id: "nope" }, "approve")).toBeNull();
    expect(inboxHref("approval:a1")).toContain("/inbox");
  });
});

describe("the drawing", () => {
  it("the Humaaans parts of the mockup are all there, and a name always gives the same look", () => {
    expect(Object.keys(HP)).toHaveLength(20);
    expect(hsh("claude")).toBe(hsh("claude"));
    const a = { n: "ليلى", k: "person" as const, c: "#F58FB9", fem: 1 as const };
    expect(stationSVG("laila", a, { s: "work", icon: "calculator" })).toEqual(stationSVG("laila", a, { s: "work", icon: "calculator" }));
  });
  it("a station is the mockup's: the screen colour, the bubble with the piece's icon when working, the hourglass when waiting, the bolt when cut, none when off", () => {
    const a = { n: "Claude", k: "bot" as const, c: "#FF9A52" };
    const w = stationSVG("claude", a, { s: "work", icon: "calculator" });
    expect(w.className).toBe("stn s-work");
    expect(w.viewBox).toBe("0 -70 490 480");
    expect(w.inner).toContain("#2FD27E");
    expect(w.inner).toContain(`href="${SPRITE_URL}#i-calculator"`);
    expect(stationSVG("claude", a, { s: "wait", icon: null }).inner).toContain('class="hg"');
    expect(stationSVG("claude", a, { s: "bad", icon: null }).inner).toContain("#E0383B");
    expect(stationSVG("claude", { ...a, off: "موقوف" }, { s: "off", icon: null }).inner).not.toContain('class="bub"');
  });
  it("a picture the owner chose replaces the drawn robot, escaped", () => {
    const a = { n: "x", k: "bot" as const, c: "#111111", img: '/world/chars/a".webp' };
    expect(stationSVG("x", a, { s: "idle", icon: null }).inner).toContain('<image href="/world/chars/a&quot;.webp"');
    expect(esc('<a href="x">&')).toBe("&lt;a href=&quot;x&quot;&gt;&amp;");
  });
  it("the clock is the real time of Amman (UTC+3 in the winter), the hands as the mockup turns them", () => {
    expect(ammanHM(new Date("2026-11-30T10:00:00Z"))).toEqual({ h: 13, m: 0 });
    expect(ammanHM(new Date("2026-11-30T21:30:00Z"))).toEqual({ h: 0, m: 30 });
    expect(clockAngles(13, 0)).toEqual({ ha: 30, ma: 0 });
    expect(clockAngles(3, 30)).toEqual({ ha: 105, ma: 180 });
  });
  it("Station / Av / QueueFigure render the mockup's classes", () => {
    const a = { n: "Claude", k: "bot" as const, c: "#FF9A52" };
    const st = renderToStaticMarkup(el(Station, { k: "claude", a, s: "work", line: "عم يقرا الطلبات", icon: "book-open", plug: true, onTap: () => undefined }));
    expect(st).toContain('class="st2 s-work"');
    expect(st).toContain('class="st2-n"');
    expect(st).toContain('class="plug"');
    expect(st).toContain("عم يقرا الطلبات");
    expect(renderToStaticMarkup(el(Av, { k: "claude", a }))).toContain('class="av"');
    expect(renderToStaticMarkup(el(QueueFigure, { k: "claude", a, label: "l", who: "Claude", index: 1, onTap: () => undefined }))).toContain("animation-delay:-0.4s");
  });
});

describe("the icons and the line under the map", () => {
  it("every icon the site names for a piece or a system maps to an icon of the sprite", () => {
    for (const [lucide, ph] of Object.entries(PHOSPHOR_OF)) expect(ICON_NAMES, lucide).toContain(ph);
    expect(ICON_NAMES).toContain("puzzle-piece");
    expect(pieceIcon(null)).toBeNull();
    expect(pieceIcon("Unknown")).toBe("puzzle-piece");
    expect(systemIcon("Unknown")).toBe("plugs-connected");
    // every icon the catalog uses is in the table (a new piece with a new icon must be added here)
    const used = [...readFileSync("src/core/pieces.ts", "utf8").matchAll(/icon: "([A-Za-z0-9]+)"/g)].map((x) => x[1]!);
    for (const u of new Set(used)) expect(PHOSPHOR_OF[u], u).toBeDefined();
  });
  it("the lines come from the real snapshot: a shut door first, then who is working in a room; nothing when nobody is out", () => {
    const w = world({ desks: [wdesk("a", { name: "ميوز", at: "orders", line: "عم يقرا الطلبات" }), wdesk("b", { name: "جيميني", at: "orders", blocked: true }), wdesk("c", { name: "ن", at: null }), wdesk("d", { name: "ز", at: "orders", off: true })] });
    const l = mapLines(w);
    expect(l.map((x) => x.text)).toEqual(["جيميني لقى باب نظام الطلبات مسكّر", "ميوز عم يقرا الطلبات — نظام الطلبات"]);
    expect(l[0]!.time).toBe("13:00");
    expect(mapLines(world())).toEqual([]);
  });
});

describe("the office screen, in the mockup's order", () => {
  const v = live();
  const goals = { goals: [] };
  const screen = (over: Record<string, unknown> = {}) => renderToStaticMarkup(el(LegoOfficeScreen, { view: v, world: world(), renderMap: () => el("div", { id: "w3" }), items: [item(), item({ id: "approval:a2" })], decisionCount: 5, goals, canEdit: true, ...over } as never));
  const at = (html: string, needle: string) => html.indexOf(needle);
  it("D212: header + clock, the three counters, «مكتبك», the map, the agents, the team (the last two folded, a line per desk) — in that order, with the mockup's classes and copy", () => {
    const out = screen();
    expect(out).toContain('class="pg office2"');
    expect(out).toContain("<h1>الشركة</h1>");
    expect(out).toContain("مين شغّال هلق، ومين ناطر، ومين مقطوع");
    expect(out).toContain('class="clk"');
    const order = ['class="o2h"', 'class="o2c"', 'class="room2 boss"', "مكتبك", 'class="room2 mapw"', "وين كل واحد هلق", 'class="room2 o2-fold r-agents"', "الوكلاء", 'class="room2 o2-fold r-team"', "الفريق"].map((n) => at(out, n));
    expect(order.every((n) => n > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain("<b>1</b>شغّال<");
    expect(out).toContain("<b>1</b>مقطوع<");
    expect(out).toContain('id="w3"');
  });
  it("«مكتبك» keeps the owner's figure and the count of decisions only (step 8): the list of them is the home's section «بانتظار قرارك», never a second list on this screen", () => {
    const out = screen();
    expect(out).toContain("5 قرارات ناطرينك");
    expect(out).not.toContain("واقفين على بابك");
    expect(out).not.toContain('class="qp"');
    expect(out).not.toContain("كل القرارات");
    const none = screen({ items: [], decisionCount: 0 });
    expect(none).toContain("ما في شي ناطرك");
  });
  it("the home's sections (`top`) come under the counters and above «مكتبك»", () => {
    const out = screen({ top: el("section", { id: "home-top" }, "TOP") });
    expect(at(out, 'class="o2c"')).toBeLessThan(at(out, 'id="home-top"'));
    expect(at(out, 'id="home-top"')).toBeLessThan(at(out, 'class="room2 boss"'));
  });
  it("a station per desk (the owner's apart), «ترتيب» and «مكتب جديد» only for the owner, the goals strip only when there are goals", () => {
    const out = screen();
    expect(out.match(/class="st2 s-/g)).toHaveLength(4);
    // D212: and a one-line fold per desk around each card (the card opens in its place)
    expect(out.match(/<details class="o2-row s-/g)).toHaveLength(4);
    expect(out).toContain("مكتب جديد");
    expect(out).toContain("ترتيب");
    const ro = screen({ canEdit: false });
    expect(ro).not.toContain("مكتب جديد");
    expect(ro).not.toContain("ترتيب");
    expect(out).not.toContain("أهدافنا");
    expect(screen({ goals: { goals: [{ id: "g", per: "أسبوعي", target: "10", unit: "طلب", on: "كل الصفحات", got: null, el: 1, ifb: "اقترح خطة" }] } })).toContain("أهدافنا");
  });
  it("no map section without a world; no desks says so and offers the first desk", () => {
    expect(screen({ world: null })).not.toContain('class="room2 mapw"');
    const empty = screen({ view: buildOffice(base()), items: [], decisionCount: 0 });
    expect(empty).toContain("المكتب فاضي");
    expect(empty).toContain("مكتب جديد");
    expect(screen({ isError: true })).toContain("ما قدرنا نحدّث المكتب");
  });
});
