/**
 * LEGO · L4 — the doors the planner loads the owner's real data through: push_systems · push_directory · push_sentence_rules · push_goals · push_counters · report_reach, and the pieces in
 * push_jobs / get_jobs. Every one: validates, refuses customer data (the whole push), supports dry_run (writes nothing), and is idempotent by key. Called through the real RPC path.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleRpc } from "@/core/mcp-rpc";
import { TOOL_SCOPE, toolAllowed } from "@/core/token-scopes";
import { PushCountersInput, PushDirectoryInput, PushGoalsInput, PushSentenceRulesInput, PushSystemsInput, ReportReachInput, isCountable, refusalForData, ruleSegsRefusal, stringsIn } from "@/core/lego-push";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as string[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async (_a: unknown, action: string) => void h.audits.push(action) }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {} }));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({}) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test" }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async () => ({ mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { TOOLS, type McpCtx } from "@/server/mcp/tools";

const INFO = { name: "t", version: "1" };
const ctxOf = (actorKey: string | null): McpCtx => ({ tokenId: "t1", tokenName: "T", actor: { type: "agent", id: "mcp:T" }, actorKey });
let n = 0;
const call = async (name: string, args: unknown, ctx = ctxOf("claude")) => {
  const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, TOOLS, ctx, INFO)).body as { result?: { content: { text: string }[]; structuredContent?: any; isError?: boolean }; error?: unknown };
  return { text: r.result?.content[0]?.text ?? "", data: r.result?.structuredContent, isError: !!r.result?.isError, raw: r };
};
type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const clear = () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
};

const SYSTEMS = { systems: [{ key: "sheets", name: "الشيت", capabilities: ["read", "rows"], objects: [{ capability: "rows", label: "ورقة الحجوزات", permission: "yellow" }, { capability: "read", label: "ورقة القراءة" }] }, { key: "chat", name: "المحادثة", capabilities: ["read", "msg"] }] };

describe("the six doors are in the scope table and have strict schemas", () => {
  it("each tool is a write tool of the right scope; a token that only reads cannot push", () => {
    for (const t of ["push_systems", "push_directory", "push_sentence_rules", "push_goals", "push_counters"]) {
      expect(TOOLS.find((x) => x.name === t)!.readOnly, t).toBe(false);
      expect(TOOL_SCOPE[t], t).toBe("mcp:push");
      expect(toolAllowed(["mcp:read"], t), t).toBe(false);
      expect(toolAllowed(["mcp:push"], t), t).toBe(true);
    }
    expect(TOOL_SCOPE.report_reach).toBe("mcp:run");
    expect(toolAllowed(["mcp:run"], "report_reach")).toBe(true);
  });

  it("refuse what is not in the shape: an unknown field, a capability that does not exist, a rule of an unknown shape, a goal with no target, a counter with a bad day", () => {
    expect(PushSystemsInput.safeParse({ systems: [{ key: "x1", name: "x", capabilities: ["read"], colour: "red" }] }).success).toBe(false);
    expect(PushSystemsInput.safeParse({ systems: [{ key: "x1", name: "x", capabilities: ["teleport"] }] }).success).toBe(false);
    expect(PushSystemsInput.safeParse({ systems: [{ key: "X1", name: "x", capabilities: [] }] }).success).toBe(false);
    expect(PushDirectoryInput.safeParse({ actors: [{ key: "a1", name: "a", kind: "robot" }] }).success).toBe(false);
    expect(PushDirectoryInput.safeParse({ actors: [{ key: "a1", name: "a", kind: "agent", preset: "not_a_preset" }] }).success).toBe(false);
    expect(PushSentenceRulesInput.safeParse({ rules: [{ key: "r1", kind: "nope", segs: [] }] }).success).toBe(false);
    expect(PushGoalsInput.safeParse({ goals: [{ key: "g1", name: "g", counts: "likes", period: "week" }] }).success).toBe(false);
    expect(PushGoalsInput.safeParse({ goals: [{ key: "g1", name: "g", counts: "likes", target: 0, period: "week" }] }).success).toBe(false);
    expect(PushCountersInput.safeParse({ counters: [{ key: "likes", day: "yesterday", value: 5 }] }).success).toBe(false);
    expect(PushCountersInput.safeParse({ counters: [{ key: "likes", day: "2026-11-20", value: Number.POSITIVE_INFINITY }] }).success).toBe(false);
    expect(ReportReachInput.safeParse({ reach: [{ system: "sheets", state: "great" }] }).success).toBe(false);
  });

  it("the pure checks: every string of a push is read, a goal counts a number of the site or a counter key, a rule's words belong to its shape", () => {
    expect(stringsIn({ a: ["x", { b: "y" }], c: 3 })).toEqual(["x", "y"]);
    expect(refusalForData({ name: "عادي", note: ["اتصل 0944123456"] })).toContain("هاتف");
    expect(refusalForData({ name: "عادي" })).toBeNull();
    expect(isCountable("costPerOrder")).toBe(true);
    expect(isCountable("likes_week")).toBe(true);
    expect(isCountable("Bad Key")).toBe(false);
    expect(ruleSegsRefusal("ban", [{ slot: "kind", value: "المحتوى" }, { slot: "field", value: "بلده" }, { slot: "value", value: "x" }])).toBeNull();
    expect(ruleSegsRefusal("ban", [{ slot: "colour", value: "red" }])).toContain("خانة مش من هالقاعدة");
    expect(ruleSegsRefusal("ban", [{ slot: "kind", value: "شي غريب" }])).toContain("خيارات");
    expect(ruleSegsRefusal("ban", [{ slot: "kind", value: "المحتوى" }])).toContain("ناقص");
    expect(ruleSegsRefusal("appr", [{ slot: "what", value: "" }])).toContain("فاضية");
    expect(ruleSegsRefusal("nope", [])).toContain("مش معروف");
    // a slot that has a default is not «missing»
    expect(ruleSegsRefusal("must", [{ slot: "how", value: "يكون فيها" }, { slot: "value", value: "x" }])).toBeNull();
  });
});

describe("push_systems", () => {
  beforeEach(clear);

  it("creates the systems and what is inside them, and says so", async () => {
    const r = await call("push_systems", SYSTEMS);
    expect(r.isError).toBe(false);
    expect(r.data.summary).toEqual({ created: 2, updated: 0, unchanged: 0, refused: 0 });
    expect(rows(h.db.systemRow).map((x) => x.key).sort()).toEqual(["chat", "sheets"]);
    expect(rows(h.db.systemObject).map((x) => x.label).sort()).toEqual(["ورقة الحجوزات", "ورقة القراءة"]);
    expect(rows(h.db.systemObject).find((x) => x.label === "ورقة الحجوزات")).toMatchObject({ system: "sheets", capability: "rows", permission: "yellow" });
    expect(h.audits).toEqual(["lego.push_systems"]);
  });

  it("is idempotent by key: the same push twice changes nothing and writes no audit row; a change updates the same row", async () => {
    await call("push_systems", SYSTEMS);
    h.audits.length = 0;
    const again = await call("push_systems", SYSTEMS);
    expect(again.data.summary).toEqual({ created: 0, updated: 0, unchanged: 2, refused: 0 });
    expect(rows(h.db.systemRow)).toHaveLength(2);
    expect(rows(h.db.systemObject)).toHaveLength(2);
    expect(h.audits).toEqual([]);
    const renamed = await call("push_systems", { systems: [{ ...SYSTEMS.systems[0]!, name: "الشيت الجديد", objects: [{ capability: "rows", label: "ورقة الحجوزات", permission: "red" }] }] });
    expect(renamed.data.summary.updated).toBe(1);
    expect(rows(h.db.systemRow).find((x) => x.key === "sheets")!.name).toBe("الشيت الجديد");
    expect(rows(h.db.systemObject).find((x) => x.label === "ورقة الحجوزات")!.permission).toBe("red");
  });

  it("dry_run says what would happen and writes nothing — no row, no audit", async () => {
    const r = await call("push_systems", { ...SYSTEMS, dry_run: true });
    expect(r.text).toContain("تجربة");
    expect(r.data.dry_run).toBe(true);
    expect(r.data.summary.created).toBe(2);
    expect(rows(h.db.systemRow)).toHaveLength(0);
    expect(rows(h.db.systemObject)).toHaveLength(0);
    expect(h.audits).toEqual([]);
  });

  it("an object for a capability the system does not have is refused (the rest still lands); replace_objects switches off what left the list and deletes nothing", async () => {
    const r = await call("push_systems", { systems: [{ key: "chat", name: "المحادثة", capabilities: ["read"], objects: [{ capability: "msg", label: "قناة" }, { capability: "read", label: "قناة القراءة" }] }] });
    expect(r.data.items[0].detail.objects.refused[0]).toContain("ما بيعمل");
    expect(rows(h.db.systemObject).map((o) => o.label)).toEqual(["قناة القراءة"]);
    await call("push_systems", SYSTEMS);
    const off = await call("push_systems", { systems: [{ key: "sheets", name: "الشيت", capabilities: ["read", "rows"], objects: [{ capability: "rows", label: "ورقة الحجوزات" }] }], replace_objects: true });
    expect(off.data.items[0].detail.objects.switched_off).toBe(1);
    const gone = rows(h.db.systemObject).find((o) => o.label === "ورقة القراءة")!;
    expect(gone.active).toBe(false);
    expect(rows(h.db.systemObject)).toHaveLength(3);
  });

  it("a customer's data anywhere in the push refuses the whole push, and nothing is written", async () => {
    for (const bad of ["اتصل بـ 0944123456", "mail me at someone@example.com", "EAAB" + "x".repeat(30)]) {
      const r = await call("push_systems", { systems: [{ key: "ok1", name: "نظام", capabilities: ["read"], objects: [{ capability: "read", label: bad }] }] });
      expect(r.isError, bad).toBe(true);
      expect(r.text).toMatch(/هاتف|إيميل|مفتاح|توكن/);
    }
    expect(rows(h.db.systemRow)).toHaveLength(0);
  });
});

describe("push_directory", () => {
  beforeEach(async () => {
    clear();
    await call("push_systems", SYSTEMS);
    h.audits.length = 0;
  });
  const DIR = { actors: [{ key: "gemini", name: "Gemini", kind: "agent", preset: "gemini" }, { key: "sara", name: "سارة", kind: "person", team: "confirm" }], reach: [{ actor: "gemini", system: "sheets", state: "ok", way: "tools" }, { actor: "gemini", system: "chat", state: "cut", note: "التوكن انتهى" }] };

  it("creates agents (thinking from their preset) and people, and who reaches what; idempotent; dry_run writes nothing", async () => {
    const dry = await call("push_directory", { ...DIR, dry_run: true });
    expect(dry.data.summary.created).toBe(4);
    expect(rows(h.db.actor)).toHaveLength(0);
    const r = await call("push_directory", DIR);
    expect(r.isError).toBe(false);
    expect(rows(h.db.actor).find((a) => a.key === "gemini")).toMatchObject({ kind: "agent", preset: "gemini", thinks: true });
    expect(rows(h.db.actor).find((a) => a.key === "sara")).toMatchObject({ kind: "person", team: "confirm", thinks: false });
    expect(rows(h.db.actorReach)).toHaveLength(2);
    expect(rows(h.db.actorReach).find((x) => x.system === "chat")).toMatchObject({ state: "cut", note: "التوكن انتهى", updatedBy: "claude" });
    const again = await call("push_directory", DIR);
    expect(again.data.summary).toEqual({ created: 0, updated: 0, unchanged: 4, refused: 0 });
    expect(rows(h.db.actor)).toHaveLength(2);
    expect(rows(h.db.actorReach)).toHaveLength(2);
  });

  it("a person stays a person (the kind never changes); reach needs the actor and the system to exist", async () => {
    await call("push_directory", DIR);
    const kind = await call("push_directory", { actors: [{ key: "sara", name: "سارة", kind: "agent" }] });
    expect(kind.data.items[0]).toMatchObject({ ok: false });
    expect(kind.data.items[0].error).toContain("النوع ما بيتغيّر");
    const reach = await call("push_directory", { reach: [{ actor: "ghost", system: "sheets", state: "ok" }, { actor: "gemini", system: "nowhere", state: "ok" }] });
    expect(reach.data.summary.refused).toBe(2);
    expect(reach.data.items[0].error).toContain("مش بالدليل");
    expect(reach.data.items[1].error).toContain("push_systems");
  });

  it("an empty push is told what to send; an existing person's account and chat are never touched", async () => {
    expect((await call("push_directory", {})).isError).toBe(true);
    await h.db.actor.create({ data: { key: "abdo", name: "عبدو", kind: "person", userId: "u-1", telegram: "12345" } });
    await call("push_directory", { actors: [{ key: "abdo", name: "عبدالله", kind: "person" }] });
    expect(rows(h.db.actor).find((a) => a.key === "abdo")).toMatchObject({ name: "عبدالله", userId: "u-1", telegram: "12345" });
  });

  it("refuses a customer's data in a name or a note", async () => {
    const r = await call("push_directory", { actors: [{ key: "bad1", name: "زبون 0944123456", kind: "person" }] });
    expect(r.isError).toBe(true);
    expect(rows(h.db.actor)).toHaveLength(0);
  });
});

describe("push_sentence_rules", () => {
  beforeEach(clear);
  const RULE = { key: "no-repeat", kind: "once", segs: [{ slot: "what", value: "نفس المنتج" }, { slot: "period", value: "أسبوع" }], then: "ارفضه وكمّل" };

  it("creates a rule by its key, the same push is the same rule, a change updates it, the words must belong to the shape", async () => {
    const r = await call("push_sentence_rules", { rules: [RULE] });
    expect(r.data.summary.created).toBe(1);
    expect(rows(h.db.sentenceRule)[0]).toMatchObject({ key: "no-repeat", kind: "once", scope: "all", enabled: true, source: "mcp", then: "ارفضه وكمّل" });
    expect((await call("push_sentence_rules", { rules: [RULE] })).data.summary.unchanged).toBe(1);
    const off = await call("push_sentence_rules", { rules: [{ ...RULE, enabled: false, scope: "daily-check" }] });
    expect(off.data.summary.updated).toBe(1);
    expect(rows(h.db.sentenceRule)).toHaveLength(1);
    expect(rows(h.db.sentenceRule)[0]).toMatchObject({ enabled: false, scope: "daily-check" });
    const bad = await call("push_sentence_rules", { rules: [{ key: "bad", kind: "once", segs: [{ slot: "colour", value: "red" }] }] });
    expect(bad.data.items[0].error).toContain("خانة مش من هالقاعدة");
    expect(rows(h.db.sentenceRule)).toHaveLength(1);
  });

  it("dry_run writes nothing; customer data refuses the push", async () => {
    await call("push_sentence_rules", { rules: [RULE], dry_run: true });
    expect(rows(h.db.sentenceRule)).toHaveLength(0);
    const r = await call("push_sentence_rules", { rules: [{ key: "x1", kind: "ban", segs: [{ slot: "kind", value: "المحتوى" }, { slot: "field", value: "بلده" }, { slot: "value", value: "0944123456" }] }] });
    expect(r.isError).toBe(true);
  });
});

describe("push_goals and push_counters", () => {
  beforeEach(clear);
  const GOAL = { key: "weekly-likes", name: "لايكات الأسبوع", counts: "likes", unit: "لايك", target: 5000, period: "week" };

  it("a goal counts a number of the site or a counter key; idempotent; a task to run when behind must exist", async () => {
    expect((await call("push_goals", { goals: [GOAL, { key: "cpo", name: "تكلفة الطلب", counts: "costPerOrder", target: 4, period: "day" }] })).data.summary.created).toBe(2);
    expect(rows(h.db.goal).find((g) => g.key === "weekly-likes")).toMatchObject({ counts: "likes", target: 5000, period: "week", ifBehind: "notify", source: "mcp" });
    expect((await call("push_goals", { goals: [GOAL] })).data.summary.unchanged).toBe(1);
    expect((await call("push_goals", { goals: [{ ...GOAL, target: 6000 }] })).data.summary.updated).toBe(1);
    expect(rows(h.db.goal)).toHaveLength(2);
    const bad = await call("push_goals", { goals: [{ ...GOAL, key: "g-bad", counts: "Bad Key!" }, { ...GOAL, key: "g-task", if_behind: "task" }, { ...GOAL, key: "g-task2", if_behind: "task", if_behind_task: "ghost-task" }] });
    expect(bad.data.summary.refused).toBe(3);
    expect(bad.data.items[1].error).toContain("if_behind_task");
    await h.db.workflow.create({ data: { key: "plan-task", name: "x", graph: { nodes: [], edges: [] } } });
    expect((await call("push_goals", { goals: [{ ...GOAL, key: "g-ok", if_behind: "task", if_behind_task: "plan-task" }] })).data.summary.created).toBe(1);
  });

  it("a counter is one number for one day: the same (key, day) is the same number, a new value updates it, a day that has not come is refused", async () => {
    const c = { counters: [{ key: "likes", day: "2026-11-20", value: 540 }, { key: "likes", day: "2026-11-21", value: 620 }] };
    expect((await call("push_counters", c)).data.summary.created).toBe(2);
    expect(rows(h.db.counterDay)).toHaveLength(2);
    expect((await call("push_counters", c)).data.summary.unchanged).toBe(2);
    expect((await call("push_counters", { counters: [{ key: "likes", day: "2026-11-20", value: 555 }] })).data.summary.updated).toBe(1);
    expect(rows(h.db.counterDay).find((x) => x.value === 555)).toBeDefined();
    expect(rows(h.db.counterDay)).toHaveLength(2);
    const future = await call("push_counters", { counters: [{ key: "likes", day: "2099-01-01", value: 1 }, { key: "likes", day: "2026-02-31", value: 1 }] });
    expect(future.data.summary.refused).toBe(2);
    expect(rows(h.db.counterDay)).toHaveLength(2);
    // the source is who said so (the agent's key from its token)
    expect(rows(h.db.counterDay)[0]!.source).toBe("claude");
  });

  it("dry_run writes nothing; customer data refuses the push", async () => {
    await call("push_goals", { goals: [GOAL], dry_run: true });
    await call("push_counters", { counters: [{ key: "likes", day: "2026-11-20", value: 5 }], dry_run: true });
    expect(rows(h.db.goal)).toHaveLength(0);
    expect(rows(h.db.counterDay)).toHaveLength(0);
    expect((await call("push_goals", { goals: [{ ...GOAL, name: "اتصل على 0944123456" }] })).isError).toBe(true);
  });
});

describe("report_reach", () => {
  beforeEach(async () => {
    clear();
    await call("push_systems", SYSTEMS);
  });

  it("an agent says what IT reaches (its own row, from its token), idempotent, and the time checked moves", async () => {
    const r = await call("report_reach", { reach: [{ system: "sheets", state: "ok", way: "tools" }, { system: "chat", state: "limited", note: "بقرا بس" }] }, ctxOf("gemini"));
    expect(r.isError).toBe(false);
    expect(rows(h.db.actorReach).map((x) => `${x.actorKey}:${x.system}:${x.state}`).sort()).toEqual(["gemini:chat:limited", "gemini:sheets:ok"]);
    expect(rows(h.db.actorReach)[0]).toMatchObject({ updatedBy: "gemini" });
    expect(rows(h.db.actorReach)[0]!.checkedAt).toBeInstanceOf(Date);
    const again = await call("report_reach", { reach: [{ system: "sheets", state: "ok", way: "tools" }] }, ctxOf("gemini"));
    expect(again.data.summary.unchanged).toBe(1);
    expect(rows(h.db.actorReach)).toHaveLength(2);
    const cut = await call("report_reach", { reach: [{ system: "sheets", state: "cut", note: "الجلسة انتهت" }] }, ctxOf("gemini"));
    expect(cut.data.summary.updated).toBe(1);
    expect(rows(h.db.actorReach).find((x) => x.system === "sheets")).toMatchObject({ state: "cut", way: "tools", note: "الجلسة انتهت" });
  });

  it("never another agent's row; a token tied to nobody cannot say it; an unknown system is refused; dry_run writes nothing", async () => {
    expect((await call("report_reach", { reach: [{ system: "sheets", state: "ok" }] }, ctxOf(null))).isError).toBe(true);
    expect((await call("report_reach", { reach: [{ system: "ghost", state: "ok" }] }, ctxOf("gemini"))).data.summary.refused).toBe(1);
    await call("report_reach", { reach: [{ system: "sheets", state: "ok" }], dry_run: true }, ctxOf("gemini"));
    expect(rows(h.db.actorReach)).toHaveLength(0);
    // the schema has no field for another actor: it cannot be asked
    expect(ReportReachInput.safeParse({ reach: [{ system: "sheets", state: "ok", actor: "claude" }] }).success).toBe(false);
  });

  it("refuses a customer's data in a note", async () => {
    expect((await call("report_reach", { reach: [{ system: "sheets", state: "cut", note: "زبون 0944123456" }] }, ctxOf("gemini"))).isError).toBe(true);
    expect(rows(h.db.actorReach)).toHaveLength(0);
  });
});

describe("pieces in push_jobs and get_jobs", () => {
  beforeEach(async () => {
    clear();
    await call("push_systems", SYSTEMS);
    await call("push_directory", { actors: [{ key: "gemini", name: "Gemini", kind: "agent", preset: "gemini" }, { key: "sara", name: "سارة", kind: "person" }] });
  });
  const JOB = (branches: unknown[]) => ({ jobs: [{ key: "pieces-job", name: "مهمة قطع", domain: "ads", kind: "recurring", schedule: "30 9 * * *", branches }] });
  const B = (extra: object) => ({ id: "b1", label: "x", ...extra });

  it("a branch that names a piece becomes that piece's node: the site writes the sentence with the owner's names, the doer is looked up", async () => {
    const r = await call("push_jobs", JOB([B({ piece: "read", slots: { what: "ورقة الحجوزات", sys: "sheets" } }), B({ id: "b2", piece: "write", slots: { kind: "تقرير قصير" }, doer: "gemini" }), B({ id: "b3", piece: "approve", slots: { text: "النشر" }, otherwise: "وقّف", doer: "sara" })]));
    expect(r.isError).toBe(false);
    const wf = rows(h.db.workflow).find((x) => x.key === "pieces-job")!;
    const [, a, b, c] = wf.graph.nodes;
    expect(a).toMatchObject({ id: "b1", piece: "read", label: "اقرا ورقة الحجوزات من الشيت", slots: { what: "ورقة الحجوزات", sys: "sheets" } });
    expect(b).toMatchObject({ piece: "write", executor: "agent", assignee: "gemini", label: "اكتب تقرير قصير" });
    expect(c).toMatchObject({ type: "approval", piece: "approve", executor: "person", assignee: "sara", permission: "red", otherwise: "وقّف" });
    expect(wf.graph.nodes.length).toBe(4);
  });

  it("is idempotent: the same map twice is the same job, no new version; a changed word updates the same node", async () => {
    const map = JOB([B({ piece: "read", slots: { what: "ورقة الحجوزات", sys: "sheets" } })]);
    await call("push_jobs", map);
    const wf = () => rows(h.db.workflow).find((x) => x.key === "pieces-job")!;
    const before = JSON.stringify(wf().graph);
    await call("push_jobs", map);
    expect(JSON.stringify(wf().graph)).toBe(before);
    await call("push_jobs", JOB([B({ piece: "read", slots: { what: "ورقة التسليم", sys: "sheets" } })]));
    expect(wf().graph.nodes).toHaveLength(2);
    expect(wf().graph.nodes[1]).toMatchObject({ id: "b1", slots: { what: "ورقة التسليم", sys: "sheets" }, label: "اقرا ورقة التسليم من الشيت" });
  });

  it("refuses, in words, a piece that is not in the catalog, a system that cannot do it, a missing word, an unknown doer — and that job is not written", async () => {
    const cases: [object, RegExp][] = [
      [{ piece: "teleport" }, /مش بالكتالوج/],
      [{ piece: "post", slots: { what: "x", sys: "sheets" } }, /ما بيعمل/],
      [{ piece: "read", slots: { sys: "sheets" } }, /ناقص/],
      [{ piece: "read", slots: { what: "x", sys: "sheets" }, doer: "ghost" }, /مش بدليل الفريق/],
    ];
    for (const [extra, re] of cases) {
      const r = await call("push_jobs", JOB([B(extra)]));
      expect(r.data.jobs[0].ok, JSON.stringify(extra)).toBe(false);
      expect(r.data.jobs[0].error).toMatch(re);
    }
    expect(rows(h.db.workflow).find((x) => x.key === "pieces-job")).toBeUndefined();
  });

  it("refuses a customer's data in a chip", async () => {
    const r = await call("push_jobs", JOB([B({ piece: "ask", slots: { actor: "sara", text: "اتصل على 0944123456" } })]));
    expect(r.data.jobs[0].ok).toBe(false);
    expect(rows(h.db.workflow)).toHaveLength(0);
  });

  it("get_jobs hands out, for each step, its piece, words, doer, sentence and the instruction for whoever carries it out — an old step is its own label", async () => {
    await call("push_jobs", JOB([B({ piece: "read", slots: { what: "ورقة الحجوزات", sys: "sheets" } }), B({ id: "plain", label: "خطوة قديمة" })]));
    const r = await call("get_jobs", { key: "pieces-job" });
    const [piece, plain] = r.data.jobs[0].steps;
    expect(piece).toMatchObject({ id: "b1", piece: "read", slots: { what: "ورقة الحجوزات", sys: "sheets" }, sentence: "اقرا ورقة الحجوزات من الشيت" });
    expect(piece.instruction).toContain("المطلوب: اقرا ورقة الحجوزات من الشيت");
    expect(piece.instruction).toContain("«الشيت»");
    expect(piece.instruction).toContain("اسم زبون");
    expect(plain).toMatchObject({ id: "plain", piece: null, slots: null, sentence: "خطوة قديمة", instruction: "خطوة قديمة\nلما تخلص: log_run node done مع proof." });
  });
});

describe("the migration of L4 (20261130110000_lego_rule_key)", () => {
  it("is additive: one nullable column and its unique index, nothing dropped, nothing rewritten", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const sql = fs.readFileSync(path.resolve(__dirname, "../prisma/migrations/20261130110000_lego_rule_key/migration.sql"), "utf8");
    const code = sql.split("\n").filter((l) => !l.startsWith("--") && l.trim()).join("\n");
    expect(code).toBe('ALTER TABLE "SentenceRule" ADD COLUMN "key" TEXT;\n\nCREATE UNIQUE INDEX "SentenceRule_key_key" ON "SentenceRule"("key");'.replace("\n\n", "\n"));
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE\b|\bUPDATE\b|NOT NULL/i);
  });
});
