/**
 * Step 11 · part B — the ads manager lists every ad account as a row of chips, and on a «قراءة» account the buttons that would write are off with the reason under them.
 * (The server already refuses the write — part A, tests/account-permission.test.ts; this is what the screen says.)
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { onlyAccount, readOnlyAccountOf, resolveAccount, shareOfAccount, testShareOf } from "@/core/ads-table";
import { parseRange } from "@/core/dates";
import { assembleTable, demoSource, type Ctx, type Source } from "@/lib/ads-table";
import { ACCOUNTS } from "@/lib/mock/data";
import { PERMISSION_AR, parsePermission, readOnlyReason } from "@/core/account-permission";

const src = (p: string) => readFileSync(p, "utf8");

describe("the account chips", () => {
  it("picking an account leaves only its campaigns (their ad sets and ads ride inside), «all» leaves everything, and a campaign with no known account is in none", () => {
    const rows = [{ id: "c1", account: "act_1" }, { id: "c2", account: "act_2" }, { id: "c3", account: "act_1" }, { id: "c4" }];
    expect(onlyAccount(rows, "act_1").map((r) => r.id)).toEqual(["c1", "c3"]);
    expect(onlyAccount(rows, "act_2").map((r) => r.id)).toEqual(["c2"]);
    expect(onlyAccount(rows, null).map((r) => r.id)).toEqual(["c1", "c2", "c3", "c4"]);
    expect(onlyAccount(rows, "act_9")).toEqual([]);
  });
  it("a permission is «قراءة وكتابة» only when it is exactly «write» (never a guess upward), and the words are the owner's", () => {
    for (const v of [undefined, null, "", "banana", "WRITE"]) expect(parsePermission(v)).toBe("read");
    expect(parsePermission("write")).toBe("write");
    expect(PERMISSION_AR).toEqual({ read: "قراءة", write: "قراءة وكتابة" });
  });
  it("the page shows «all accounts» first, then each account with its permission under its name, and filters the rows by the one in the address", () => {
    const page = src("src/components/ads/ads-screen.tsx");
    // D370: the accounts are a DROPDOWN of the one bar (they were a row of buttons that scrolled sideways); each shows its permission and its count
    expect(page).toContain("<AdsFilterBar");
    expect(page).toContain("PERMISSION_AR[a.permission]");
    expect(src("src/components/ads/ads-filter-bar.tsx")).toContain("كل الحسابات");
    expect(page).toContain("rows: inScope"); // the rows that reach the table are the account's (and of the scope in the address: D339), not only the counts
    expect(page).toContain("const inScope = ofAccount.filter(")
    expect(page).toContain("shareOfAccount(table.rows, account, table.share");
    expect(page).toContain("launchOptions.accounts.filter((a) => visibleAccount(hiddenAccounts, a.metaId)).map");
    // a stale link to an account the site does not know shows all, never an empty table
    expect(page).toContain("resolveAccount(accounts, searchParams.account)");
  });
  it("the chips are real links that keep every other filter of the address", () => {
    const chip = src("src/components/ui/chip-links.tsx");
    expect(chip).toContain("useSearchParams");
    expect(chip).toContain("new URLSearchParams(query.toString())");
    expect(chip).toContain("min-h-11");
    expect(chip).toContain("items.some((i) => i.value === asked)"); // a stale link marks «all», never nothing
  });
  it("every row of the table carries its account (an ad set and an ad are in their campaign's)", () => {
    const t = src("src/lib/ads-table.ts");
    expect(t).toContain("account: c.account.metaId");
    expect((t.match(/\.\.\.\(c\.account \? \{ account: c\.account \} : \{\}\)/g) ?? []).length).toBe(3);
  });
});

describe("the account on every row, and the address's account", () => {
  const NOW = new Date("2026-11-14T09:00:00Z");
  const ctx: Ctx = { fx: 0.01, testLimit: 0.2, stepPct: 0.2, target: 3, breakeven: () => null, rulesMissing: false };
  const camp = (id: string, account: string | undefined) => ({ id, name: `camp ${id}`, status: "active" as const, market: "SY", productCode: null, stage: null, namingOk: true, budget: null, start: null, ...(account ? { account } : {}), adsets: [{ id: `S-${id}`, name: "s", status: "active" as const, pageCode: null, budget: 10, start: null, ads: [{ id: `A-${id}`, name: "a", status: "active" as const, start: null }] }] });
  const build = (): ReturnType<typeof assembleTable> => assembleTable({ demo: false, products: [], campaigns: [camp("C1", "act_1"), camp("C2", "act_2"), camp("C3", undefined)], insights: [], orders: [] } as Source, parseRange({ d: "today" }, NOW), NOW, ctx);
  it("the campaign, its ad set and its ad carry the account's id (none known: none)", () => {
    const rows = build().rows;
    const c1 = rows.find((r) => r.id === "C1")!;
    expect([c1.account, c1.children[0]!.account, c1.children[0]!.children[0]!.account]).toEqual(["act_1", "act_1", "act_1"]);
    expect(rows.find((r) => r.id === "C3")!.account).toBeUndefined();
  });
  it("the demo's campaigns have their account too, so a chip never shows an empty table there", () => {
    const withAccount = demoSource("2026-11-14", NOW.getTime()).campaigns.filter((c) => c.account);
    expect(withAccount.length).toBeGreaterThan(0);
  });
  it("the table for one account keeps only its campaigns", () => {
    expect(onlyAccount(build().rows, "act_2").map((r) => r.id)).toEqual(["C2"]);
  });
  it("the test-share gauge of one account counts only its campaigns; all accounts keep the whole gauge; an unknown rate keeps it unknown", () => {
    const rows = [
      { id: "a", account: "act_1", isTest: true, m: { spend: 10 } },
      { id: "b", account: "act_1", isTest: false, m: { spend: 90 } },
      { id: "c", account: "act_2", isTest: true, m: { spend: 100 } },
    ];
    const whole = testShareOf(rows.map((r) => ({ isTest: r.isTest, spend: r.m.spend })), 0.2);
    expect(shareOfAccount(rows, null, whole, false)).toBe(whole);
    const one = shareOfAccount(rows, "act_1", whole, false);
    expect([one.test, one.total, one.share, one.over]).toEqual([10, 100, 0.1, false]);
    const two = shareOfAccount(rows, "act_2", whole, false);
    expect([two.share, two.over]).toEqual([1, true]);
    expect(shareOfAccount(rows, "act_1", whole, true)).toBe(whole);
  });
  it("every account of the demo has campaigns, so a chip never shows an empty table there", () => {
    const demoAccounts = ACCOUNTS.map((a) => a.id);
    const have = new Set(demoSource("2026-11-14", NOW.getTime()).campaigns.map((c) => c.account));
    for (const id of demoAccounts) expect(have.has(id)).toBe(true);
  });
  it("a stale or unknown account in the address is «all»", () => {
    const accounts = [{ metaId: "act_1" }, { metaId: "act_2" }];
    expect(resolveAccount(accounts, "act_2")).toBe("act_2");
    for (const bad of ["act_9", "", undefined, null]) expect(resolveAccount(accounts, bad)).toBeNull();
  });
});

describe("a «قراءة» account's buttons that write", () => {
  const accts = [{ metaId: "act_1", name: "حساب سوريا", permission: "read" as const }, { metaId: "act_2", name: "حساب الأردن", permission: "write" as const }];
  it("a row of a «قراءة» account is read-only; a writable one, one with no known account and one with no account at all are not (the server decides those)", () => {
    expect(readOnlyAccountOf(accts, "act_1")).toEqual({ name: "حساب سوريا" });
    expect(readOnlyAccountOf(accts, "act_2")).toBeNull();
    expect(readOnlyAccountOf(accts, "act_9")).toBeNull();
    expect(readOnlyAccountOf(accts, undefined)).toBeNull();
    // anything that is not exactly «write» counts as «قراءة»
    expect(readOnlyAccountOf([{ metaId: "act_1", name: "x", permission: "banana" }], "act_1")).toEqual({ name: "x" });
  });
  it("the launch's reason says «الإطلاق» and the buttons' reason «الأزرار»", () => {
    expect(readOnlyReason("س", "الإطلاق")).toBe("الإطلاق مطفي: «س» صلاحيتو «قراءة» بس. بتغيّرها من الإعدادات ← الربط ← ميتا.");
    expect(readOnlyReason("س")).toContain("الأزرار مطفية:");
  });
  it("say why under the buttons, in the owner's words, with the account's name", () => {
    expect(readOnlyReason("حساب سوريا")).toBe("الأزرار مطفية: «حساب سوريا» صلاحيتو «قراءة» بس. بتغيّرها من الإعدادات ← الربط ← ميتا.");
  });
  it("«اوقف» و«اقترح زيادة» و«غيّر الميزانية» in the item card are disabled for it and the reason is shown", () => {
    const v = src("src/components/ads/ads-view.tsx");
    expect(v).toContain("readOnlyAccountOf(accounts, row?.account)");
    expect(v).toContain("disabled={readOnly}");
    expect((v.match(/disabled=\{readOnly\}/g) ?? []).length).toBe(4); // «اوقف»، «شغّلها» (step 13)، «اقترح زيادة»، وخانة الميزانية المكتوبة (D349)
    expect(v).toContain("readOnlyReason(acct.name)");
  });
  it("the launch button is off for it, the account list says each permission, and the reason is under the account", () => {
    const w = src("src/components/ads/launch-wizard.tsx");
    expect(w).toContain('const readOnly = !!account && account.permission !== "write"');
    expect(w).toContain("const blocked = !account || readOnly ||");
    expect(w).toContain("PERMISSION_AR[x.permission]");
    expect(w).toContain('readOnlyReason(account.name, "الإطلاق")');
    expect(src("src/lib/launch-view.ts")).toContain("permission: parsePermission(a.writePermission)");
  });
  it("«اوقف الكل» already skips it and says how many (part A); this part adds nothing that reaches Meta", () => {
    expect(src("src/core/stop-result.ts")).toContain("skipped");
    for (const f of ["src/components/ui/chip-links.tsx", "src/components/ads/ads-screen.tsx"]) expect(src(f)).not.toMatch(/@\/meta\/|safeFetch|fetch\(/);
  });
});
