import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { mapTasks, type TasksAdapterInput } from "@/lego/adapter-tasks";
import { buildFam, buildKinds, buildNext, sentenceParts } from "@/lego/tasks/catalog";
import { startOfJob, startPatch, trigOfCron, trigText, cronOfTrig, mkTrig, daysText, siteDay, mockDay } from "@/lego/tasks/trig";
import { atWords, liveOfRun, pickRun } from "@/lego/tasks/live";
import { KIND_ICON } from "@/lego/tasks/icons";
import { pillOf } from "@/lego/tasks/pill";
import { colOf } from "@/lego/tasks/views/model";
import { PIECES, pieceDef } from "@/core/pieces";
import { draftGraph, pieceStep } from "@/core/job-draft";
import type { ViewJob, ViewRun } from "@/core/tasks-view";
import type { NodeStates } from "@/core/workflow";

const NOW = new Date("2026-11-30T09:00:00.000Z"); // 12:00 Amman (UTC+3)

const steps = (keys: string[]) => keys.map((k) => pieceStep(k, { slots: k === "approve" ? { text: "حملة جديدة" } : {} }));
const graph = (keys: string[], trigger = "الساعة 00:35") => draftGraph(steps(keys), { executor: "claude_mcp", triggerLabel: trigger });
const job = (key: string, keys: string[], over: Partial<ViewJob> = {}): ViewJob => ({ key, number: 1, name: `مهمة ${key}`, domain: "ads", kind: "recurring", schedule: "35 0 * * *", scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph: graph(keys), ...over });
const run = (j: ViewJob, over: Partial<ViewRun> & { states?: NodeStates } = {}): ViewRun => ({ id: `r-${j.key}`, jobKey: j.key, status: "running", trigger: "schedule", scheduledFor: null, startedAt: "2026-11-30T09:50:00.000Z", heartbeatAt: null, finishedAt: null, endReason: null, summary: null, doneBy: null, nodeStates: over.states ?? {}, ...over });
const input = (jobs: ViewJob[], runs: ViewRun[] = []): TasksAdapterInput => ({
  jobs,
  runs,
  now: null,
  names: { claude: "Claude", sara: "سارة" },
  actors: [
    { key: "claude", name: "Claude", kind: "agent", team: null, userId: null, hasTelegram: false, active: true },
    { key: "sara", name: "سارة", kind: "person", team: "confirm", userId: null, hasTelegram: false, active: true },
    { key: "off", name: "وكيل واقف", kind: "agent", team: null, userId: null, hasTelegram: false, active: false },
  ],
  reach: [
    { actorKey: "claude", system: "orders", state: "ok", note: null, checkedAt: null },
    { actorKey: "claude", system: "workspace", state: "cut", note: "الجلسة طالعة", checkedAt: null },
    { actorKey: "claude", system: "web", state: "limited", note: null, checkedAt: null },
  ],
  systems: [{ key: "orders", name: "نظام الطلبات", icon: "ShoppingCart", capabilities: ["read", "act"] }],
  at: NOW,
});

describe("the catalog in the mockup's shape", () => {
  it("has the six families with their verb words and lines", () => {
    const f = buildFam();
    expect(Object.keys(f)).toEqual(["get", "proc", "ai", "flow", "ppl", "out"]);
    expect(f.get).toEqual({ n: "جيب", ic: "tray-arrow-down", d: "جيب معلومات من أي مكان" });
  });
  it("has every piece of the site as a kind with a sprite icon, the sentence cut into strings and [slot] chips", () => {
    const T = buildKinds();
    for (const def of PIECES) {
      expect(T[def.key], def.key).toBeTruthy();
      expect(KIND_ICON[def.key], def.key).toBeTruthy();
    }
    expect(T.read!.s).toEqual(["اقرا ", ["what"], " من ", ["sys"]]);
    expect(T.read!.sv).toBe("read");
    expect(T.read!.q).toEqual({ what: "اقرا شو؟", sys: "اختار النظام (قراءة)" });
    expect(T.approve!.tl).toEqual(["وإذا رفضت: ", ["otherwise"]]);
    expect(T.approve!.f).toBe("flow");
    expect(T.free!.f).toBe("proc");
    expect(T.dedupe!.sl!.against).toEqual({ q: "مقابل شو؟", o: ["السجل", "الشيت", "البنك", "آخر 30 يوم"], d: "السجل", c: 1 });
    expect(T.hand!.sl!.actor).toMatchObject({ who: "all" });
  });
  it("«شو بعدها؟» has the row of an empty task under `_`", () => {
    const n = buildNext();
    expect(n._).toEqual(["read", "search", "watch", "hand"]);
    expect(n.read).toEqual(["filter", "calc", "count"]);
  });
  it("cuts a template into parts", () => {
    expect(sentenceParts("انشر بـ{what} على {sys}")).toEqual(["انشر بـ", ["what"], " على ", ["sys"]]);
  });
});

describe("the start («إيمتى»)", () => {
  it("counts the days both ways (0 = سبت here, 0 = الأحد on the site)", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(siteDay)).toEqual([6, 0, 1, 2, 3, 4, 5]);
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => mockDay(siteDay(d)))).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("says the days like the mockup", () => {
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe("كل الأيام");
    expect(daysText([0, 1, 2, 3, 4, 5])).toBe("من السبت للخميس");
    expect(daysText([0, 5])).toBe("سبت، خميس");
  });
  it("reads a cron as the mockup's start", () => {
    expect(trigOfCron("35 0 * * *")).toMatchObject({ k: "daily", times: ["00:35"] });
    expect(trigOfCron("30 9,14 * * *")).toMatchObject({ k: "daily", times: ["09:30", "14:30"] });
    // sun-thu (site 0-4) = أحد…خميس = mockup 1..5
    expect(trigOfCron("0 11 * * 0,1,2,3,4")).toMatchObject({ k: "days", days: [1, 2, 3, 4, 5], times: ["11:00"] });
    expect(trigOfCron("0 10-22/2 * * *")).toMatchObject({ k: "every", every: "ساعتين", from: "10:00", to: "22:00" });
    expect(trigOfCron("5 5,6,8 * * *")).toMatchObject({ k: "daily", times: ["05:05", "06:05", "08:05"] });
    expect(trigOfCron("0,30 9 * * *")).toBeNull();
    expect(trigOfCron("bad")).toBeNull();
    expect(trigOfCron(null)).toBeNull();
  });
  it("says it in the mockup's words", () => {
    expect(trigText(mkTrig({ k: "daily", times: ["00:35"] }))).toBe("كل يوم، 00:35");
    expect(trigText(mkTrig({ k: "days", days: [1, 2, 3, 4, 5], times: ["11:00"] }))).toBe("من الأحد للخميس، 11:00");
    expect(trigText(mkTrig({ k: "every", every: "ساعتين", from: "10:00", to: "22:00" }))).toBe("كل ساعتين من 10:00 لـ22:00");
    expect(trigText(mkTrig({ k: "once", date: "2026-12-01", times: ["09:00"] }), "2026-11-30")).toBe("مرة وحدة، بكرا 09:00");
    expect(trigText(mkTrig({ k: "event", ev: "وصل ملف جديد" }))).toBe("لما وصل ملف جديد");
    expect(trigText(mkTrig({ k: "manual" }))).toBe("بكبسة منك");
  });
  it("takes the start of a job from its event, its moment or its clock — and never guesses", () => {
    const base = { schedule: null, scheduleText: null, kind: "manual", runsAt: null };
    expect(startOfJob({ ...base, schedule: "35 0 * * *", kind: "recurring" }, null, NOW)).toMatchObject({ text: "كل يوم، 00:35", known: true });
    expect(startOfJob(base, { on: "file_new", detail: "الفواتير" }, NOW)).toMatchObject({ text: "لما وصل ملف جديد «الفواتير»", known: true });
    expect(startOfJob({ ...base, kind: "once", runsAt: "2026-12-01T06:00:00.000Z" }, null, NOW)).toMatchObject({ text: "مرة وحدة، بكرا 09:00", known: true });
    expect(startOfJob(base, null, NOW)).toMatchObject({ text: "بكبسة منك", trig: { k: "manual" } });
    const odd = startOfJob({ ...base, schedule: "0,30 9 * * *", kind: "recurring", scheduleText: "كل نص ساعة الصبح" }, null, NOW);
    expect(odd).toMatchObject({ text: "كل نص ساعة الصبح", known: false });
  });
  it("writes the cron the site saves (one minute shared by the hours) and says what is wrong", () => {
    expect(cronOfTrig(mkTrig({ k: "daily", times: ["09:30"] }), NOW)).toEqual({ ok: true, cron: "30 9 * * *" });
    expect(cronOfTrig(mkTrig({ k: "daily", times: ["14:30", "09:30"] }), NOW)).toEqual({ ok: true, cron: "30 9,14 * * *" });
    expect(cronOfTrig(mkTrig({ k: "days", days: [1, 2, 3, 4, 5], times: ["11:00"] }), NOW)).toEqual({ ok: true, cron: "0 11 * * 0,1,2,3,4" });
    expect(cronOfTrig(mkTrig({ k: "every", every: "ساعتين", from: "10:00", to: "22:00" }), NOW)).toEqual({ ok: true, cron: "0 10-22/2 * * *" });
    expect(cronOfTrig(mkTrig({ k: "daily", times: ["09:30", "14:00"] }), NOW).ok).toBe(false);
    expect(cronOfTrig(mkTrig({ k: "days", days: [], times: ["09:30"] }), NOW).ok).toBe(false);
    expect(cronOfTrig(mkTrig({ k: "every", every: "نص ساعة" }), NOW).ok).toBe(false);
  });
  it("makes the PATCH bodies the old «غيّر الوقت» made", () => {
    const now = NOW;
    expect(startPatch(mkTrig({ k: "daily", times: ["09:30"] }), null, { now, wasEvent: false })).toEqual({ ok: true, body: { schedule: "30 9 * * *", scheduleText: "كل يوم، 09:30", kind: "recurring", runsAt: null } });
    expect(startPatch(mkTrig({ k: "manual" }), null, { now, wasEvent: true })).toEqual({ ok: true, body: { schedule: null, scheduleText: "بكبسة مني", kind: "manual", runsAt: null, event: null } });
    const once = startPatch(mkTrig({ k: "once", date: "2026-12-01", times: ["09:00"] }), null, { now, wasEvent: false });
    expect(once).toMatchObject({ ok: true, body: { kind: "once", schedule: null, runsAt: "2026-12-01T06:00:00.000Z" } });
    expect(startPatch(mkTrig({ k: "once", date: "2026-11-29", times: ["09:00"] }), null, { now, wasEvent: false })).toEqual({ ok: false, error: "هالموعد فات — اختار يوم وساعة جاية" });
    expect(startPatch(mkTrig({ k: "event" }), { on: "file_new", detail: "" }, { now, wasEvent: false }).ok).toBe(false);
    expect(startPatch(mkTrig({ k: "event" }), { on: "card_done" }, { now, wasEvent: false })).toEqual({ ok: true, body: { event: { on: "card_done" } } });
  });
});

describe("mapTasks", () => {
  it("has nothing for no jobs: an empty list, the catalog still there", () => {
    const m = mapTasks(input([]));
    expect(m.tasks).toEqual([]);
    expect(Object.keys(m.T).length).toBeGreaterThan(40);
    expect(m.A.site).toBeTruthy();
  });
  it("maps a job to the mockup's task: pieces, start, switch, icon of the first piece", () => {
    const j = job("night", ["read", "calc", "approve", "post"]);
    const m = mapTasks(input([j]));
    const t = m.tasks[0]!;
    expect(t).toMatchObject({ id: "night", n: "مهمة night", on: true, ic: "book-open", trig: { k: "daily", times: ["00:35"] }, live: { s: "none" } });
    expect(t.p.map((p) => p.k)).toEqual(["read", "calc", "approve", "post"]);
    expect(t.p[2]!.v.text).toBe("حملة جديدة");
    expect(m.extra.night).toMatchObject({ trigText: "كل يوم، 00:35", state: null, runId: null, href: "/tasks/night", on: true });
    expect(m.extra.night!.lamps).toEqual(["off", "off", "off", "off"]);
  });
  it("a switched-off piece carries `off`; a piece with a named doer carries `who`", () => {
    const j = job("a", ["read", "write"]);
    j.graph.nodes.filter((n) => n.type !== "trigger").forEach((n, i) => {
      if (i === 0) n.disabled = true;
      else Object.assign(n, { assignee: "claude", executor: "agent" });
    });
    const t = mapTasks(input([j])).tasks[0]!;
    expect(t.p[0]).toMatchObject({ off: 1 });
    expect(t.p[1]).toMatchObject({ who: "claude" });
  });
  it("lists who carries the job out, the owner for an approval, the named one for a hand-over", () => {
    const j = job("b", ["calc", "approve", "hand"]);
    const hand = j.graph.nodes.find((n) => n.piece === "hand")!;
    hand.slots = { actor: "sara", dur: "2h" };
    const m = mapTasks(input([j]));
    expect(m.extra.b!.avs).toEqual(["site", "owner", "sara"]);
    expect(m.A.owner).toMatchObject({ n: "المالك", boss: 1, k: "person" });
    expect(m.A.sara).toMatchObject({ n: "سارة", k: "person" });
    expect(m.A.off).toMatchObject({ off: "موقوف" });
  });
  it("turns what the agents reported into links (ok · limited = warn · cut = bad)", () => {
    const m = mapTasks(input([]));
    expect(m.L.claude).toEqual({ orders: ["ok", ""], workspace: ["bad", "", "الجلسة طالعة"], web: ["warn", ""] });
    expect(m.S.orders).toEqual({ n: "نظام الطلبات", ic: "receipt", ob: { read: [], act: [] } });
  });
});

describe("the live state of a card is the REAL run", () => {
  const j = job("live", ["read", "calc", "act", "post"]);
  const ids = j.graph.nodes.filter((n) => n.type !== "trigger").map((n) => n.id);
  const st = (...x: ("done" | "running" | "failed" | "approval" | "handoff" | "waiting")[]): NodeStates => Object.fromEntries(ids.map((id, i) => [id, { status: x[i] ?? "waiting", at: "2026-11-30T09:55:00.000Z", ...(x[i] === "done" ? { proof: "12 طلب" } : {}) }]));

  it("running → `run` at the running step, the lamps follow the nodes", () => {
    const m = mapTasks(input([j], [run(j, { states: st("done", "running") })]));
    expect(m.tasks[0]!.live).toEqual({ s: "run", i: 1 });
    expect(m.extra.live).toMatchObject({ state: "run", cur: 1, zap: null, claudeHandoff: false });
    expect(m.extra.live!.lamps).toEqual(["done", "run", "off", "off"]);
  });
  it("waiting for the owner → `wait` at that step, waiting on the owner", () => {
    const j2 = job("ask", ["read", "approve", "post"]);
    const [a, b] = j2.graph.nodes.filter((n) => n.type !== "trigger");
    const r = run(j2, { status: "waiting", states: { [a!.id]: { status: "done", at: "x" }, [b!.id]: { status: "approval", at: "x" } } });
    const m = mapTasks(input([j2], [r]));
    expect(m.tasks[0]!.live).toEqual({ s: "wait", i: 1 });
    expect(m.extra.ask).toMatchObject({ state: "approval", waitOn: "owner", zap: null });
  });
  it("a step that failed sparks ONLY when a request for Claude is really open", () => {
    const failed = (assignee: string | null) => run(j, { status: "waiting", assignee, states: st("done", "failed") });
    const open = mapTasks(input([j], [failed("claude")]));
    expect(open.extra.live).toMatchObject({ state: "stuck", claudeHandoff: true, zap: 1, cur: 1 });
    expect(open.tasks[0]!.live).toEqual({ s: "wait", i: 1 });
    const none = mapTasks(input([j], [failed(null)]));
    expect(none.extra.live).toMatchObject({ state: "stuck", claudeHandoff: false, zap: null });
    const person = mapTasks(input([j], [failed("sara")]));
    expect(person.extra.live!.claudeHandoff).toBe(false);
  });
  it("reads the open request from the lanes of «هلق» too", () => {
    const r = run(j, { status: "waiting", states: st("done", "failed") });
    const card = { id: r.id, jobKey: j.key, runId: r.id, number: 1, name: j.name, who: "Claude", state: "stuck" as const, sentence: "", steps: [], actions: [], href: "", at: "", more: 0, claudeHandoff: true };
    const m = mapTasks({ ...input([j], [r]), now: { lanes: [{ key: "stuck", title: "", lamp: "wait", total: 1, cards: [card], lines: [], tasks: [] }], needs: 1, day: "2026-11-30" } });
    expect(m.extra.live).toMatchObject({ claudeHandoff: true, zap: 1 });
  });
  it("finished → `ok` with the time; stopped → `stop`; missed → `stop` with its note; never ran → `none`", () => {
    const ok = run(j, { status: "ok", finishedAt: "2026-11-30T05:14:00.000Z", states: st("done", "done", "done", "done") });
    expect(mapTasks(input([j], [ok])).tasks[0]!.live).toEqual({ s: "ok", at: "08:14" });
    const bad = run(j, { status: "failed", finishedAt: "2026-11-29T20:00:00.000Z", states: st("done", "failed") });
    expect(mapTasks(input([j], [bad])).tasks[0]!.live).toEqual({ s: "stop", at: "مبارح 23:00" });
    const missed = run(j, { status: "missed", finishedAt: null, states: {} });
    expect(mapTasks(input([j], [missed])).tasks[0]!.live).toMatchObject({ s: "stop", note: "فاتت" });
    expect(mapTasks(input([j], [])).tasks[0]!.live).toEqual({ s: "none" });
  });
  it("S2b: a run that went silent says «انقطعت» (not «وقفت»), and still stands in the «واقفة» column", () => {
    const lost = run(j, { status: "lost", finishedAt: "2026-11-30T05:14:00.000Z", states: st("done", "failed") });
    const t = mapTasks(input([j], [lost])).tasks[0]!;
    expect(t.live).toEqual({ s: "stop", at: "08:14", note: "انقطعت" });
    expect(pillOf(t, { claudeHandoff: false, zap: null, waitOn: null }, {})).toEqual({ cls: "pill s-bad", text: "انقطعت 08:14" });
    expect(colOf(t, [])).toBe("stuck");
    // a failed one is still «وقفت»; a lost one that Claude took over says so
    const bad = run(j, { status: "failed", finishedAt: "2026-11-30T05:14:00.000Z", states: st("done", "failed") });
    expect(pillOf(mapTasks(input([j], [bad])).tasks[0]!, { claudeHandoff: false, zap: null, waitOn: null }, {}).text).toBe("وقفت 08:14");
    expect(pillOf(t, { claudeHandoff: true, zap: 1, waitOn: null }, {}).text).toBe("انقطعت · Claude استلم");
  });
  it("shows the run that is going, else the newest", () => {
    const old = run(j, { id: "old", status: "ok", startedAt: "2026-11-29T10:00:00.000Z", finishedAt: "2026-11-29T10:05:00.000Z" });
    const live = run(j, { id: "live", status: "running", startedAt: "2026-11-30T09:00:00.000Z" });
    const newer = run(j, { id: "newer", status: "ok", startedAt: "2026-11-30T09:30:00.000Z", finishedAt: "2026-11-30T09:35:00.000Z" });
    expect(pickRun(j.key, [old, newer, live])!.id).toBe("live");
    expect(pickRun(j.key, [old, newer])!.id).toBe("newer");
    expect(pickRun("other", [old])).toBeNull();
  });
  it("a switched-off piece is never the current one", () => {
    const nodes = [{ id: "a", type: "step" as const, disabled: true }, { id: "b", type: "step" as const }];
    const r = run(j, { states: { b: { status: "running", at: "x" } } });
    expect(liveOfRun(nodes, r, NOW).live).toEqual({ s: "run", i: 1 });
    expect(atWords("2026-11-30T08:59:00.000Z", NOW)).toBe("11:59");
  });
  it("the pieces know the node ids", () => {
    expect(pieceDef("read")).toBeTruthy();
  });
});

describe("it renders", () => {
  it("is plain data: serialises", () => {
    const m = mapTasks(input([job("x", ["read"])]));
    expect(JSON.parse(JSON.stringify(m)).tasks[0].id).toBe("x");
    expect(typeof renderToStaticMarkup).toBe("function");
  });
});

import { NO_FX, completedPieces, currentIndex, fxBetween, snapSignature, type CardSnap } from "@/lego/tasks/card-motion";

describe("the card's motion follows two real renders", () => {
  const snap = (state: CardSnap["state"], lamps: ("done" | "run" | "off" | "fail")[], claudeTook = false): CardSnap => ({ state, claudeTook, steps: lamps.map((lamp, i) => ({ id: `s${i}`, lamp })) });
  it("a first look is calm; a piece that finished flips once; a run that stopped jolts; one that finished laps", () => {
    expect(fxBetween(null, snap("done", ["done"]))).toEqual(NO_FX);
    expect(fxBetween(snap("run", ["run", "off"]), snap("run", ["done", "run"]))).toEqual({ card: "running", just: [0] });
    expect(fxBetween(snap("run", ["run"]), snap("fail", ["fail"]))).toMatchObject({ card: "failed" });
    expect(fxBetween(snap("run", ["run"]), snap("done", ["done"]))).toMatchObject({ card: "lap", just: [0] });
    expect(fxBetween(snap("run", ["run"]), snap("run", ["run"]))).toEqual({ card: "running", just: [] });
    expect(completedPieces(null, [])).toEqual([]);
    expect(currentIndex([{ lamp: "done" }, { lamp: "run" }])).toBe(1);
    expect(snapSignature(snap("run", ["run"], true))).toBe("run|1|s0:run");
  });
});

describe("S2c: the card says «فاتت» when the day board does (one rule)", () => {
  // 07:35 Amman = 04:35Z, four and a half hours before NOW (12:00 Amman): nothing ran
  const j = job("late", ["read"], { schedule: "35 7 * * *" });
  it("a moment the clock wrote «فاتت» for: the pill and the column say it — and with no row of the clock the card says nothing (ONE VERDICT, v7 · 1-A)", () => {
    expect(mapTasks(input([j], [])).tasks[0]!.live).toEqual({ s: "none" });
    const row = run(j, { id: "r-missed", status: "missed", scheduledFor: "2026-11-30T04:35:00.000Z", startedAt: "2026-11-30T04:35:00.000Z", finishedAt: "2026-11-30T04:50:00.000Z", endReason: "missed", states: {} });
    const m = mapTasks(input([j], [row]));
    expect(m.tasks[0]!.live).toMatchObject({ s: "stop", note: "فاتت" });
    expect(m.extra.late).toMatchObject({ state: "missed" });
    expect(pillOf(m.tasks[0]!, m.extra.late!, m.A).text).toMatch(/^فاتت/);
    expect(colOf(m.tasks[0]!, (m.day ?? []).filter((d) => d.jobKey === "late"))).toBe("missed");
  });
  it("not when a run started after the moment, nor when the job was made after it", () => {
    const after = run(j, { status: "ok", startedAt: "2026-11-30T08:00:00.000Z", finishedAt: "2026-11-30T08:05:00.000Z", states: { read: { status: "done", at: "x" } } });
    expect(mapTasks(input([j], [after])).tasks[0]!.live).toMatchObject({ s: "ok" });
    const newborn = job("late", ["read"], { schedule: "35 7 * * *", since: "2026-11-30T05:00:00.000Z" });
    expect(mapTasks(input([newborn], [])).tasks[0]!.live).toEqual({ s: "none" });
  });
});
