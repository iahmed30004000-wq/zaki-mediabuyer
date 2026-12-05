/**
 * D196: a shut ad account that spent nothing in the last 30 days rings no alert (it stays restricted, level 0, and the connections page says it in a line); the alert stays for an account that works and gets
 * shut, or whose status changes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ accounts: [] as Row[], health: [] as Row[], alerts: [] as Row[], spendObjects: [] as string[], ads: [] as Row[] }));
vi.mock("@/server/db", () => ({
  db: {
    adAccount: { findMany: async () => s.accounts },
    reviewIssue: { count: async () => 0, findMany: async () => [] },
    accountHealth: {
      findFirst: async ({ where }: Row) => [...s.health].reverse().find((h) => h.accountMetaId === where.accountMetaId) ?? null,
      create: async ({ data }: Row) => void s.health.push(data),
    },
    alert: { create: async ({ data }: Row) => void s.alerts.push(data) },
    freeze: { findFirst: async () => null, create: async () => ({}) },
    insightDaily: { groupBy: async () => s.spendObjects.map((objectId) => ({ objectId })) },
    ad: { findMany: async ({ where }: Row) => s.ads.filter((a) => where.metaId.in.includes(a.metaId)) },
  },
}));

import { checkAccounts } from "@/jobs/account-safety";
import { shouldAlertRestricted } from "@/core/account-safety";
import { quietShutAccounts } from "@/server/account-activity";

const NOW = new Date("2026-12-05T10:00:00Z");
const account = (id: string, name: string, status: string) => ({ id, metaId: `act_${id}`, name, status, paymentStatus: null });
const adOf = (metaId: string, accountId: string) => ({ metaId, adSet: { campaign: { accountId } } });

beforeEach(() => {
  s.accounts = [];
  s.health = [];
  s.alerts = [];
  s.spendObjects = [];
  s.ads = [];
});

describe("the rule", () => {
  const prev = (verdict: string, status: string) => ({ verdict, status });
  it("a shut account with no spend in 30 days is never an alert; one that spent is, once, and again only when its status changes", () => {
    expect(shouldAlertRestricted({ downgrade: true, spentLast30Days: false, previous: null, status: "2" })).toBe(false);
    expect(shouldAlertRestricted({ downgrade: true, spentLast30Days: true, previous: null, status: "2" })).toBe(true);
    expect(shouldAlertRestricted({ downgrade: true, spentLast30Days: true, previous: prev("ok", "1"), status: "2" })).toBe(true);
    expect(shouldAlertRestricted({ downgrade: true, spentLast30Days: true, previous: prev("restricted", "2"), status: "2" })).toBe(false);
    expect(shouldAlertRestricted({ downgrade: true, spentLast30Days: true, previous: prev("restricted", "3"), status: "2" })).toBe(true);
    expect(shouldAlertRestricted({ downgrade: false, spentLast30Days: true, previous: null, status: "1" })).toBe(false);
  });
});

describe("the safety job", () => {
  it("rings nothing for a shut account that spent nothing, but still records it as restricted", async () => {
    s.accounts = [account("1", "richy 5", "3"), account("2", "كيوان 2", "2")];
    const r = await checkAccounts(NOW);
    expect(s.alerts).toEqual([]);
    expect(r.quiet).toBe(2);
    expect(s.health.map((h) => h.verdict)).toEqual(["restricted", "restricted"]);
  });

  it("rings for a shut account that spent in the last 30 days, once — the second hour is quiet", async () => {
    s.accounts = [account("3", "كيوان 3", "2")];
    s.spendObjects = ["ad1"];
    s.ads = [adOf("ad1", "3")];
    await checkAccounts(NOW);
    expect(s.alerts).toHaveLength(1);
    expect(s.alerts[0]).toMatchObject({ kind: "account_restricted", tone: "danger" });
    await checkAccounts(new Date(NOW.getTime() + 3_600_000));
    expect(s.alerts).toHaveLength(1);
    // its status changes (disabled → payment late): a new alert
    s.accounts = [account("3", "كيوان 3", "3")];
    await checkAccounts(new Date(NOW.getTime() + 7_200_000));
    expect(s.alerts).toHaveLength(2);
  });

  it("an active account never rings", async () => {
    s.accounts = [account("4", "كيوان 4", "1")];
    s.spendObjects = ["ad4"];
    s.ads = [adOf("ad4", "4")];
    await checkAccounts(NOW);
    expect(s.alerts).toEqual([]);
  });
});

describe("the line on the connections page", () => {
  it("lists the shut accounts with no spend, in Meta's own words; an account that spent, or an active one, is not there", async () => {
    s.accounts = [account("1", "richy 5", "3"), account("3", "كيوان 3", "2"), account("4", "كيوان 4", "1"), account("2", "كيوان 2", "2")];
    s.spendObjects = ["ad3"];
    s.ads = [adOf("ad3", "3")];
    expect(await quietShutAccounts(NOW)).toEqual([
      { name: "richy 5", word: "دفعة متأخرة" },
      { name: "كيوان 2", word: "معطّل" },
    ]);
  });
});
