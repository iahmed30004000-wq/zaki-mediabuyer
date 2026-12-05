/**
 * T11 · D180, PR 3: rules, decisions and requests follow the header's country. A rule takes its country from its scope (`all` = «عام», `country:XX`, or its task's); an approval or a request takes it from its task; one with no task is not hidden;
 * what waits on a task with no country is in its own list; a rule of two countries is refused with a sentence; and a rule of `all` is never skipped at run time whatever country is chosen.
 */
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/lib/changes-view", () => ({ loadChanges: async () => [] }));
vi.mock("@/server/orders", () => ({ closeLapsed: async () => undefined }));

import { countsInBadge, placementOf, splitByTask, splitRulesByCountry, type Placement } from "@/core/country-scope";
import { PushSentenceRulesInput } from "@/core/lego-push";
import { SCOPE_SENTENCE, rulesForTask, scopeApplies, validateRule, type RuleLike } from "@/core/sentence-rules";
import { GeneralRulesFold } from "@/components/settings/general-rules-fold";
import { countInbox, loadInbox, loadInboxDone, loadInboxForBadge, loadInboxLater, officeDecisions } from "@/server/inbox";
import { RuleBody } from "@/server/sentence-rules";

const caller = { id: "u1", role: "OWNER", demo: false } as never;
const places = new Map<string, Placement>([["j-sy", placementOf(["SY"])], ["j-jo", placementOf(["JO"])], ["j-all", placementOf(["all"])], ["j-none", placementOf([])], ["j-two", placementOf(["SY", "all"])]]);

describe("a rule's country", () => {
  const rules = [{ scope: "all" }, { scope: "country:SY" }, { scope: "country:JO" }, { scope: "j-sy" }, { scope: "j-none" }, { scope: "j-two" }, { scope: "gone" }];
  const keys = (r: { scope: string }[]) => r.map((x) => x.scope);
  it("under a country: its own, and its tasks'; under «عام»: only `all`; the rest waits with its task", () => {
    expect(keys(splitRulesByCountry(rules, places, "SY").shown)).toEqual(["country:SY", "j-sy"]);
    expect(keys(splitRulesByCountry(rules, places, "JO").shown)).toEqual(["country:JO"]);
    expect(keys(splitRulesByCountry(rules, places, "all").shown)).toEqual(["all"]);
    expect(keys(splitRulesByCountry(rules, places, "SY").unplaced)).toEqual(["j-none", "j-two", "gone"]);
  });
});

describe("a rule is for one country or «عام», never two", () => {
  it("a scope of two countries is refused with the sentence, by the owner's screen, the push and the check", () => {
    for (const scope of ["country:SY,JO", "country:SY+JO", "SY,JO", "country:SY country:JO"]) {
      const bad = RuleBody.safeParse({ kind: "ban", segs: [], scope });
      expect(bad.success).toBe(false);
      expect(JSON.stringify(bad.error?.issues)).toContain("قاعدتين");
      expect(validateRule({ kind: "halt", segs: [{ slot: "what", value: "فشلت 3 قطع ورا بعض" }], then: null, scope })).toBe(SCOPE_SENTENCE);
    }
    expect(PushSentenceRulesInput.safeParse({ rules: [{ key: "r-one", kind: "ban", segs: [], scope: "country:SY,JO" }] }).success).toBe(false);
    expect(RuleBody.safeParse({ kind: "ban", segs: [], scope: "country:SY" }).success).toBe(true);
    expect(RuleBody.safeParse({ kind: "ban", segs: [], scope: "all" }).success).toBe(true);
  });
});

describe("what does not move at run time", () => {
  it("a rule of `all` applies to every task whatever country is chosen on the screen, and a country rule still applies only to that country's tasks", () => {
    const rule: RuleLike = { kind: "ban", segs: [], then: null, scope: "all", enabled: true };
    for (const countries of [["SY"], ["JO"], ["all"], [], ["SY", "JO"]]) expect(scopeApplies("all", { key: "t", countries })).toBe(true);
    const mixed = [{ ...rule }, { ...rule, scope: "country:SY" }, { ...rule, scope: "country:JO" }];
    expect(rulesForTask(mixed, { key: "t", countries: ["SY"] }).map((r) => r.scope)).toEqual(["all", "t"]);
    expect(rulesForTask(mixed, { key: "t", countries: [] }).map((r) => r.scope)).toEqual(["all"]);
  });
});

describe("rows that take their country from their task", () => {
  it("a row with no task is not hidden; one of a task with no country is in `unplaced`; one placed elsewhere is in neither", () => {
    const rows = [{ id: 1, k: "j-sy" }, { id: 2, k: "j-jo" }, { id: 3, k: null }, { id: 4, k: "j-none" }, { id: 5, k: "j-two" }, { id: 6, k: "gone" }, { id: 7, k: "j-all" }];
    const r = splitByTask(rows, (x) => x.k, places, "SY");
    expect(r.shown.map((x) => x.id)).toEqual([1, 3]);
    expect(r.unplaced.map((x) => x.id)).toEqual([4, 5, 6]);
    expect(splitByTask(rows, (x) => x.k, places, "all").shown.map((x) => x.id)).toEqual([3, 7]);
  });
});

describe("the decisions list", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    const wf = (key: string, countries: string[], n: number) => h.db.workflow.create({ data: { key, number: n, name: `مهمة ${key}`, domain: "ads", kind: "recurring", countries, graph: { nodes: [], edges: [] } } });
    await wf("j-sy", ["SY"], 1);
    await wf("j-jo", ["JO"], 2);
    await wf("j-all", ["all"], 3);
    await wf("j-none", [], 4);
    await wf("j-two", ["SY", "all"], 5);
    let n = 0;
    const ask = (workflowKey: string | null, status = "pending") => h.db.approval.create({ data: { title: `قرار ${workflowKey ?? "بلا مهمة"}`, kind: "decision", status, source: "mcp", workflowKey, options: [{ key: "yes", label: "وافق" }], createdAt: new Date(Date.now() - ++n * 1000) } });
    for (const k of ["j-sy", "j-jo", "j-all", "j-none", "j-two"]) await ask(k);
    await ask(null);
    await ask("j-jo", "postponed");
    await ask("j-sy", "postponed");
  });
  const titles = (items: { title: string }[]) => items.map((i) => i.title).sort();
  it("a country sees its own and the ones with no task; «عام» sees only its own and the ones with no task", async () => {
    expect(titles(await loadInbox(caller, { country: "SY" }))).toEqual(["قرار بلا مهمة", "قرار j-sy"].sort());
    expect(titles(await loadInbox(caller, { country: "JO" }))).toEqual(["قرار بلا مهمة", "قرار j-jo"].sort());
    expect(titles(await loadInbox(caller, { country: "all" }))).toEqual(["قرار بلا مهمة", "قرار j-all"].sort());
    expect((await loadInbox(caller)).length).toBe(6);
  });
  it("what waits on a task with no country (or two) is in its own list, not under a country", async () => {
    expect(titles(await loadInbox(caller, { unplaced: true }))).toEqual(["قرار j-none", "قرار j-two"].sort());
  });
  it("the red number: the header's country, plus what has no country, plus «عام» under every country; nothing of another country", async () => {
    // pending: j-sy, j-jo, j-all, j-none, j-two, and one with no task = 6
    expect(await countInbox(caller, "SY")).toBe(5); // j-sy + j-all + j-none + j-two + no task (not j-jo)
    expect(await countInbox(caller, "JO")).toBe(5); // j-jo + the same four
    expect(await countInbox(caller, "LB")).toBe(4); // no JO and no SY items: general + unplaced + no task
    expect(await countInbox(caller, "all")).toBe(6); // under «عام» everything counts: it is the total
    expect(countsInBadge(placementOf(["JO"]), "SY")).toBe(false);
    expect(countsInBadge(placementOf(["all"]), "SY")).toBe(true);
    expect(countsInBadge(placementOf([]), "SY")).toBe(true);
    expect(countsInBadge(null, "SY")).toBe(true);
  });
  it("the office (T11 · D190): its number and its decisions at the door read the same rule as the red number", async () => {
    const sy = await officeDecisions(caller, "SY", 24);
    expect(sy.count).toBe(await countInbox(caller, "SY"));
    expect(sy.count).toBe(5);
    expect(titles(sy.items)).toEqual(["قرار بلا مهمة", "قرار j-sy", "قرار j-all", "قرار j-none", "قرار j-two"].sort()); // not j-jo
    expect(sy.items.length).toBe(sy.count);
    const jo = await officeDecisions(caller, "JO", 24);
    expect(jo.count).toBe(5);
    expect(titles(jo.items)).not.toContain("قرار j-sy");
    expect(titles(jo.items)).toContain("قرار j-jo");
    expect((await officeDecisions(caller, "LB", 24)).count).toBe(4); // a country with nothing of its own: «عام» + no country + no task
    const all = await officeDecisions(caller, "all", 24);
    expect(all.count).toBe(6); // under «عام» it is the total, as before
    expect(all.items.length).toBe(6);
  });
  it("the office's limit cuts the list, never the number", async () => {
    const cut = await officeDecisions(caller, "SY", 2);
    expect(cut.items.length).toBe(2);
    expect(cut.count).toBe(5);
    expect((await loadInboxForBadge(caller, "SY", { limit: 3 })).length).toBe(3);
  });
  it("the postponed ones follow the same country", async () => {
    expect(titles(await loadInboxLater(caller, { country: "JO" }))).toEqual(["قرار j-jo"]);
    expect(titles(await loadInboxLater(caller, {}))).toEqual(["قرار j-jo", "قرار j-sy"].sort());
  });
  it("the decided ones take their task's country too", async () => {
    await h.db.approval.create({ data: { title: "خلص سوريا", kind: "decision", status: "approved", source: "mcp", workflowKey: "j-sy", options: [], createdAt: new Date(), decidedAt: new Date() } });
    await h.db.approval.create({ data: { title: "خلص الأردن", kind: "decision", status: "approved", source: "mcp", workflowKey: "j-jo", options: [], createdAt: new Date(), decidedAt: new Date() } });
    expect((await loadInboxDone(caller, { country: "SY" })).map((d) => d.title)).toEqual(["خلص سوريا"]);
    expect((await loadInboxDone(caller, {})).length).toBe(2);
  });
});

describe("the «عام» rules under a country (T11 · D186)", () => {
  const lines = [{ id: "a", sentence: "ممنوع الصرف فوق السقف", then: "وقّف الحملة", enabled: true }, { id: "b", sentence: "لازم موافقتي على حملة جديدة", then: null, enabled: false }];
  it("are folded below the country's own rules, with their count in the title, and say if one is off", () => {
    const html = render(el(GeneralRulesFold, { rules: lines }));
    expect(html).toContain("<details");
    expect(html).not.toContain("<details open");
    expect(html).toContain("قواعد عامة بتنطبق كمان (2)");
    expect(html).toContain("ممنوع الصرف فوق السقف");
    expect(html).toContain("وإذا انكسرت: وقّف الحملة");
    expect(html).toContain("مطفية");
  });
  it("show nothing when there are none", () => {
    expect(render(el(GeneralRulesFold, { rules: [] }))).toBe("");
  });
  it("the country's own list does not hold them (they are below, not mixed in): only the country's and its tasks' rules are shown", () => {
    const rules = [{ scope: "all" }, { scope: "country:SY" }, { scope: "j-sy" }];
    expect(splitRulesByCountry(rules, places, "SY").shown.map((r) => r.scope)).toEqual(["country:SY", "j-sy"]);
  });
});
