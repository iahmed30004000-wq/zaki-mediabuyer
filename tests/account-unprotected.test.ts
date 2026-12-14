/**
 * Step 11 · a «قراءة» account with ads running is NOT covered by the automatic safety: the site says so, with the fix beside it, on the account's row and in the hourly safety run
 * (by name, and as one alert per account per day). An account that is «قراءة وكتابة», or has nothing running, gets no warning.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Acc = { id: string; metaId: string; name: string | null; writePermission: string };
const s: { accounts: Acc[]; live: Record<string, number>; alerts: { kind: string; tone: string; text: string; href?: string; createdAt: Date }[] } = { accounts: [], live: {}, alerts: [] };

vi.mock("@/server/db", () => ({
  db: {
    adAccount: { findMany: async ({ where }: { where?: { writePermission?: { not: string } } }) => s.accounts.filter((a) => (where?.writePermission ? a.writePermission !== where.writePermission.not : true)) },
    ad: { count: async ({ where }: { where: { adSet: { campaign: { accountId: string } } } }) => s.live[where.adSet.campaign.accountId] ?? 0 },
    alert: {
      findFirst: async ({ where }: { where: { kind: string; text: { startsWith: string }; createdAt: { gte: Date } } }) => s.alerts.find((a) => a.kind === where.kind && a.text.startsWith(where.text.startsWith) && a.createdAt >= where.createdAt.gte) ?? null,
      create: async ({ data }: { data: { kind: string; tone: string; text: string; href?: string } }) => (s.alerts.push({ ...data, createdAt: new Date() }), data),
    },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { UNPROTECTED_FIX, UNPROTECTED_WARNING, isUnprotected, unprotectedSentence } from "@/core/account-permission";
import { raiseUnprotectedAlerts, unprotectedAccounts } from "@/server/account-permission";

const DAY_START = new Date(Date.now() - 3_600_000);
beforeEach(() => {
  s.accounts = [
    { id: "a1", metaId: "act_1", name: "حساب سوريا", writePermission: "read" },
    { id: "a2", metaId: "act_2", name: "حساب الأردن", writePermission: "write" },
    { id: "a3", metaId: "act_3", name: "حساب فاضي", writePermission: "read" },
  ];
  s.live = { a1: 4, a2: 9, a3: 0 };
  s.alerts = [];
});

describe("the words", () => {
  it("«قراءة» with ads running is unprotected; «قراءة وكتابة», or nothing running, is not", () => {
    expect(isUnprotected("read", 1)).toBe(true);
    expect(isUnprotected("read", 0)).toBe(false);
    expect(isUnprotected("write", 9)).toBe(false);
  });
  it("the sentence says the warning and the fix, with the account and the number", () => {
    expect(UNPROTECTED_WARNING).toBe("⚠️ الأمان التلقائي ما بيحمي هالحساب");
    expect(UNPROTECTED_FIX).toBe("🔧 حوّله قراءة وكتابة");
    const t = unprotectedSentence("حساب سوريا", 4);
    expect(t).toContain(UNPROTECTED_WARNING);
    expect(t).toContain("«حساب سوريا»");
    expect(t).toContain("4 إعلانات شغّالة");
    expect(t).toContain(UNPROTECTED_FIX);
    expect(unprotectedSentence("x", 1)).toContain("إعلان واحد شغّال");
  });
});

describe("which accounts", () => {
  it("only a «قراءة» account with ads running; the writable one and the empty one are left out", async () => {
    expect(await unprotectedAccounts()).toEqual([{ metaId: "act_1", name: "حساب سوريا", liveAds: 4 }]);
  });
  it("an account with no ads at all is not asked about twice (one count per «قراءة» account, none for a writable one)", async () => {
    s.live = {};
    expect(await unprotectedAccounts()).toEqual([]);
  });
});

describe("the hourly safety run", () => {
  it("raises one warning alert per unprotected account and returns their names", async () => {
    expect(await raiseUnprotectedAlerts(DAY_START)).toEqual(["حساب سوريا"]);
    expect(s.alerts).toHaveLength(1);
    expect(s.alerts[0]).toMatchObject({ kind: "safety.read_account", tone: "warn", href: "/settings/connections#account-permissions" });
    expect(s.alerts[0]!.text).toContain(UNPROTECTED_WARNING);
    expect(s.alerts[0]!.text).toContain(UNPROTECTED_FIX);
  });
  it("the next hours name the account again but do not repeat the alert inside the day", async () => {
    await raiseUnprotectedAlerts(DAY_START);
    expect(await raiseUnprotectedAlerts(DAY_START)).toEqual(["حساب سوريا"]);
    expect(s.alerts).toHaveLength(1);
  });
  it("the run's own stats carry the names, and a failed read never fails the watch", () => {
    const src = readFileSync("src/jobs/rules-run.ts", "utf8");
    expect(src).toContain("raiseUnprotectedAlerts(midnightOf(now)).catch(() => [])");
    expect(src).toContain('writeMode() === "live" ? await raiseUnprotectedAlerts');
    expect(src).toContain("stats.unprotected = unprotected");
  });
  it("it only reads and writes alerts: nothing in it reaches Meta", () => {
    const src = readFileSync("src/server/account-permission.ts", "utf8");
    const part = src.slice(src.indexOf("export async function raiseUnprotectedAlerts"));
    expect(part).not.toMatch(/@\/meta|fetch\(/);
  });
});

describe("the site", () => {
  it("the account's row shows the warning and the fix when it is unprotected", () => {
    const ui = readFileSync("src/components/settings/account-permissions.tsx", "utf8");
    expect(ui).toContain("isUnprotected(a.permission, a.liveAds)");
    expect(ui).toContain("UNPROTECTED_WARNING");
    expect(ui).toContain("UNPROTECTED_FIX");
  });
});
