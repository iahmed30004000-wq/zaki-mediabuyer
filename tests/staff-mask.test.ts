/**
 * Step 18 — «أسماء الموظفات للذكاء»: with the setting on codes no staff name or key reaches a model, whatever the way in (the question, the history, the tools' words, a tool's result, an error text); a code the model uses comes back as the key
 * (a tool's input) or as the real name (the owner's answer). With names chosen nothing is touched. The staff here are invented.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AssistantTool, ToolOutput } from "@/core/assistant";
import { buildStaffMask, NO_MASK, parseStaffNames, STAFF_CODES } from "@/core/staff-mask";
import { runLoop, type Llm, type LlmRequest, type LlmResponse, type ToolResultBlock } from "@/server/assistant/loop";
import type { ToolCtx } from "@/server/assistant/tools";

const PEOPLE = [
  { key: "delta", name: "دلتا بيتا" },
  { key: "gama", name: "غاما" },
  { key: "alfa", name: "ألفا إبسيلون" },
];
const mask = buildStaffMask(PEOPLE);
const everyName = ["delta", "gama", "alfa", "دلتا", "بيتا", "غاما", "ألفا", "إبسيلون"];
const leaks = (s: string) => everyName.filter((n) => s.toLowerCase().includes(n.toLowerCase()));

describe("the mask", () => {
  it("codes follow the order of the keys, and are the same every time", () => {
    expect(mask.codes).toEqual({ alfa: "موظفة ١", delta: "موظفة ٢", gama: "موظفة ٣" });
    expect(buildStaffMask([...PEOPLE].reverse()).codes).toEqual(mask.codes);
  });
  it("hides a name, a key, a word of a name, a name with an attached letter — at any depth", () => {
    const v = mask.out({ a: "كلّمي دلتا", b: ["gama", { c: "لألفا مهمة" }], d: "بيتا وALFA وDelta." });
    expect(leaks(JSON.stringify(v))).toEqual([]);
    expect(JSON.stringify(v)).toContain("موظفة ٢");
    // a key inside another word is not a key
    expect(mask.out("gamax")).toBe("gamax");
  });
  it("leaves everything else alone, numbers and codes of products included", () => {
    expect(mask.out("TRF01: 12 طلب")).toBe("TRF01: 12 طلب");
  });
  it("a code the model writes comes back as the key (tools) or the name (answer), Arabic or western digits; a code nobody has stays", () => {
    expect(mask.toKey({ assignee: "موظفة ٢", note: "موظفة 3" })).toEqual({ assignee: "delta", note: "gama" });
    expect(mask.toName("خلّصت موظفة ٢ و موظفة ٩")).toBe("خلّصت دلتا بيتا و موظفة ٩");
  });
  it("forgives how the name is spelled: alef forms, ya, ta marbuta, marks and tatweel", () => {
    const m = buildStaffMask([{ key: "hana", name: "إيمان" }, { key: "zed", name: "هبة" }]);
    expect(m.out("ايمان و ٳيمان و إِيمــان و هبه")).toBe("موظفة ١ و ٳيمان و موظفة ١ و موظفة ٢".replace("ٳيمان","ٳيمان"));
  });
  it("one pass: a name that is a piece of the code word cannot rewrite a code just written", () => {
    const m = buildStaffMask([{ key: "kk", name: "موظفة تجريبية" }]);
    expect(m.out("موظفة تجريبية")).toBe("موظفة ١");
  });
  it("a Latin name is a whole word: it does not rewrite the middle of another word", () => {
    const m = buildStaffMask([{ key: "tt", name: "Tom" }]);
    expect(m.out("custom channel tom, Tom.")).toBe("custom channel موظفة ١, موظفة ١.");
  });
  it("in a tool's input a value that IS a code is the key; a code in a sentence is the name", () => {
    expect(mask.toKey({ assignee: "موظفة ٢", title: "اتصلي مع موظفة ٢" })).toEqual({ assignee: "delta", title: "اتصلي مع دلتا بيتا" });
  });
  it("no mask is a copy of the same", () => {
    expect(NO_MASK.out("دلتا")).toBe("دلتا");
  });
  it("the setting is codes unless it is a complete «names» with who and when", () => {
    for (const v of [null, undefined, "names", 1, {}, { mode: "names" }, { mode: "names", by: "u" }, { mode: "names", by: "", at: "2026-12-14T00:00:00Z" }, { mode: "names", by: "u", at: "x" }]) expect(parseStaffNames(v)).toEqual(STAFF_CODES);
    expect(parseStaffNames({ mode: "names", by: "u", at: "2026-12-14T00:00:00Z" }).mode).toBe("names");
  });
});

const NOW = new Date("2026-11-15T09:00:00Z");
const ctx: ToolCtx = { caller: { id: "u1", role: "OWNER", demo: false }, now: NOW, place: null };
const USAGE = { input_tokens: 10, output_tokens: 5 };
type Step = (req: LlmRequest) => LlmResponse;
const script = (...steps: Step[]): Llm & { calls: LlmRequest[] } => {
  const calls: LlmRequest[] = [];
  return { calls, async create(req) { calls.push(structuredClone(req)); return steps[Math.min(calls.length - 1, steps.length - 1)]!(req); } };
};
const call = (name: string, input: unknown): Step => () => ({ content: [{ type: "tool_use", id: "tu1", name, input }], stop_reason: "tool_use", usage: USAGE });
const say = (text: string): Step => () => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: USAGE });
const out = (data: unknown): ToolOutput => ({ data, sources: [], facts: [] });

describe("the assistant's loop with codes on", () => {
  let seen: unknown;
  const tasks: AssistantTool<ToolCtx> = {
    name: "get_tasks",
    description: "مهام الفريق — المسؤول: delta · gama · alfa",
    input: z.object({ assignee: z.string().optional() }).strict(),
    access: "read",
    status: "…",
    run: async (a) => {
      seen = a;
      return out({ rows: [{ title: "اتصال بالزبون", assignee: "delta", assigneeName: "دلتا بيتا" }], error: "ما في حدا بهالمفتاح «x». المفاتيح: gama (غاما — شخص)، alfa (ألفا إبسيلون)" });
    },
  };
  beforeEach(() => void (seen = undefined));

  it("nothing the model is sent holds a name or a key — question, history, instructions, tool words, result and error text", async () => {
    const llm = script(call("get_tasks", { assignee: "موظفة ٢" }), say("مهمة موظفة ٢ مفتوحة"));
    const r = await runLoop({ llm, model: "m", system: "المدير غاما بيسأل", tools: [tasks], ctx, canWrite: false, now: NOW, mask }, { question: "شو شغل دلتا؟", history: [{ role: "user", text: "وين ألفا؟" }, { role: "assistant", text: "عند gama" }] });
    for (const req of llm.calls) expect(leaks(JSON.stringify(req))).toEqual([]);
    // the model's «موظفة ٢» reached the tool as the key
    expect(seen).toEqual({ assignee: "delta" });
    // and the owner reads the real name
    expect(r.answer).toBe("مهمة دلتا بيتا مفتوحة");
  });

  it("with the owner's choice «names» (no mask) nothing is changed", async () => {
    const llm = script(say("تمام"));
    await runLoop({ llm, model: "m", system: "s", tools: [], ctx, canWrite: false, now: NOW, mask: NO_MASK }, { question: "شو شغل دلتا؟", history: [] });
    expect(JSON.stringify(llm.calls[0])).toContain("دلتا");
  });

  it("a number in a code is not an «unsupported number» (no repair round)", async () => {
    const llm = script(say("موظفة ٢ خلّصت"));
    const r = await runLoop({ llm, model: "m", system: "s", tools: [], ctx, canWrite: false, now: NOW, mask }, { question: "شو شغل دلتا؟", history: [] });
    expect(llm.calls).toHaveLength(1);
    expect(r.verified).toBe(true);
  });
});

// the owner's door
const h = vi.hoisted(() => ({ store: new Map<string, unknown>(), audits: [] as Record<string, unknown>[], role: "OWNER" }));
vi.mock("@/server/settings", () => ({
  getSetting: async (k: string) => h.store.get(k),
  setSetting: async (k: string, v: unknown) => void h.store.set(k, v),
}));
vi.mock("@/server/audit", () => ({ audit: async (actor: unknown, action: string, target: unknown, change: unknown) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/directory", () => ({ loadDirectory: async () => [...PEOPLE.map((p) => ({ ...p, kind: "person" })), { key: "muse", name: "ميوز", kind: "agent" }] }));
vi.mock("@/server/auth", async (orig) => {
  const real = await orig<typeof import("@/server/auth")>();
  return { ...real, requireCapability: async () => { if (h.role !== "OWNER") throw new real.HttpError(403, "للمالك بس"); return { id: "u-owner", role: "OWNER", demo: false }; } };
});

import { POST, GET } from "@/app/api/ai-staff-names/route";
import { staffMask } from "@/server/ai-staff";

const post = (body: unknown) => POST(new Request("http://x.test/a", { method: "POST", body: JSON.stringify(body) }));

describe("the owner's door", () => {
  beforeEach(() => {
    h.store.clear();
    h.audits.length = 0;
    h.role = "OWNER";
  });
  it("starts on codes: the mask hides the people and not the agents", async () => {
    const m = await staffMask();
    expect(m.out("دلتا و muse")).toBe("موظفة ٢ و muse");
    const view = await (await GET()).json();
    expect(view).toMatchObject({ mode: "codes" });
    expect(view.people.map((p: { code: string }) => p.code).sort()).toEqual(["موظفة ١", "موظفة ٢", "موظفة ٣"]);
  });
  it("«names» needs the owner and his confirmation, is logged, and one press takes it back", async () => {
    h.role = "MEDIA_BUYER";
    expect((await post({ mode: "names", confirmed: true })).status).toBe(403);
    h.role = "OWNER";
    expect((await post({ mode: "names" })).status).toBe(400);
    expect(h.store.size).toBe(0);
    expect((await post({ mode: "names", confirmed: true })).status).toBe(200);
    expect(h.store.get("ai.staff_names")).toMatchObject({ mode: "names", by: "u-owner" });
    expect((await staffMask()).out("دلتا")).toBe("دلتا");
    expect(h.audits[0]).toMatchObject({ action: "ai.staff_names", change: { before: { mode: "codes" }, after: { mode: "names" } } });
    expect((await post({ mode: "codes" })).status).toBe(200);
    expect((await staffMask()).out("دلتا")).toBe("موظفة ٢");
    expect(h.audits).toHaveLength(2);
  });
  it("saving the same choice again writes and logs nothing", async () => {
    await post({ mode: "codes" });
    expect(h.audits).toEqual([]);
  });
});
