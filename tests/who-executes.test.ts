/**
 * Step 12 · «مين بينفّذ» — the pure rules (every row, every mode, every level) and what stays locked.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modeFor, type ActionKind, type AutonomyLevel } from "@/core/autonomy";
import { CHOICE_AR, DEFAULT_MAX_ITEMS, EDITABLE, GROUPS, LOCKED, PER_ACCOUNT, isEditable, mayRunByItself, parseChoices, resolveMode, widensChoice, type Choice } from "@/core/who-executes";

const LEVELS: AutonomyLevel[] = [0, 1, 2, 3];
const ALL: ActionKind[] = ["safety_pause", "safety_reduce", "resume", "raise_step", "new_ad", "rename", "test_campaign", "customer_audience", "above_cap", "connect_asset", "safety_net"];
const src = (p: string) => readFileSync(p, "utf8");

describe("the rows", () => {
  it("every kind of action is either an editable row or a locked one — none is left out, none is both", () => {
    const editable = EDITABLE.map((e) => e.kind);
    const locked = LOCKED.map((l) => l.kind);
    const perAccount = PER_ACCOUNT.map((p) => p.kind);
    expect([...editable, ...locked, ...perAccount].sort()).toEqual([...ALL].sort());
    expect(editable.filter((k) => locked.includes(k))).toEqual([]);
  });
  it("the three groups are drawn, and the ads group holds every editable row (orders and team come with steps 19 and 17)", () => {
    expect(GROUPS.map((g) => g.title)).toEqual(["على الإعلانات", "على نظام الطلبات", "على الفريق"]);
    expect(EDITABLE.every((e) => e.group === "ads")).toBe(true);
  });
  it("the words of the three choices", () => {
    expect(CHOICE_AR).toEqual({ level: "حسب مستوى الحساب", own: "لحاله", own_except: "لحاله إلا…", suggest: "بيقترح" });
  });
});

describe("resolveMode: the table is the ceiling, the choice goes on top", () => {
  for (const { kind } of EDITABLE) {
    for (const level of LEVELS) {
      const base = modeFor(kind, level);
      it(`${kind} · level ${level}: no choice and «حسب مستوى الحساب» are today's table (${base})`, () => {
        expect(resolveMode(kind, level, undefined, 1)).toMatchObject({ mode: base, widened: false });
        expect(resolveMode(kind, level, { mode: "level" }, 1)).toMatchObject({ mode: base, widened: false });
      });
      it(`${kind} · level ${level}: «بيقترح» never executes by itself and never widens`, () => {
        const r = resolveMode(kind, level, { mode: "suggest" }, 1);
        expect(r.mode).not.toBe("auto");
        expect(r.widened).toBe(false);
        if (base !== "auto") expect(r.mode).toBe(base);
        else expect(r.mode).toBe("approval");
      });
      it(`${kind} · level ${level}: «لحاله» lifts only what a person decides, and never at level 0`, () => {
        const r = resolveMode(kind, level, { mode: "own" }, 1);
        if (level === 0) expect(r.mode).toBe(base);
        else if (base === "approval") expect(r).toMatchObject({ mode: "auto", widened: true });
        else expect(r).toMatchObject({ mode: base, widened: false });
      });
      it(`${kind} · level ${level}: «لحاله إلا…» runs inside its limit, waits above it`, () => {
        const c: Choice = { mode: "own_except", maxItems: 2 };
        expect(resolveMode(kind, level, c, 2)).toEqual(resolveMode(kind, level, { mode: "own" }, 2));
        const over = resolveMode(kind, level, c, 3);
        expect(over.mode).not.toBe("auto");
        expect(over.widened).toBe(false);
      });
    }
  }
  it("a locked kind never changes, whatever choice is handed to it", () => {
    for (const { kind } of LOCKED) for (const level of LEVELS) for (const mode of ["own", "own_except", "suggest"] as const) expect(resolveMode(kind, level, { mode, maxItems: 5 }, 1), `${kind} ${level} ${mode}`).toMatchObject({ mode: modeFor(kind, level), widened: false });
    for (const level of LEVELS) expect(resolveMode("customer_audience", level, { mode: "own" }, 1).mode).not.toBe("auto");
  });
  it("what the owner widened runs only from the site's own rules — never an agent, a click or Telegram; unwidened keeps today's rule", () => {
    for (const s of ["agent", "user", "telegram", "kill_switch"] as const) expect(mayRunByItself(s, true), s).toBe(false);
    expect(mayRunByItself("rule", true)).toBe(true);
    expect(mayRunByItself("agent", false)).toBe(false);
    expect(mayRunByItself("user", false)).toBe(false);
    expect(mayRunByItself("telegram", false)).toBe(true);
  });
});

describe("parseChoices reads what was saved without guessing upward", () => {
  it("drops locked kinds, unknown kinds and unknown modes", () => {
    expect(parseChoices({ customer_audience: { mode: "own" }, banana: { mode: "own" }, resume: { mode: "yes" }, raise_step: { mode: "own" } })).toEqual({ raise_step: { mode: "own" } });
    expect(parseChoices(null)).toEqual({});
    expect(parseChoices("x")).toEqual({});
  });
  it("«لحاله إلا…» with no readable limit proposes instead", () => {
    expect(parseChoices({ resume: { mode: "own_except" } })).toEqual({ resume: { mode: "suggest" } });
    expect(parseChoices({ resume: { mode: "own_except", maxItems: 0 } })).toEqual({ resume: { mode: "suggest" } });
    expect(parseChoices({ resume: { mode: "own_except", maxItems: 99 } })).toEqual({ resume: { mode: "suggest" } });
    expect(parseChoices({ resume: { mode: "own_except", maxItems: DEFAULT_MAX_ITEMS } })).toEqual({ resume: { mode: "own_except", maxItems: DEFAULT_MAX_ITEMS } });
  });
  it("isEditable is exactly the editable rows", () => {
    for (const k of ALL) expect(isEditable(k)).toBe(EDITABLE.some((e) => e.kind === k));
  });
});

describe("what counts as widening (the confirmation and the log ask the same question)", () => {
  const own: Choice = { mode: "own" };
  const ex = (n: number): Choice => ({ mode: "own_except", maxItems: n });
  it("from today's or «بيقترح» to «لحاله» or «لحاله إلا…»: widens", () => {
    for (const from of [null, undefined, { mode: "level" } as Choice, { mode: "suggest" } as Choice]) for (const to of [own, ex(3)]) expect(widensChoice(from, to)).toBe(true);
  });
  it("«لحاله إلا…» to «لحاله», or a higher limit: widens; a lower limit, going back to proposing or to today's: does not", () => {
    expect(widensChoice(ex(3), own)).toBe(true);
    expect(widensChoice(ex(3), ex(10))).toBe(true);
    expect(widensChoice(ex(10), ex(3))).toBe(false);
    expect(widensChoice(own, ex(3))).toBe(false);
    expect(widensChoice(own, { mode: "suggest" })).toBe(false);
    expect(widensChoice(own, null)).toBe(false);
    expect(widensChoice(own, own)).toBe(false);
  });
});

describe("the door and the screen", () => {
  it("the door is the owner's alone, refuses a locked kind, and logs before and after with «widened»", () => {
    const route = src("src/app/api/autonomy/choices/route.ts");
    expect(route).toContain('requireCapability("owner_only")');
    expect(route.indexOf("requireCapability")).toBeLessThan(route.indexOf("Body.safeParse")); // who you are is asked before what you sent
    expect(route).toContain("isEditable(kind)");
    const server = src("src/server/who-executes.ts");
    expect(server).toContain('"autonomy.choice"');
    expect(server).toContain("widened: widens");
    expect(server).toContain("tx.auditLog.create"); // the log row is in the same transaction as the setting
    expect(server).toContain("before");
  });
  it("the choice is read in the one place a change is proposed, after a person's safety stop and the loop guard", () => {
    const c = src("src/server/changes.ts");
    const stop = c.indexOf('p.source === "kill_switch" || p.source === "telegram") && SAFETY.has(p.kind)');
    const read = c.indexOf("loadChoices()");
    expect(stop).toBeGreaterThan(0);
    expect(read).toBeGreaterThan(stop);
    expect(c).toContain("mayRunByItself(p.source, widened)");
  });
  it("the rules page draws it as «مين بينفّذ»", () => {
    expect(src("src/app/(app)/rules/page.tsx")).toContain('title="مين بينفّذ"');
  });
  it("the screen asks before the site is let do more by itself, and every call goes through call.ts", () => {
    const ui = src("src/components/settings/who-executes.tsx");
    expect(ui).toContain("بتخلّي الموقع ينفّذ لحاله؟");
    expect(ui).toContain("callJson");
    expect(ui).not.toMatch(/\bfetch\(/);
  });
});
