/**
 * LEGO · L7 — the rules as sentences: the grammar, the conflict check (a rule that contradicts another is refused and the other is named), what an agent reads through get_rules, and what the site can check itself.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { handleRpc } from "@/core/mcp-rpc";
import { RULE_SHAPES } from "@/core/pieces";
import { findConflicts, messageViolations, onceViolation, parseWindow, renderRule, ruleForAgent, ruleSegments, shapeOf, timeAllows, toneOf, validateRule, type RuleLike } from "@/core/sentence-rules";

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
vi.mock("@/server/rules", async (orig) => ({ ...(await orig<typeof import("@/server/rules")>()), getRules: async () => ({ version: 3, updatedAt: "x", rules: {}, text: {}, missing: [] }) }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/rules", useSearchParams: () => new URLSearchParams() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined }) }));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mapGoals, mapRules, ruleShapes } from "@/lego/adapter-rules";
import { GoalStrip, LegoRulesScreen } from "@/lego/rules";
import type { RuleView } from "@/server/sentence-rules";
import type { GoalView } from "@/server/goals";
import { RuleRefused, copySentenceRule, createSentenceRule, deleteSentenceRule, listSentenceRules, sentencesForAgents, updateSentenceRule } from "@/server/sentence-rules";
import { TOOLS } from "@/server/mcp/tools";

const seg = (o: Record<string, string>) => Object.entries(o).map(([slot, value]) => ({ slot, value }));
const R = (kind: string, words: Record<string, string>, over: Partial<RuleLike> = {}): RuleLike => ({ id: null, key: null, kind, segs: seg(words), then: null, scope: "all", enabled: true, ...over });
const ban = (value: string, over: Partial<RuleLike> = {}) => R("ban", { kind: "المحتوى", field: "فيه", value }, over);
const must = (value: string, how = "يكون فيها", target = "كل رسالة") => R("must", { target, how, value });
const NOW = new Date("2026-11-30T10:00:00Z"); // 13:00 on the Amman clock (UTC+3 all year since 2022)

describe("the grammar", () => {
  it("the nine shapes of A.7 have a tone: red for ممنوع and وقّف, green for لازم, gold for approval, time and limits", () => {
    expect(RULE_SHAPES.map((r) => `${r.key}:${r.tone}`)).toEqual(["ban:red", "banact:red", "once:red", "halt:red", "must:green", "mix:green", "time:gold", "appr:gold", "limit:gold"]);
    expect(toneOf("must")).toBe("green");
    expect(toneOf("nope")).toBe("gold");
    expect(shapeOf("appr")!.sentence).toBe("{what} لازم بموافقتي");
  });

  it("a rule reads as one plain sentence, its words as chips, «وإذا انكسرت» apart; an empty word is «…»", () => {
    expect(renderRule("ban", seg({ kind: "الرسائل والمنشورات", field: "بلده", value: "X" }))).toBe("ممنوع الرسائل والمنشورات اللي بلده X");
    expect(renderRule("once", seg({ what: "نفس الفيديو", period: "أسبوع" }))).toBe("ممنوع يتكرر نفس الفيديو خلال أسبوع");
    expect(renderRule("appr", seg({ what: "حملة جديدة" }))).toBe("حملة جديدة لازم بموافقتي");
    expect(renderRule("must", seg({ target: "كل رسالة" }))).toBe("لازم كل رسالة … …");
    const { verb, main, tail } = ruleSegments("time", seg({ what: "النشر على الصفحات", window: "10:00-22:00" }), "اسألني");
    expect(verb).toBe("");
    expect(main.filter((s) => s.t === "slot")).toHaveLength(2);
    expect(tail[1]).toMatchObject({ t: "slot", value: "اسألني", display: "اسألني" });
    expect(ruleSegments("ban", [], null).tail[1]).toMatchObject({ value: null, display: "…" });
    expect(renderRule("nope", [])).toBe("");
  });
});

describe("is it sound", () => {
  it("accepts a sound rule and says in words what is wrong with the rest", () => {
    expect(validateRule(ban("كلمة"))).toBeNull();
    expect(validateRule({ ...ban("x"), then: "اسألني" })).toBeNull();
    expect(validateRule({ ...ban("x"), then: "اعمل شي غريب" })).toContain("وإذا انكسرت");
    expect(validateRule({ ...ban("x"), scope: "BAD SCOPE" })).toContain("النطاق");
    expect(validateRule({ ...ban(""), scope: "all" })).toContain("فاضية");
    expect(validateRule({ kind: "ban", segs: seg({ colour: "red" }), scope: "all" })).toContain("خانة مش من هالقاعدة");
    expect(validateRule(R("time", { what: "تغييرات الحملات", window: "بكرا" }))).toContain("من ساعة لساعة");
    expect(validateRule(R("time", { what: "تغييرات الحملات", window: "10:00-22:00" }))).toBeNull();
    expect(validateRule(R("mix", { percent: "150", what: "المصادر", value: "x" }))).toContain("1 لـ 100");
    expect(validateRule(R("mix", { percent: "50", what: "المصادر", value: "x" }))).toBeNull();
  });

  it("reads a window: 10:00-22:00, «من 10 لـ 22», Arabic digits, overnight; never an empty one", () => {
    expect(parseWindow("10:00-22:00")).toEqual({ from: 600, to: 1320 });
    expect(parseWindow("من 9:30 لـ 17:00")).toEqual({ from: 570, to: 1020 });
    expect(parseWindow("من ١٠ إلى ٢٢")).toEqual({ from: 600, to: 1320 });
    expect(parseWindow("22:00-06:00")).toEqual({ from: 1320, to: 360 });
    expect(parseWindow("10:00-10:00")).toBeNull();
    expect(parseWindow("25:00-26:00")).toBeNull();
    expect(parseWindow("بكرا")).toBeNull();
  });
});

describe("conflicts: a rule that contradicts another is refused, and the other is named", () => {
  it("the same rule again", () => {
    const a = ban("كلمة", { id: "r1" });
    const c = findConflicts(ban("كلمة"), [a]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ with: "r1" });
    expect(c[0]!.reason).toContain("موجودة مسبقاً");
    expect(c[0]!.reason).toContain("ممنوع المحتوى اللي فيه كلمة");
    // another word, another shape, another scope are not the same rule
    expect(findConflicts(ban("كلمة تانية"), [a])).toEqual([]);
    expect(findConflicts(ban("كلمة", { scope: "daily" }), [{ ...a, scope: "weekly" }])).toEqual([]);
    // a rule for one task that says what «all» already says is not a contradiction: it is narrower, and allowed
    expect(findConflicts(ban("كلمة", { scope: "daily" }), [a])).toEqual([]);
    // but a word banned for one task and required for all of them contradicts (the scopes meet)
    expect(findConflicts(ban("رابط", { scope: "daily" }), [{ ...must("رابط"), id: "m9" }])).toHaveLength(1);
  });

  it("a word asked for and banned: «لازم … يكون فيها X» against «ممنوع … X» (either way round)", () => {
    const m = must("رابط", "يكون فيها");
    expect(findConflicts(ban("رابط"), [{ ...m, id: "m1" }])[0]!.reason).toContain("نفس الكلمة مطلوبة وممنوعة");
    expect(findConflicts(m, [{ ...ban("رابط"), id: "b1" }])[0]).toMatchObject({ with: "b1" });
    expect(findConflicts(ban("رابط"), [{ ...must("رابط", "تكون بصيغة"), id: "m2" }])).toEqual([]);
    expect(findConflicts(ban("كلمة"), [{ ...m, id: "m1" }])).toEqual([]);
  });

  it("two time windows for the same thing that never meet: nothing would ever be allowed", () => {
    const a = R("time", { what: "الرسائل للفريق", window: "10:00-12:00" }, { id: "t1" });
    expect(findConflicts(R("time", { what: "الرسائل للفريق", window: "14:00-16:00" }), [a])[0]!.reason).toContain("ما بيلتقوا");
    expect(findConflicts(R("time", { what: "الرسائل للفريق", window: "11:00-16:00" }), [a])).toEqual([]);
    expect(findConflicts(R("time", { what: "النشر على الصفحات", window: "14:00-16:00" }), [a])).toEqual([]);
    // an overnight window meets a morning one
    expect(findConflicts(R("time", { what: "الرسائل للفريق", window: "22:00-11:00" }), [a])).toEqual([]);
  });

  it("two «لازم N٪» for the same thing that add up to more than 100٪", () => {
    const a = R("mix", { percent: "60", what: "المصادر", value: "أ" }, { id: "x1" });
    expect(findConflicts(R("mix", { percent: "50", what: "المصادر", value: "ب" }), [a])[0]!.reason).toContain("110٪");
    expect(findConflicts(R("mix", { percent: "40", what: "المصادر", value: "ب" }), [a])).toEqual([]);
    expect(findConflicts(R("mix", { percent: "50", what: "الأفكار", value: "ب" }), [a])).toEqual([]);
  });

  it("a rule that is switched off does not conflict; a rule never conflicts with itself", () => {
    expect(findConflicts(ban("كلمة"), [{ ...ban("كلمة"), id: "off", enabled: false }])).toEqual([]);
    expect(findConflicts({ ...ban("كلمة"), id: "me" }, [{ ...ban("كلمة"), id: "me" }])).toEqual([]);
  });
});

describe("what the site can check itself", () => {
  it("a time window: allowed inside, refused outside with the time it opens, an overnight window, other things untouched, a switched-off rule ignored", () => {
    const rules = [R("time", { what: "الرسائل للفريق", window: "14:00-16:00" })];
    expect(timeAllows(rules, "الرسائل للفريق", NOW)).toMatchObject({ ok: false, opensAt: "14:00" });
    expect(timeAllows(rules, "الرسائل للفريق", new Date("2026-11-30T12:00:00Z"))).toEqual({ ok: true }); // 15:00 Amman
    expect(timeAllows(rules, "النشر على الصفحات", NOW)).toEqual({ ok: true });
    expect(timeAllows([{ ...rules[0]!, enabled: false }], "الرسائل للفريق", NOW)).toEqual({ ok: true });
    const night = [R("time", { what: "تغييرات الحملات", window: "22:00-06:00" })];
    expect(timeAllows(night, "تغييرات الحملات", NOW).ok).toBe(false);
    expect(timeAllows(night, "تغييرات الحملات", new Date("2026-11-30T22:30:00Z"))).toEqual({ ok: true }); // 01:30 Amman
    // a rule for one task does not stop another
    expect(timeAllows([R("time", { what: "الرسائل للفريق", window: "14:00-16:00" }, { scope: "weekly" })], "الرسائل للفريق", NOW, "daily")).toEqual({ ok: true });
    expect(timeAllows([R("time", { what: "الرسائل للفريق", window: "14:00-16:00" }, { scope: "weekly" })], "الرسائل للفريق", NOW, "weekly").ok).toBe(false);
  });

  it("a repeat inside a period: the same thing done lately is refused, an older one is not, another thing is not", () => {
    const rules = [R("once", { what: "نفس المنتج", period: "يوم" })];
    const hours = (n: number) => new Date(NOW.getTime() - n * 3_600_000);
    expect(onceViolation(rules, "نفس المنتج", [hours(5)], NOW)).toBe(rules[0]);
    expect(onceViolation(rules, "نفس المنتج", [hours(30)], NOW)).toBeNull();
    expect(onceViolation(rules, "نفس الفكرة", [hours(1)], NOW)).toBeNull();
    expect(onceViolation(rules, "نفس المنتج", [], NOW)).toBeNull();
    expect(onceViolation([R("once", { what: "نفس الفيديو", period: "أسبوع" })], "نفس الفيديو", [new Date(NOW.getTime() - 6 * 86_400_000)], NOW)).not.toBeNull();
  });

  it("the shape of a message: must contain, must end with — for the target it names only", () => {
    const rules = [must("رابط التتبع"), must("شكراً", "يخلص مع"), must("x", "يكون فيها", "كل منشور")];
    expect(messageViolations("طلبك وصل. رابط التتبع: x — شكراً", rules, "كل رسالة")).toEqual([]);
    expect(messageViolations("طلبك وصل", rules, "كل رسالة")).toHaveLength(2);
    // it has the link but does not END with the thanks: only that one is broken
    expect(messageViolations("ما في رابط التتبع هون، شكراً لك", rules, "كل رسالة").map((r) => valuesOf(r))).toEqual([["كل رسالة", "يخلص مع", "شكراً"]]);
    expect(messageViolations("شكراً", rules, "كل رسالة")).toHaveLength(1);
    expect(messageViolations("أي نص", rules, "كل منشور")).toHaveLength(1);
  });
});
const valuesOf = (r: RuleLike) => r.segs.map((s) => s.value);

describe("the server: make, change, copy, delete — and refuse what contradicts", () => {
  const owner = { type: "user" as const, id: "u1" };
  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.audits.length = 0;
  });
  const body = (kind: string, words: Record<string, string>, over: object = {}) => ({ kind, segs: seg(words), ...over });

  it("makes a rule in order, and the list is in order", async () => {
    const a = await createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه", value: "كلمة" }, { then: "ارفضه وكمّل" }) as never, owner);
    const b = await createSentenceRule(body("appr", { what: "حملة جديدة" }) as never, owner);
    expect(a).toMatchObject({ kind: "ban", scope: "all", enabled: true, order: 0, then: "ارفضه وكمّل", source: "ui" });
    expect(b.order).toBe(1);
    expect((await listSentenceRules()).map((r) => r.kind)).toEqual(["ban", "appr"]);
    expect(h.audits).toEqual(["rule.sentence_create", "rule.sentence_create"]);
  });

  it("refuses a rule that is not sound, one with a customer's data, and one that contradicts a rule that is on — naming it", async () => {
    await createSentenceRule(body("must", { target: "كل رسالة", how: "يكون فيها", value: "رابط" }) as never, owner);
    await expect(createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه" }) as never, owner)).rejects.toBeInstanceOf(RuleRefused);
    await expect(createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه", value: "اتصل 0944123456" }) as never, owner)).rejects.toThrow(/هاتف/);
    const e = await createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه", value: "رابط" }) as never, owner).catch((x) => x);
    expect(e).toBeInstanceOf(RuleRefused);
    expect(e.conflicts).toHaveLength(1);
    expect(e.message).toContain("لازم كل رسالة يكون فيها رابط");
    expect((await listSentenceRules()).length).toBe(1);
  });

  it("a word changed is checked as a whole; a switch ON is checked, a switch OFF is not; a copy is born switched off and repeats until a word changes", async () => {
    const m = await createSentenceRule(body("must", { target: "كل رسالة", how: "يكون فيها", value: "رابط" }) as never, owner);
    const b = await createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه", value: "كلمة" }) as never, owner);
    // changing the banned word to the required one contradicts
    await expect(updateSentenceRule(b.id, { segs: seg({ kind: "المحتوى", field: "فيه", value: "رابط" }) }, owner)).rejects.toBeInstanceOf(RuleRefused);
    expect((await listSentenceRules()).find((r) => r.id === b.id)!.segs.find((s) => s.slot === "value")!.value).toBe("كلمة");
    // off, then change, then on
    await updateSentenceRule(b.id, { enabled: false }, owner);
    await updateSentenceRule(b.id, { segs: seg({ kind: "المحتوى", field: "فيه", value: "رابط" }) }, owner);
    await expect(updateSentenceRule(b.id, { enabled: true }, owner)).rejects.toBeInstanceOf(RuleRefused);
    // the scope narrows it to one task: still overlaps «all»
    await expect(updateSentenceRule(b.id, { enabled: true, scope: "daily" }, owner)).rejects.toBeInstanceOf(RuleRefused);
    const c = (await copySentenceRule(m.id, owner))!;
    expect(c).toMatchObject({ kind: "must", enabled: false, order: 2 });
    await expect(updateSentenceRule(c.id, { enabled: true }, owner)).rejects.toThrow(/موجودة مسبقاً/);
    expect(await updateSentenceRule(c.id, { segs: seg({ target: "كل رسالة", how: "يكون فيها", value: "رابط التتبع" }), enabled: true }, owner)).toMatchObject({ enabled: true });
    expect(await updateSentenceRule("ghost", { enabled: false }, owner)).toBeNull();
    expect(await copySentenceRule("ghost", owner)).toBeNull();
  });

  it("deletes a rule (and says so in the log); the owner can take it back by sending it again", async () => {
    const a = await createSentenceRule(body("appr", { what: "حملة جديدة" }) as never, owner);
    expect(await deleteSentenceRule(a.id, owner)).toBe(true);
    expect(await deleteSentenceRule(a.id, owner)).toBe(false);
    expect(await listSentenceRules()).toEqual([]);
    expect(h.audits).toContain("rule.sentence_delete");
    const back = await createSentenceRule({ kind: a.kind, segs: a.segs, then: a.then, scope: a.scope, enabled: a.enabled } as never, owner);
    expect(back.kind).toBe("appr");
  });

  it("an agent reads only the rules that are ON, as sentences with «وإذا انكسرت» — through get_rules (additive `sentences`)", async () => {
    await createSentenceRule(body("ban", { kind: "المحتوى", field: "فيه", value: "كلمة" }, { then: "ارفضه وكمّل", scope: "daily" }) as never, owner);
    const off = await createSentenceRule(body("appr", { what: "حملة جديدة" }) as never, owner);
    await updateSentenceRule(off.id, { enabled: false }, owner);
    expect(await sentencesForAgents()).toEqual([{ key: null, kind: "ban", sentence: "ممنوع المحتوى اللي فيه كلمة", then: "ارفضه وكمّل", scope: "daily", enabled: true }]);
    const r = (await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_rules", arguments: {} } }, TOOLS, { tokenId: "t", tokenName: "T", actor: { type: "agent", id: "mcp:T" }, actorKey: "claude" }, { name: "t", version: "1" })).body as { result: { structuredContent: any } };
    expect(r.result.structuredContent.sentences).toHaveLength(1);
    expect(r.result.structuredContent.sentences[0].sentence).toBe("ممنوع المحتوى اللي فيه كلمة");
    // the campaign numbers are still there, untouched
    expect(r.result.structuredContent.version).toBe(3);
    expect(ruleForAgent(R("appr", { what: "x" }, { key: "k1" }))).toMatchObject({ key: "k1", sentence: "x لازم بموافقتي" });
  });

  it("the doors are the owner's only and the demo changes nothing; the campaign engine is not imported", () => {
    for (const f of ["src/app/api/rules/sentences/route.ts", "src/app/api/rules/sentences/[id]/route.ts"]) {
      const src = fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
      expect(src, f).toContain('requireCapability("owner_only")');
    }
    expect(fs.readFileSync(path.resolve(__dirname, "../src/app/api/rules/sentences/[id]/route.ts"), "utf8")).toContain("isDemo(process.env) || caller.demo");
    for (const f of ["src/core/sentence-rules.ts", "src/server/sentence-rules.ts"]) expect(fs.readFileSync(path.resolve(__dirname, "..", f), "utf8"), f).not.toMatch(/^import .*(rules-v2|"\.\/rules"|"\.\.\/server\/rules")/m);
  });
});


// ───────────────────────────── LEGO PARITY · P3-3: the rules screen and the goals strip like the mockup ─────────────────────────────

const view = (over: Partial<RuleView> & { kind: string; segs: { slot: string; value: string }[] }): RuleView => ({ id: "r1", key: null, then: null, scope: "all", enabled: true, order: 0, source: "ui", ...over });
const BAN = view({ kind: "ban", segs: seg({ kind: "المحتوى", field: "بلده", value: "الهند" }), then: "ارفضه وكمّل" });
const MIX = view({ id: "r2", kind: "mix", segs: seg({ percent: "50", what: "المصادر", value: "عربية" }), then: "كمّل من غيره", scope: "morning" });
const TIME = view({ id: "r3", kind: "time", segs: seg({ what: "أي قطعة بدها موافقتي", window: "14:00-23:00" }), enabled: false });

describe("P3-3 · mapRules", () => {
  it("nothing to map keeps the empty shape; the nine shapes come from the site's own", () => {
    expect(mapRules({ rules: [], jobs: [] })).toEqual({ rules: [], RS: {}, VAL: {}, THEN: [], tasks: [] });
    const RS = ruleShapes();
    expect(Object.keys(RS)).toEqual(RULE_SHAPES.map((r) => r.key));
    expect(RS.ban).toMatchObject({ n: "ممنوع شي معيّن", ic: "prohibit", col: "no" });
    expect(RS.must!.col).toBe("yes");
    expect(RS.appr!.col).toBe("ask");
    // a new rule starts with the first words and the free ones empty («…»)
    const mk = RS.ban!.mk();
    expect(mk.map((g) => (typeof g === "string" ? g : g.v)).join("")).toBe("ممنوع المحتوى اللي بلده …");
  });
  it("a rule becomes the mockup's card: chips with the slot, the percent as «50%», the window as «بين …», hits only when the log was read", () => {
    const d = mapRules({ rules: [BAN, MIX, TIME], jobs: [{ key: "morning", name: "جولة الصبح" }], catches: { r1: 3, r2: 0 } });
    expect(d.rules.map((r) => [r.kind, r.on, r.scope, r.hits])).toEqual([["ban", true, "all", 3], ["mix", true, "morning", 0], ["time", false, "all", 0]]);
    expect(d.tasks).toEqual([{ id: "morning", n: "جولة الصبح" }]);
    expect(d.THEN).toContain("اسألني");
    const text = (i: number) => d.rules[i]!.seg.map((g) => (typeof g === "string" ? g : g.v)).join("");
    expect(text(0)).toBe("ممنوع المحتوى اللي بلده الهند");
    expect(text(1)).toBe("لازم 50% على الأقل من المصادر تكون عربية");
    expect(text(2)).toBe("أي قطعة بدها موافقتي بس بين 14:00 و23:00");
    const chips = d.rules[0]!.seg.filter((g) => typeof g !== "string");
    expect(chips.map((g) => (g as { slot: string }).slot)).toEqual(["kind", "field", "value"]);
    // «ممنوع … اللي بلده» suggests the words of that field for the last chip
    expect((chips[2] as { o?: string[]; dep?: number }).o).toEqual(["الهند", "أي بلد مش عربي", "الصين"]);
    expect(d.rules[0]!.segs).toEqual(BAN.segs);
    expect(d.rules[0]!.thenRaw).toBe("ارفضه وكمّل");
  });
  it("the counter is the site's key-or-id count of today: not known stays undefined (the screen writes «—»)", () => {
    expect(mapRules({ rules: [BAN], jobs: [] }).rules[0]!.hits).toBeUndefined();
    expect(mapRules({ rules: [view({ ...BAN, key: "ban-in" })], jobs: [], catches: { "ban-in": 2, r1: 1 } }).rules[0]!.hits).toBe(3);
  });
  it("a rule without «وإذا انكسرت» is not given one", () => {
    expect(mapRules({ rules: [view({ ...BAN, then: null })], jobs: [] }).rules[0]!.then).toBe("");
  });
});

const bounds = { from: "2026-11-29", to: "2026-12-05", days: 7 };
const goalView = (over: Partial<GoalView> = {}): GoalView =>
  ({ id: "g1", key: "likes", name: "لايك", counts: "likes", unit: "لايك", target: 5000, period: "week", scope: "all", ifBehind: "plan", ifBehindTask: null, enabled: true, order: 0, source: "counter", plan: null, reading: { reached: 1180, expected: 1500, left: 3820, neededPerDay: 780, perDay: 562, daysLeft: 4.9, fraction: 0.236, state: "behind", bounds }, ...over }) as GoalView;

describe("P3-3 · mapGoals", () => {
  it("the goal is the mockup's, the numbers are the site's reading; unknown is null and the line is «—»", () => {
    const d = mapGoals({ goals: [goalView(), goalView({ key: "orders", counts: "confirmed", unit: null, name: "طلبات مؤكدة", reading: { reached: null, expected: null, left: null, neededPerDay: null, perDay: null, daysLeft: 4.9, fraction: null, state: "unknown", bounds } })], now: NOW });
    expect(d.goals[0]).toMatchObject({ id: "likes", per: "أسبوعي", target: "5000", unit: "لايك", on: "كل المنتجات", got: 1180, ifb: "اقترح خطة", key: "likes", counts: "likes" });
    expect(d.goals[0]!.calc).toMatchObject({ st: "behind", got: 1180, exp: 1500, T: 5000, P: 7 });
    expect(d.goals[0]!.calc!.line).toBe("لازم 780 باليوم، وإحنا على 562");
    expect(d.goals[1]).toMatchObject({ got: null, unit: "طلبات مؤكدة" });
    expect(d.goals[1]!.calc).toMatchObject({ st: "unknown", got: null, pct: 0, line: "—" });
    expect(d.canEdit).toBeUndefined();
  });
  it("a daily goal says what is left of the day", () => {
    const d = mapGoals({ goals: [goalView({ period: "day", target: 100, reading: { reached: 40, expected: 20, left: 60, neededPerDay: 60, perDay: 40, daysLeft: 0.6, fraction: 0.4, state: "ahead", bounds: { from: "2026-11-30", to: "2026-11-30", days: 1 } } })], now: NOW });
    expect(d.goals[0]!.calc!.line).toBe("باقي 60 لآخر اليوم");
    expect(d.goals[0]!.per).toBe("يومي");
  });
});

describe("P3-3 · the live moves", () => {
  it("freshCatches in the lego screen is the kit's, line for line", async () => {
    const { freshCatches: mine } = await import("@/lego/rules/rules-screen");
    const { freshCatches: kit } = await import("@/components/ui/motion/rules-motion");
    const now = Date.parse("2026-11-30T10:00:00Z");
    const all = [0, 5_000, 11_000, 13_000, -4_000].map((d, i) => ({ id: `c${i}`, rule: "r1", message: "m", at: new Date(now - d).toISOString() }));
    expect(mine(all, now, new Set(["c1"]))).toEqual(kit(all, now, new Set(["c1"])));
    expect(mine(all, now).map((c) => c.id)).toEqual(kit(all, now).map((c) => c.id));
  });
});

describe("P3-3 · the screens render the mockup's markup", () => {
  it("the rules screen: the title, the live strip, the new-rule button, a card per rule with its chips, the counter and the switch", () => {
    const html = renderToStaticMarkup(createElement(LegoRulesScreen, { rules: [BAN, TIME], jobs: [], canEdit: true }));
    expect(html).toContain("<h1>القواعد</h1>");
    expect(html).toContain("1 قاعدة شغّالة، وبتتفحص لحالها بكل مهمة");
    expect(html).toContain('class="rlive"');
    expect(html).toContain("القواعد بتحرس كل تشغيل");
    expect(html).toContain("قاعدة جديدة");
    expect(html).toContain("pc r-no");
    expect(html).toContain("pc r-ask off");
    expect(html).toContain('class="scanw"');
    expect(html).toContain('class="chip"');
    expect(html).toContain("<b>ممنوع </b>");
    expect(html).toContain("موقّفة");
    expect(html).toContain('class="tg on"');
    expect(html).toContain('data-tour="sentences"');
    // before the first answer of the run log the count is «—», never 0
    expect(html).toContain("—");
    expect(html).not.toContain("ما انكسرت اليوم");
  });
  it("no rules: the empty state; a viewer who cannot edit gets no button and no live chips", () => {
    const html = renderToStaticMarkup(createElement(LegoRulesScreen, { rules: [], jobs: [], canEdit: false }));
    expect(html).toContain("ما في قواعد لسا");
    expect(html).not.toContain("قاعدة جديدة");
    expect(html).not.toContain('class="rlive"');
    const ro = renderToStaticMarkup(createElement(LegoRulesScreen, { rules: [BAN], jobs: [], canEdit: false }));
    expect(ro).not.toContain('<button type="button" class="chip"');
  });
  it("the goals strip: «أهدافنا», the sentence chips, the number, the pill, the bar with the pace tick, the line, «وإذا تأخرنا» and «كيف نوصل؟» for the owner", () => {
    const d = mapGoals({ goals: [goalView()], now: NOW, canEdit: true, edit: { counts: [["likes", "عدّاد: likes"]], tasks: [], products: [] } });
    const html = renderToStaticMarkup(createElement(GoalStrip, { goals: d }));
    expect(html).toContain("<h2>أهدافنا</h2>");
    expect(html).toContain("<b>هدف</b>");
    expect(html).toContain("gl s-bad");
    expect(html).toContain("1,180");
    expect(html).toContain("متأخرين");
    expect(html).toContain('class="bar"');
    expect(html).toContain("<s ");
    expect(html).toContain("لازم 780 باليوم، وإحنا على 562");
    expect(html).toContain("وإذا تأخرنا:");
    expect(html).toContain("كيف نوصل؟");
    expect(html).toContain("هدف</button>");
    // a viewer who cannot edit sees the numbers only; with no goals he sees nothing
    const ro = renderToStaticMarkup(createElement(GoalStrip, { goals: mapGoals({ goals: [goalView()], now: NOW }) }));
    expect(ro).not.toContain("كيف نوصل؟");
    expect(ro).not.toContain('<button type="button" class="chip"');
    expect(renderToStaticMarkup(createElement(GoalStrip, { goals: mapGoals({ goals: [], now: NOW }) }))).toBe("");
  });
  it("a goal whose number is not known writes «—»", () => {
    const d = mapGoals({ goals: [goalView({ reading: { reached: null, expected: null, left: null, neededPerDay: null, perDay: null, daysLeft: 4.9, fraction: null, state: "unknown", bounds } })], now: NOW });
    const html = renderToStaticMarkup(createElement(GoalStrip, { goals: d }));
    expect(html).toContain("<b>—</b>");
    expect(html).toContain("مش معروف");
    expect(html).not.toContain("<s ");
  });
});
