/**
 * Step 11 · part B — the ads manager lists every ad account as a row of chips, and on a «قراءة» account the buttons that would write are off with the reason under them.
 * (The server already refuses the write — part A, tests/account-permission.test.ts; this is what the screen says.)
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { PERMISSION_AR, readOnlyReason } from "@/core/account-permission";

vi.mock("@/server/db", () => ({
  db: { adAccount: { findMany: async () => [{ metaId: "act_2", name: "حساب الأردن", writePermission: "write" }, { metaId: "act_1", name: "حساب سوريا", writePermission: "banana" }, { metaId: "act_3", name: null, writePermission: null }] } },
}));

const src = (p: string) => readFileSync(p, "utf8");

describe("the account chips", () => {
  it("every ad account is a chip with its permission, and anything that is not exactly «write» reads «read» (never a guess upward)", async () => {
    const { accountChoices } = await import("@/server/account-permission");
    expect(await accountChoices()).toEqual([
      { metaId: "act_2", name: "حساب الأردن", permission: "write" },
      { metaId: "act_1", name: "حساب سوريا", permission: "read" },
      { metaId: "act_3", name: "act_3", permission: "read" },
    ]);
    expect(PERMISSION_AR).toEqual({ read: "قراءة", write: "قراءة وكتابة" });
  });
  it("the page shows «all accounts» first, then each account with its permission under its name, and filters the rows by the one in the address", () => {
    const page = src("src/components/ads/ads-screen.tsx");
    expect(page).toContain('param="account"');
    expect(page).toContain("كل الحسابات");
    expect(page).toContain("sub: PERMISSION_AR[a.permission]");
    expect(page).toContain("inMarket.filter((r) => r.account === account)");
    // a stale link to an account the site does not know shows all, never an empty table
    expect(page).toContain("accounts.some((a) => a.metaId === searchParams.account)");
  });
  it("the chips are real links that keep every other filter of the address", () => {
    const chip = src("src/components/ui/chip-links.tsx");
    expect(chip).toContain("useSearchParams");
    expect(chip).toContain("new URLSearchParams(query.toString())");
    expect(chip).toContain("min-h-11");
  });
  it("every row of the table carries its account (an ad set and an ad are in their campaign's)", () => {
    const t = src("src/lib/ads-table.ts");
    expect(t).toContain("account: c.account.metaId");
    expect((t.match(/\.\.\.\(c\.account \? \{ account: c\.account \} : \{\}\)/g) ?? []).length).toBe(3);
  });
});

describe("a «قراءة» account's buttons that write", () => {
  it("say why under the buttons, in the owner's words, with the account's name", () => {
    expect(readOnlyReason("حساب سوريا")).toBe("الأزرار مطفية: «حساب سوريا» صلاحيتو «قراءة» بس. بتغيّرها من الإعدادات ← الربط ← ميتا.");
  });
  it("«اوقف» and «اقترح زيادة» in the item card are disabled for it and the reason is shown", () => {
    const v = src("src/components/ads/ads-view.tsx");
    expect(v).toContain('const readOnly = !!acct && acct.permission !== "write"');
    expect(v).toContain("disabled={readOnly}");
    expect((v.match(/disabled=\{readOnly\}/g) ?? []).length).toBe(2);
    expect(v).toContain("readOnlyReason(acct.name)");
  });
  it("the launch button is off for it, the account list says each permission, and the reason is under the account", () => {
    const w = src("src/components/ads/launch-wizard.tsx");
    expect(w).toContain('const readOnly = !!account && account.permission !== "write"');
    expect(w).toContain("const blocked = !account || readOnly ||");
    expect(w).toContain("PERMISSION_AR[x.permission]");
    expect(w).toContain("readOnlyReason(account.name)");
    expect(src("src/lib/launch-view.ts")).toContain("permission: parsePermission(a.writePermission)");
  });
  it("«اوقف الكل» already skips it and says how many (part A); this part adds nothing that reaches Meta", () => {
    expect(src("src/core/stop-result.ts")).toContain("skipped");
    for (const f of ["src/components/ui/chip-links.tsx", "src/components/ads/ads-screen.tsx"]) expect(src(f)).not.toMatch(/@\/meta\/|safeFetch|fetch\(/);
  });
});
