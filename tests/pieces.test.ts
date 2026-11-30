/**
 * LEGO · L0 — the catalog of pieces (src/core/pieces.ts), the node it is saved as, and the migration that carries the tables.
 * The refusals are tested as hard as the successes: a piece without its system, a system without the capability, a phone number in a chip.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as lucide from "lucide-react";
import { GraphSchema, NodeSchema, assigneeOfExecutor, EXECUTORS } from "@/core/workflow";
import { SET_KEYS } from "@/core/numbers";
import {
  ACTOR_PRESETS,
  BREAK_ACTIONS,
  CAPABILITIES,
  FAMILIES,
  FAMILY_KEYS,
  NEXT,
  PIECES,
  RULE_SHAPES,
  SHAPES,
  STARTER_SYSTEMS,
  TRIGGERS,
  defaultSlots,
  formatCond,
  instructionFor,
  joinPrefix,
  lineText,
  nodeToPiece,
  parseCond,
  pieceDef,
  pieceToNode,
  piecesOf,
  renderSentence,
  renderTail,
  sentenceSegments,
  suggestNext,
  validatePiece,
  cutLabel,
  type PieceContext,
} from "@/core/pieces";

const ctx: PieceContext = {
  systems: [
    { key: "orders", name: "نظام الطلبات", capabilities: ["read", "act"] },
    { key: "web", name: "الويب", capabilities: ["search"] },
    { key: "off", name: "نظام مطفي", capabilities: ["read"], active: false },
    { key: "chat", name: "المحادثة", capabilities: ["read", "msg", "post"] },
  ],
  actors: [
    { key: "claude", name: "Claude", kind: "agent" },
    { key: "sara", name: "سارة", kind: "person" },
    { key: "site", name: "الموقع", kind: "agent" },
  ],
};

const SLOT_TOKEN = /\{(\w+)\}/g;
const tokens = (s: string) => [...s.matchAll(SLOT_TOKEN)].map((m) => m[1]!);

describe("the catalog is consistent", () => {
  it("has the six families and the forty pieces of A.4, each with a unique key", () => {
    expect(FAMILY_KEYS).toHaveLength(6);
    expect(FAMILIES.map((f) => f.key)).toEqual([...FAMILY_KEYS]);
    expect(PIECES).toHaveLength(40);
    const keys = [...PIECES, ...TRIGGERS].map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(piecesOf("get").map((p) => p.key)).toEqual(["read", "search", "watch"]);
    expect(piecesOf("proc")).toHaveLength(9);
    expect(piecesOf("ai")).toHaveLength(10);
    expect(piecesOf("flow")).toHaveLength(3);
    expect(piecesOf("ppl")).toHaveLength(6);
    expect(piecesOf("out")).toHaveLength(9);
  });

  it("every word in braces is a slot of the piece, and every slot is in the sentence", () => {
    for (const d of [...PIECES, ...TRIGGERS]) {
      const own = new Set(d.slots.map((s) => s.key));
      const used = new Set([...tokens(d.sentence), ...(d.alt ? tokens(d.alt.sentence) : [])]);
      for (const t of used) expect(own.has(t), `${d.key}: {${t}} has no slot`).toBe(true);
      for (const s of own) expect(used.has(s), `${d.key}: slot ${s} is not in the sentence`).toBe(true);
      expect(new Set(d.slots.map((s) => s.key)).size, `${d.key}: duplicate slot`).toBe(d.slots.length);
    }
  });

  it("a piece that needs a capability has a system slot of it (or an object of it), and the capability is a known one", () => {
    for (const d of PIECES) {
      if (!d.cap) continue;
      expect(CAPABILITIES).toContain(d.cap);
      expect(d.slots.some((s) => s.type === "sys") || d.slots.some((s) => s.type === "what"), d.key).toBe(true);
      // a system with that capability exists in the starter list, or the piece could never be built
      expect(STARTER_SYSTEMS.some((s) => s.capabilities.includes(d.cap!)), d.key).toBe(true);
    }
  });

  it("the node type is only what the catalog says (approval · condition · wait · notify · trigger)", () => {
    expect(PIECES.filter((p) => p.node).map((p) => `${p.key}:${p.node}`)).toEqual(["approve:approval", "if:condition", "wait:wait", "notify:notify"]);
    expect(TRIGGERS.every((t) => t.node === "trigger")).toBe(true);
    expect(TRIGGERS).toHaveLength(6);
  });

  it("«شو بعدها؟» covers every piece, and every suggestion is a real piece", () => {
    for (const p of PIECES) expect(NEXT[p.key], `no row for ${p.key}`).toBeDefined();
    expect(Object.keys(NEXT)).toHaveLength(PIECES.length + 1);
    for (const [from, row] of Object.entries(NEXT)) {
      expect(row.length).toBeGreaterThanOrEqual(3);
      for (const k of row) expect(PIECES.some((p) => p.key === k), `${from} → ${k}`).toBe(true);
    }
  });

  it("the starter systems are the 26 of A.4 and n8n (L23), generic, with known capabilities and icons that exist", () => {
    expect(STARTER_SYSTEMS).toHaveLength(27);
    expect(new Set(STARTER_SYSTEMS.map((s) => s.key)).size).toBe(27);
    for (const s of STARTER_SYSTEMS) for (const c of s.capabilities) expect(CAPABILITIES).toContain(c);
  });

  it("every icon the catalog names is a lucide icon (the kit will map them)", () => {
    const names = new Set(Object.keys(lucide));
    const used = [...PIECES, ...TRIGGERS].map((p) => p.icon).concat(STARTER_SYSTEMS.map((s) => s.icon), "Plug", "Type");
    for (const n of used) expect(names.has(n), `no lucide icon ${n}`).toBe(true);
  });

  it("the eight shapes use real pieces, and the presets and rule shapes are well formed", () => {
    expect(SHAPES).toHaveLength(8);
    for (const s of SHAPES) for (const k of s.pieces) expect(PIECES.some((p) => p.key === k), `${s.key}: ${k}`).toBe(true);
    expect(new Set(ACTOR_PRESETS.map((p) => p.key)).size).toBe(ACTOR_PRESETS.length);
    expect(ACTOR_PRESETS.filter((p) => !p.thinks).map((p) => p.key)).toEqual(["site", "n8n", "telegram_bot", "workspace_bot", "staff"]);
    expect(RULE_SHAPES.map((r) => r.key)).toEqual(["ban", "banact", "once", "halt", "must", "mix", "time", "appr", "limit"]);
    expect(BREAK_ACTIONS).toHaveLength(8);
    for (const r of RULE_SHAPES) for (const t of tokens(r.sentence)) expect(r.slots.some((s) => s.key === t), `${r.key}: {${t}}`).toBe(true);
  });

  it("no name, price or number of the owner's business is in the catalog", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../src/core/pieces.ts"), "utf8");
    expect(source).not.toMatch(/https?:\/\//);
    expect(source).not.toMatch(/\$\s?\d|\d\s?\$/);
  });
});

describe("a sentence", () => {
  it("reads as plain Arabic with the chips filled in", () => {
    const orders = { key: "read", slots: { what: "الطلبات الجديدة", sys: "orders" } };
    expect(renderSentence(orders, ctx)).toBe("اقرا الطلبات الجديدة من نظام الطلبات");
    expect(renderSentence({ key: "search", slots: { what: "إعلانات المنافسين", sys: "web" } }, ctx)).toBe("دوّر على إعلانات المنافسين بالويب");
    expect(renderSentence({ key: "hand", slots: { actor: "sara", dur: "2h" }, otherwise: "بلّغني" }, ctx)).toBe("سلّم لسارة واستنّى «تم»، مهلة ساعتين");
    expect(renderSentence({ key: "hand", slots: { actor: "claude", dur: "1h" } }, ctx)).toBe("سلّم لـClaude واستنّى «تم»، مهلة ساعة");
  });

  it("shows «…» for a chip that is still empty, never a guess", () => {
    expect(renderSentence({ key: "read", slots: { sys: "orders" } }, ctx)).toBe("اقرا … من نظام الطلبات");
    expect(renderSentence({ key: "top" })).toBe("اختار أقوى … حسب …");
  });

  it("is cut into text and chips for the screen, and the small second line comes apart", () => {
    const { main, tail } = sentenceSegments({ key: "approve", slots: { text: "رفع الميزانية" }, otherwise: "وقّف" });
    expect(main.filter((s) => s.t === "slot")).toHaveLength(1);
    expect(lineText(main)).toBe("استنّى موافقتي على رفع الميزانية");
    expect(lineText(tail!)).toBe("وإذا رفضت: وقّف");
    expect(renderTail({ key: "approve", slots: { text: "x" } })).toBe("وإذا رفضت: …");
    expect(renderTail({ key: "read" })).toBeNull();
    expect(renderTail({ key: "post", slots: { what: "منشور", sys: "chat", mention: "sara" } }, ctx)).toBe("المنشن: سارة");
  });

  it("the wait goes to a clock time when there is one", () => {
    expect(renderSentence({ key: "wait", slots: { dur: "30m" } })).toBe("استنّى 30 دقيقة");
    expect(renderSentence({ key: "wait", slots: { until: "14:30" } })).toBe("استنّى لحد الساعة 14:30");
  });

  it("joins بـ and لـ to the word that follows", () => {
    expect(joinPrefix("بـ", "الويب")).toBe("بالويب");
    expect(joinPrefix("لـ", "الموقع")).toBe("للموقع");
    expect(joinPrefix("لـ", "سارة")).toBe("لسارة");
    expect(joinPrefix("لـ", "Claude")).toBe("لـClaude");
  });

  it("a long sentence is cut to 120 characters", () => {
    const long = "ا".repeat(300);
    expect(cutLabel(long).length).toBeLessThanOrEqual(120);
    expect(cutLabel("قصير")).toBe("قصير");
    const node = pieceToNode({ key: "ask", slots: { actor: "sara", text: "كلمة ".repeat(45) } }, { id: "s1", ctx });
    expect(node.label.length).toBeLessThanOrEqual(120);
    expect(NodeSchema.safeParse(node).success).toBe(true);
  });
});

describe("a piece and the node of the graph", () => {
  it("every piece, with its defaults, is saved as a node the schema accepts", () => {
    for (const d of [...PIECES, ...TRIGGERS]) {
      const { slots, otherwise } = defaultSlots(d.key);
      const node = pieceToNode({ key: d.key, slots, otherwise }, { id: `n_${d.key}` });
      const parsed = NodeSchema.safeParse(node);
      expect(parsed.success, `${d.key}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
      expect(node.piece).toBe(d.key);
      expect(node.type).toBe(d.node ?? "step");
      expect(node.label.length).toBeGreaterThan(0);
      expect(node.label.length).toBeLessThanOrEqual(120);
    }
  });

  it("a new piece arrives complete where a default makes sense, and says what is missing where it does not", () => {
    expect(defaultSlots("top").slots).toEqual({ n: "5", by: "التقييم" });
    expect(defaultSlots("notify").slots).toEqual({ how: "برنّة" });
    expect(defaultSlots("approve")).toEqual({ slots: {}, otherwise: "وقّف" });
    expect(defaultSlots("post").slots).toMatchObject({ mention: "none", sys: "workspace" });
    // the first ACTIVE system with the capability of the owner's own list
    expect(defaultSlots("read", ctx).slots.sys).toBe("orders");
    expect(defaultSlots("search", ctx).slots.sys).toBe("web");
    expect(validatePiece({ key: "read", ...defaultSlots("read", ctx) }, ctx).missing).toEqual(["what"]);
    expect(defaultSlots("nope")).toEqual({ slots: {} });
  });

  it("a piece goes to a node and comes back the same", () => {
    const piece = { key: "hand", slots: { actor: "sara", dur: "2h" }, otherwise: "بلّغني" };
    const node = pieceToNode(piece, { id: "s2", doer: { key: "sara", kind: "person" }, ctx });
    expect(node).toMatchObject({ id: "s2", type: "step", piece: "hand", slots: { actor: "sara", dur: "2h" }, otherwise: "بلّغني", executor: "person", assignee: "sara", permission: "green" });
    const back = nodeToPiece(node);
    expect(back).toMatchObject({ key: "hand", slots: { actor: "sara", dur: "2h" }, otherwise: "بلّغني", legacy: false, doer: { key: "sara", kind: "person" } });
  });

  it("any agent can do a piece, with no new code: executor agent, and the actor key is the assignee", () => {
    const node = pieceToNode({ key: "write", slots: { kind: "منشور" } }, { id: "s3", doer: { key: "some-new-agent", kind: "agent" } });
    expect(node).toMatchObject({ executor: "agent", assignee: "some-new-agent" });
    expect(NodeSchema.safeParse(node).success).toBe(true);
    expect(nodeToPiece(node).doer).toEqual({ key: "some-new-agent", kind: "agent" });
    // the site as doer is the executor «system» with the key «site»
    const site = pieceToNode({ key: "count", slots: { per: "يوم" } }, { id: "s4" });
    expect(site).toMatchObject({ executor: "system", assignee: "site" });
    expect(nodeToPiece(site).doer).toEqual({ key: "site", kind: "site" });
    expect(assigneeOfExecutor("agent")).toBeNull();
    expect(EXECUTORS).toContain("agent");
  });

  it("a piece nobody was chosen for keeps no executor (the task's own stands), and the approval is the owner's", () => {
    const read = pieceToNode({ key: "read", slots: { what: "x", sys: "orders" } }, { id: "s5" });
    expect(read.executor).toBeUndefined();
    expect(read.assignee).toBeUndefined();
    expect(pieceToNode({ key: "approve", slots: { text: "x" }, otherwise: "وقّف" }, { id: "s6" })).toMatchObject({ type: "approval", executor: "person", assignee: "owner", permission: "red" });
  });

  it("the permission only goes up: the object's own permission wins when it is stricter, and a piece never gets weaker", () => {
    const act = { key: "act", slots: { what: "x", sys: "orders" } };
    expect(pieceToNode(act, { id: "a" }).permission).toBe("yellow");
    expect(pieceToNode(act, { id: "a", objectPermission: "red" }).permission).toBe("red");
    expect(pieceToNode(act, { id: "a", objectPermission: "green" }).permission).toBe("yellow");
    expect(pieceToNode(act, { id: "a", objectPermission: "black" }).permission).toBe("black");
  });

  it("a legacy step (no `piece`) shows as free text, keeps its type and its doer, and is saved exactly as it was", () => {
    const legacy = { id: "x1", type: "condition" as const, label: "فوق نقطة التعادل؟", executor: "claude_mcp" as const };
    expect(NodeSchema.safeParse(legacy).success).toBe(true);
    const p = nodeToPiece(legacy);
    expect(p).toMatchObject({ key: "free", slots: { text: "فوق نقطة التعادل؟" }, legacy: true, type: "condition", doer: { key: "claude", kind: "agent" } });
    const again = pieceToNode(p, { id: "x1", type: p.type });
    expect(again.piece).toBeUndefined();
    expect(again.slots).toBeUndefined();
    expect(again.label).toBe("فوق نقطة التعادل؟");
    expect(again.type).toBe("condition");
    // a node that names a piece this build does not know is read as free text too
    expect(nodeToPiece({ type: "step", label: "جديد", piece: "from_the_future" }).legacy).toBe(true);
  });

  it("every seeded job still passes the strict graph schema (old tasks open as before)", async () => {
    const { SEED_WORKFLOWS } = await import("@/core/workflow");
    for (const s of SEED_WORKFLOWS) expect(GraphSchema.safeParse(s.graph).success, s.key).toBe(true);
    // and none of their nodes carries a piece: they are legacy, shown as free text
    for (const s of SEED_WORKFLOWS) for (const n of s.graph.nodes) expect(nodeToPiece(n).legacy).toBe(true);
  });
});

describe("the node schema grew only by what was asked", () => {
  const base = { id: "n1", type: "step" as const, label: "اقرا" };
  it("accepts `piece`, `slots` and `otherwise`, and a node without them", () => {
    expect(NodeSchema.safeParse(base).success).toBe(true);
    expect(NodeSchema.safeParse({ ...base, piece: "read", slots: { what: "x", sys: "orders" }, otherwise: "وقّف" }).success).toBe(true);
    expect(NodeSchema.safeParse({ ...base, executor: "agent", assignee: "gemini" }).success).toBe(true);
  });
  it("bounds them: a bad piece key, a bad slot key, 13 slots, a value over 300, an `otherwise` over 120", () => {
    expect(NodeSchema.safeParse({ ...base, piece: "Read Me" }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, slots: { "Bad Key": "x" } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, slots: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, "x"])) }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, slots: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, "x"])) }).success).toBe(true);
    expect(NodeSchema.safeParse({ ...base, slots: { a: "x".repeat(301) } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, otherwise: "x".repeat(121) }).success).toBe(false);
  });
  it("is still strict: a field that is not in the schema is refused, and the label is still 120 at most", () => {
    expect(NodeSchema.safeParse({ ...base, doer: "claude" }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, label: "x".repeat(121) }).success).toBe(false);
  });
});

describe("validatePiece refuses what must not be saved", () => {
  const read = { key: "read", slots: { what: "الطلبات", sys: "orders" } };

  it("accepts a complete piece", () => {
    expect(validatePiece(read, ctx)).toEqual({ ok: true, errors: [], missing: [] });
    expect(validatePiece({ key: "approve", slots: { text: "رفع الميزانية" }, otherwise: "وقّف" })).toMatchObject({ ok: true });
    expect(validatePiece({ key: "t_every", slots: { period: "ساعة", from: "10:00", to: "22:00" } })).toMatchObject({ ok: true });
  });

  it("a piece without its system", () => {
    const r = validatePiece({ key: "read", slots: { what: "الطلبات" } }, ctx);
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(["sys"]);
    expect(r.errors.join(" ")).toContain("ناقص");
  });

  it("a system that does not have the capability the piece needs, one that is off, and one that does not exist", () => {
    const r1 = validatePiece({ key: "post", slots: { what: "x", sys: "orders" } }, ctx);
    expect(r1.ok).toBe(false);
    expect(r1.errors.join(" ")).toContain("نظام الطلبات");
    expect(validatePiece({ key: "read", slots: { what: "x", sys: "off" } }, ctx).errors.join(" ")).toContain("مطفي");
    expect(validatePiece({ key: "read", slots: { what: "x", sys: "ghost" } }, ctx).errors.join(" ")).toContain("مش موجود");
    // with no table at all, the starter list answers the same way
    expect(validatePiece({ key: "search", slots: { what: "x", sys: "orders" } }).ok).toBe(false);
    expect(validatePiece({ key: "search", slots: { what: "x", sys: "web" } }).ok).toBe(true);
  });

  it("an unknown piece, a slot the piece does not have, and an «وإذا» it does not have", () => {
    expect(validatePiece({ key: "teleport" }).ok).toBe(false);
    expect(validatePiece({ key: "read", slots: { ...read.slots, colour: "red" } }, ctx).errors.join(" ")).toContain("colour");
    expect(validatePiece({ ...read, otherwise: "وقّف" }, ctx).errors.join(" ")).toContain("وإذا");
    // approve and hand and if need theirs; a choice outside the list is refused
    expect(validatePiece({ key: "approve", slots: { text: "x" } }).missing).toContain("otherwise");
    expect(validatePiece({ key: "approve", slots: { text: "x" }, otherwise: "اعمل شي غريب" }).ok).toBe(false);
  });

  it("a phone, an e-mail or a key in any chip — customer data is never put in a piece", () => {
    for (const bad of ["اتصل على 0944123456", "+963 944 123 456", "someone@example.com", "EAAB" + "x".repeat(30)]) {
      const r = validatePiece({ key: "ask", slots: { actor: "sara", text: bad } }, ctx);
      expect(r.ok, bad).toBe(false);
      expect(r.errors.join(" ")).toContain("رقم هاتف");
      // the value itself is never echoed back in the refusal
      expect(r.errors.join(" ")).not.toContain("0944");
      expect(r.errors.join(" ")).not.toContain("example.com");
    }
    expect(validatePiece({ key: "ask", slots: { actor: "sara", text: "اطلب التقرير" } }, ctx).ok).toBe(true);
  });

  it("numbers, times, durations, days and actors must be of their own kind", () => {
    expect(validatePiece({ key: "top", slots: { n: "0", by: "التقييم" } }).ok).toBe(false);
    expect(validatePiece({ key: "top", slots: { n: "خمسة", by: "التقييم" } }).ok).toBe(false);
    expect(validatePiece({ key: "top", slots: { n: "5", by: "حسب مزاجي" } }).ok).toBe(true); // an open pick: the owner's own words
    expect(validatePiece({ key: "t_daily", slots: { hours: "25:00" } }).ok).toBe(false);
    expect(validatePiece({ key: "t_daily", slots: { hours: "09:00,14:30" } }).ok).toBe(true);
    expect(validatePiece({ key: "t_every", slots: { period: "كل دقيقة", from: "10:00", to: "22:00" } }).ok).toBe(false);
    expect(validatePiece({ key: "t_days", slots: { days: "الأحد,الخميس", hours: "09:00" } }).ok).toBe(true);
    expect(validatePiece({ key: "t_days", slots: { days: "الخميس,يوم الغد", hours: "09:00" } }).ok).toBe(false);
    expect(validatePiece({ key: "t_once", slots: { day: "2026-12-01", hour: "09:00" } }).ok).toBe(true);
    expect(validatePiece({ key: "t_once", slots: { day: "next week", hour: "09:00" } }).ok).toBe(false);
    expect(validatePiece({ key: "hand", slots: { actor: "sara", dur: "3d" }, otherwise: "بلّغني" }, ctx).ok).toBe(false);
    expect(validatePiece({ key: "hand", slots: { actor: "nobody", dur: "1h" }, otherwise: "بلّغني" }, ctx).ok).toBe(false);
    expect(validatePiece({ key: "split", slots: { actors: "claude,sara", how: "بالتساوي" } }, ctx).ok).toBe(true);
    expect(validatePiece({ key: "split", slots: { actors: "claude,ghost", how: "بالتساوي" } }, ctx).ok).toBe(false);
  });

  it("a message for a person only goes to a person; the mention may be left out", () => {
    expect(validatePiece({ key: "draft", slots: { actor: "claude", where: "واتساب" } }, ctx).ok).toBe(false);
    expect(validatePiece({ key: "draft", slots: { actor: "sara", where: "واتساب" } }, ctx).ok).toBe(true);
    expect(validatePiece({ key: "post", slots: { what: "x", sys: "chat" } }, ctx).ok).toBe(true);
    expect(validatePiece({ key: "post", slots: { what: "x", sys: "chat", mention: "none" } }, ctx).ok).toBe(true);
  });

  it("a wait takes a duration or a clock time — not both, not neither", () => {
    expect(validatePiece({ key: "wait", slots: { dur: "1h" } }).ok).toBe(true);
    expect(validatePiece({ key: "wait", slots: { until: "09:30" } }).ok).toBe(true);
    expect(validatePiece({ key: "wait", slots: { dur: "1h", until: "09:30" } }).ok).toBe(false);
    expect(validatePiece({ key: "wait" }).ok).toBe(false);
    expect(validatePiece({ key: "wait", slots: { dur: "none" } }).ok).toBe(false);
  });

  it("a number test is read, and a typo in one is refused instead of read as words", () => {
    expect(parseCond("set:costPerOrder > 12")).toEqual({ kind: "metric", source: "set", key: "costPerOrder", op: ">", value: { num: 12 } });
    expect(parseCond("counter:likes < 5000")).toMatchObject({ kind: "metric", source: "counter", key: "likes", op: "<" });
    expect(parseCond("set:confirmRate < @floor")).toMatchObject({ value: { rule: "floor" } });
    expect(parseCond("لما الصرف يزيد")).toEqual({ kind: "words", text: "لما الصرف يزيد" });
    expect(parseCond("set:notAKey > 3")).toBeNull();
    expect(parseCond("set:spend >")).toBeNull();
    expect(parseCond("")).toBeNull();
    expect(formatCond({ source: "set", key: "spend", op: ">", value: 50 })).toBe("set:spend > 50");
    expect(parseCond(formatCond({ source: "counter", key: "likes", op: "<", value: "goal" }))).toMatchObject({ value: { rule: "goal" } });
    expect(validatePiece({ key: "filter", slots: { cond: "set:spend >" } }).ok).toBe(false);
    expect(validatePiece({ key: "filter", slots: { cond: "set:confirmRate < 60" } }).ok).toBe(true);
    expect(renderSentence({ key: "filter", slots: { cond: "set:confirmRate < 60" } })).toBe("خلّي بس اللي نسبة التأكيد أقل من 60");
    expect(SET_KEYS).toContain("confirmRate");
  });

  it("a metric is a number of the set, a watch metric or a counter", () => {
    expect(validatePiece({ key: "calc", slots: { metric: "costPerOrder" } }).ok).toBe(true);
    expect(validatePiece({ key: "calc", slots: { metric: "counter:likes" } }).ok).toBe(true);
    expect(validatePiece({ key: "calc", slots: { metric: "whatever" } }).ok).toBe(false);
  });

  it("the free text needs its words", () => {
    expect(validatePiece({ key: "free", slots: { text: "اعمل شي" } }).ok).toBe(true);
    expect(validatePiece({ key: "free", slots: {} }).ok).toBe(false);
  });
});

describe("«شو بعدها؟»", () => {
  it("gives the first three of the row, and the first row at the start of a chain", () => {
    expect(suggestNext("read")).toEqual(["filter", "calc", "count"]);
    expect(suggestNext("approve")).toEqual(["act", "publish", "post"]);
    expect(suggestNext(null)).toEqual(["read", "search", "watch"]);
    expect(suggestNext(undefined, { limit: 4 })).toEqual(["read", "search", "watch", "hand"]);
    expect(suggestNext("t_daily")).toEqual(["read", "search", "watch"]);
    expect(suggestNext("from_the_future")).toEqual(["read", "search", "watch"]);
  });

  it("leaves out a piece no system of the owner could carry out, and the next one of the row takes its place", () => {
    expect(suggestNext("start", { capabilities: ["search", "msg"], limit: 3 })).toEqual(["search", "hand"]);
    expect(suggestNext("top", { capabilities: [] })).toEqual(["approve", "deep"]);
    expect(suggestNext("write", { capabilities: ["post"] })).toEqual(["approve", "hand", "post"]);
  });
});

describe("what an agent reads", () => {
  it("says what to do, the «وإذا…», the way out when the system is unreachable, and never to touch customer data", () => {
    const text = instructionFor({ key: "approve", slots: { text: "رفع الميزانية" }, otherwise: "وقّف" });
    expect(text).toContain("استنّى موافقتي على رفع الميزانية");
    expect(text).toContain("وإذا رفضت: وقّف");
    expect(text).toContain("اسم زبون");
    const read = instructionFor({ key: "read", slots: { what: "الطلبات", sys: "orders" } }, ctx);
    expect(read).toContain("اقرا الطلبات من نظام الطلبات");
    expect(read).toContain("وما تخمّن");
    expect(read).toContain("نظام الطلبات");
    expect(instructionFor({ key: "teleport" })).toBe("");
  });

  it("every piece has an instruction an agent can read", () => {
    for (const d of PIECES) {
      const { slots, otherwise } = defaultSlots(d.key);
      const t = instructionFor({ key: d.key, slots, otherwise });
      expect(t.startsWith("المطلوب: "), d.key).toBe(true);
      expect(t.length, d.key).toBeGreaterThan(40);
    }
  });
});

describe("the definition of a piece is data", () => {
  it("is found by key, and the free text is not one of the tray's", () => {
    expect(pieceDef("read")?.family).toBe("get");
    expect(pieceDef("free")?.hidden).toBe(true);
    expect(pieceDef("t_daily")?.family).toBe("start");
    expect(pieceDef("nope")).toBeUndefined();
    expect(PIECES.some((p) => p.hidden)).toBe(false);
  });
});

describe("the migration (20261130100000_lego_foundation)", () => {
  const sql = fs.readFileSync(path.resolve(__dirname, "../prisma/migrations/20261130100000_lego_foundation/migration.sql"), "utf8");

  it("is additive: it creates and adds, and never drops, renames or empties anything", () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bRENAME\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bDELETE\b/i);
    expect(sql).not.toMatch(/ALTER COLUMN/i);
    // the only table it alters is Actor, and only by adding columns that have a default or can be empty
    expect([...sql.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1])).toEqual(["Actor"]);
    expect(sql).toMatch(/ADD COLUMN\s+"look" JSONB,/);
    expect(sql).toMatch(/ADD COLUMN\s+"preset" TEXT,/);
    expect(sql).toMatch(/ADD COLUMN\s+"thinks" BOOLEAN NOT NULL DEFAULT false/);
    // the one UPDATE: the existing agents that are models think; the site itself does not
    expect([...sql.matchAll(/^UPDATE "(\w+)"/gm)].map((m) => m[1])).toEqual(["Actor"]);
    expect(sql).toContain(`WHERE "kind" = 'agent' AND "key" <> 'site'`);
  });

  it("creates the seven tables", () => {
    for (const t of ["SystemRow", "SystemObject", "ActorReach", "SlotValue", "SentenceRule", "Goal", "CounterDay"]) expect(sql).toContain(`CREATE TABLE "${t}"`);
  });

  it("seeds exactly the starter systems of the catalog, with their capabilities, and nothing else", () => {
    const inserts = [...sql.matchAll(/^\s+\('sys_(\w+)', '(\w+)', '([^']+)', '(\w+)', ARRAY\[([^\]]*)\]::TEXT\[\], true, (\d+),/gm)];
    // the 26 of the foundation; n8n and the web's «read» came with L23 (their own migration)
    const first = STARTER_SYSTEMS.slice(0, 26).map((s) => (s.key === "web" ? { ...s, capabilities: ["search"] } : s));
    expect(inserts).toHaveLength(first.length);
    inserts.forEach((m, i) => {
      const s = first[i]!;
      expect(m[2]).toBe(s.key);
      expect(m[3]).toBe(s.name);
      expect(m[4]).toBe(s.icon);
      expect(m[5]!.split(",").map((x) => x.trim().replace(/'/g, ""))).toEqual([...s.capabilities]);
      expect(Number(m[6])).toBe(i + 1);
    });
    expect(sql).toContain(`ON CONFLICT ("key") DO NOTHING`);
    expect([...sql.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1])).toEqual(["SystemRow"]);
  });

  it("the schema has the models and the columns the migration makes", () => {
    const schema = fs.readFileSync(path.resolve(__dirname, "../prisma/schema.prisma"), "utf8");
    for (const m of ["SystemRow", "SystemObject", "ActorReach", "SlotValue", "SentenceRule", "Goal", "CounterDay"]) expect(schema).toMatch(new RegExp(`^model ${m} \\{`, "m"));
    const actor = /^model Actor \{[\s\S]*?^\}/m.exec(schema)![0];
    for (const f of ["preset", "thinks", "look"]) expect(actor).toMatch(new RegExp(`\\b${f}\\b`));
  });
});
