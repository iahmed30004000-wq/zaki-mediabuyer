/**
 * LEGO · L5 — the office as drawn (counters, rooms, folding, search, empty states), the wall's sky, the key of a new desk, and the server that reads the rows.
 */
import { createElement as createEl, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (o: { initialData?: unknown }) => ({ data: o.initialData, refetch: () => undefined, isFetching: false }) }));

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/directory", () => ({ loadDirectory: async () => [] }));

import { Office } from "@/components/tasks/office";
import { OfficeWall, skyOf } from "@/components/tasks/office-wall";
import { freshKey } from "@/components/tasks/new-desk-sheet";
import { BIG_OFFICE, buildOffice, type OfficeActor } from "@/core/office";
import { ACTOR_PRESETS } from "@/core/pieces";
import { loadOffice } from "@/server/office";

const h_ = createEl as unknown as (type: unknown, props?: object | null, ...children: unknown[]) => ReactElement;
const NOW = new Date("2026-11-30T10:00:00Z");
const min = (m: number) => new Date(NOW.getTime() - m * 60_000);
const actor = (key: string, over: Partial<OfficeActor> = {}): OfficeActor => ({ key, name: key, kind: "agent", team: null, active: true, thinks: true, preset: null, lastSeenAt: min(2), deskOrder: null, ...over });
const view = (actors: OfficeActor[], extra: object = {}) => buildOffice({ now: NOW, actors, systems: { sheets: "الشيت" }, reach: [], runs: [], jobs: [], approvals: [], requests: [], taskAssignees: [], ...extra });
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const office = (v: ReturnType<typeof view>, canEdit = true) => render(h_(Office, { initial: v, canEdit, live: false }));

describe("the office as drawn", () => {
  it("the wall, the three counters in words, and a room per group: agents two to a row, people three", () => {
    const v = view([actor("a1", { name: "وكيل أ" }), actor("a2", { name: "وكيل ب" }), actor("p1", { name: "موظف", kind: "person", team: "confirm" })], { reach: [{ actorKey: "a2", system: "sheets", state: "cut", note: "x", checkedAt: null }] });
    const out = office(v);
    expect(out).toContain("المكتب");
    for (const w of ["شغّالين", "ناطرين", "مقطوعين"]) expect(out).toContain(w);
    expect(out).toContain('aria-label="الوكلاء"');
    expect(out).toContain('aria-label="التأكيد"');
    expect(out).toContain("grid-cols-2");
    expect(out).toContain("grid-cols-3");
    expect(count(out, /aria-label="[^"]*: [^"]*"/g)).toBeGreaterThanOrEqual(3); // a desk is one tap with its name and line
    expect(out).toContain("مقطوع عن الشيت");
    expect(out).toContain("مكتب جديد");
    // a small office: no search, nothing folded
    expect(out).not.toContain('type="search"');
  });

  it("a non-owner sees the office but cannot add a desk; an empty office says how to start (the owner) or just that it is empty", () => {
    const small = view([actor("a1")]);
    expect(office(small, false)).not.toContain("مكتب جديد");
    const empty = view([]);
    expect(office(empty, true)).toContain("المكتب فاضي");
    expect(office(empty, true)).toContain("مكتب جديد");
    expect(office(empty, false)).toContain("المكتب فاضي");
    expect(office(empty, false)).not.toContain("مكتب جديد");
  });

  it("with more than twelve desks a search appears, the rooms with nothing going on are folded behind their name, and the ones with something stay open", () => {
    const agents = Array.from({ length: BIG_OFFICE + 2 }, (_, i) => actor(`g${String(i).padStart(2, "0")}`, { name: `وكيل ${i}`, lastSeenAt: min(600) }));
    const people = [actor("p1", { name: "موظفة", kind: "person", team: "confirm", lastSeenAt: null }), actor("p2", { name: "موظف", kind: "person", team: "ads", lastSeenAt: null })];
    const v = view([...agents, ...people], { taskAssignees: ["p1"], reach: [{ actorKey: "g00", system: "sheets", state: "cut", note: null, checkedAt: null }] });
    expect(v.big).toBe(true);
    const out = office(v);
    expect(out).toContain('type="search"');
    expect(out).toContain("دوّر على مكتب");
    // the agents room has a cut desk: open; the two people rooms are quiet: folded (a button with aria-expanded=false)
    expect(out).toContain('aria-label="الوكلاء"');
    expect(count(out, /aria-expanded="false"/g)).toBe(2);
    expect(out).not.toContain('aria-label="التأكيد"');
    expect(out).toContain("اطوِ «الوكلاء»");
  });

  it("the home counters are what the site saw: zero when nothing is going on", () => {
    const out = office(view([actor("a1", { lastSeenAt: null })]));
    expect(count(out, /tabular-nums text-fg-muted">0</g)).toBe(3);
  });
});

describe("the wall", () => {
  it("shows no time on the first paint (the server and the phone must agree) and a window", () => {
    const out = render(h_(OfficeWall));
    expect(out).toContain("--:--");
    expect(out).toContain("<svg");
    expect(out).toContain("المكتب");
  });

  it("the sky follows the hour: day, twilight, night", () => {
    expect([8, 12, 16].map(skyOf)).toEqual(["day", "day", "day"]);
    expect([5, 6, 17, 18].map(skyOf)).toEqual(["dusk", "dusk", "dusk", "dusk"]);
    expect([0, 3, 19, 23].map(skyOf)).toEqual(["night", "night", "night", "night"]);
  });
});

describe("a new desk", () => {
  it("has the key of its preset, or of its English name, and the first free one; never a name that is not ascii", () => {
    const claude = ACTOR_PRESETS.find((p) => p.key === "claude")!;
    const custom = ACTOR_PRESETS.find((p) => p.key === "custom_agent")!;
    const staff = ACTOR_PRESETS.find((p) => p.key === "staff")!;
    expect(freshKey(claude, "Claude", [])).toBe("claude");
    expect(freshKey(claude, "Claude", ["claude"])).toBe("claude-2");
    expect(freshKey(claude, "Claude", ["claude", "claude-2"])).toBe("claude-3");
    expect(freshKey(custom, "My Agent 7", [])).toBe("my-agent-7");
    expect(freshKey(custom, "وكيل جديد", [])).toBe("custom-agent");
    expect(freshKey(staff, "سارة", [])).toBe("staff");
    expect(freshKey(null, "", [])).toBe("desk");
    for (const k of [freshKey(claude, "x", []), freshKey(custom, "7 up", [])]) expect(k).toMatch(/^[a-z][a-z0-9_-]{1,31}$/);
  });
});

describe("the server reads one query per table and the desks say what the rows say", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.actor.create({ data: { key: "gemini", name: "Gemini", kind: "agent", team: null, thinks: true, preset: "gemini", lastSeenAt: new Date(Date.now() - 60_000), deskOrder: null } });
    await h.db.actor.create({ data: { key: "sara", name: "سارة", kind: "person", team: "confirm", thinks: false, preset: null, lastSeenAt: null, deskOrder: null } });
    await h.db.systemRow.create({ data: { key: "sheets", name: "الشيت", capabilities: ["read"] } });
    await h.db.actorReach.create({ data: { actorKey: "gemini", system: "sheets", state: "cut", note: "التوكن انتهى", checkedAt: new Date() } });
    await h.db.workflow.create({ data: { key: "daily", name: "الفحص اليومي", assigneeKey: "gemini", enabled: true, graph: { nodes: [{ id: "start", type: "trigger", label: "t" }, { id: "s1", type: "step", label: "اقرا الطلبات من نظام الطلبات", piece: "read" }], edges: [] } } });
    await h.db.task.create({ data: { title: "x", assignee: "sara", status: "new" } });
  });

  it("builds the office from the tables: a cut reach, a job he carries, a task on the board — and no invented desk", async () => {
    const v = await loadOffice(new Date());
    expect(v.total).toBe(2);
    const g = v.rooms.flatMap((r) => r.desks).find((d) => d.key === "gemini")!;
    expect(g).toMatchObject({ state: "cut", line: "مقطوع عن الشيت", cut: true });
    expect(g.carries).toEqual([{ key: "daily", name: "الفحص اليومي" }]);
    expect(v.rooms.flatMap((r) => r.desks).find((d) => d.key === "sara")).toMatchObject({ tasks: 1, line: "عنده مهمة وحدة" });
    expect(v.counters).toEqual({ working: 0, waiting: 0, cut: 1 });
  });

  it("a run that is going shows its step's sentence on its doer's desk", async () => {
    const wf = (h.db.workflow as unknown as { rows: Record<string, any>[] }).rows[0]!;
    wf.graph.nodes[1].assignee = "gemini";
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "r1", status: "running", startedAt: new Date(), nodeStates: { s1: { status: "running", at: "x" } } } });
    await h.db.actorReach.updateMany({ where: {}, data: { state: "ok" } });
    const v = await loadOffice(new Date());
    expect(v.rooms.flatMap((r) => r.desks).find((d) => d.key === "gemini")).toMatchObject({ state: "working", line: "عم يقرا الطلبات من نظام الطلبات" });
  });
});

describe("the doors", () => {
  it("/api/office is for whoever may look at the tasks, never cached, and carries no keys", () => {
    const route = fs.readFileSync(path.resolve(__dirname, "../src/app/api/office/route.ts"), "utf8");
    expect(route).toContain('requireCapability("work.view")');
    expect(route).toContain("no-store");
    const server = fs.readFileSync(path.resolve(__dirname, "../src/server/office.ts"), "utf8");
    expect(server).not.toMatch(/telegram|tokenHash|apiToken/i);
  });

  it("a desk is added by the owner only, with a preset and a way — only an agent has a way; the key of its door is never made there", () => {
    const route = fs.readFileSync(path.resolve(__dirname, "../src/app/api/team/actors/route.ts"), "utf8");
    expect(route).toContain('requireCapability("owner_only")');
    expect(route).toContain("ACTOR_PRESETS");
    expect(route).toContain("الشخص ما إله طريقة وصول شغل");
    expect(route).not.toContain("apiToken");
  });

  it("the migration of L5 is additive: two nullable columns on Actor", () => {
    const sql = fs.readFileSync(path.resolve(__dirname, "../prisma/migrations/20261130120000_lego_actor_way/migration.sql"), "utf8");
    const code = sql.split("\n").filter((l) => !l.startsWith("--") && l.trim()).join(" ");
    expect(code).toBe('ALTER TABLE "Actor" ADD COLUMN "way" TEXT, ADD COLUMN "deskOrder" INTEGER;');
  });
});
