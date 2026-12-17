/** D365 · «غيّر الاسم»: the pure check, the write and its read-back, the proposal (one change, kind rename), and the way back. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renameProblem } from "@/core/group-rename";
import { isSignificant, spendDeltaDaily } from "@/core/changeset";
import { lowersSpendOnly } from "@/core/account-permission";
import { itemVerdict } from "@/core/account-permission";
import { modeFor } from "@/core/autonomy";
import { payloadOf, applyItem } from "@/meta/write";
import type { ChangeItemDraft } from "@/core/changeset";
import type { MetaClient } from "@/meta/client";

const OLD = "BROAD_ADV_SP_CPT0011_v1";
const NEW = "BROAD_ADV_SP_CPT0011_v2";

describe("the check", () => {
  it("a name in the site's shape, new, among the campaign's names, passes", () => {
    expect(renameProblem({ current: OLD, next: NEW, siblings: [OLD, "BROAD_ADV_SP_CPT0012_v1"] })).toBeNull();
    expect(renameProblem({ current: OLD, next: `  ${NEW}  `, siblings: [] })).toBeNull();
  });
  it("refuses, in words: empty, the same name, a name the site cannot read, a name already used in the campaign, too long, a control character", () => {
    expect(renameProblem({ current: OLD, next: "  ", siblings: [] })).toContain("اكتب");
    expect(renameProblem({ current: OLD, next: OLD, siblings: [] })).toContain("الحالي");
    expect(renameProblem({ current: OLD, next: "مجموعة جديدة", siblings: [] })).toContain("بصيغة الموقع");
    expect(renameProblem({ current: OLD, next: NEW, siblings: [NEW] })).toContain("بنفس الاسم");
    expect(renameProblem({ current: OLD, next: `BROAD_ADV_SP_CPT0011_v${"9".repeat(300)}`, siblings: [] })).toContain("طويل");
    expect(renameProblem({ current: OLD, next: `${NEW}\n`.replace(/\n$/, "\u0007"), siblings: [] })).toContain("رموز");
  });
});

const item = (over: Partial<ChangeItemDraft> = {}): ChangeItemDraft => ({ op: "rename", objectType: "adset", objectId: "111111", before: { name: OLD }, after: { name: NEW }, ...over });
function fakeMeta(answer: Record<string, unknown> | ((p: Record<string, unknown>) => Record<string, unknown>)) {
  const posts: { path: string; params: Record<string, unknown> }[] = [];
  const gets: { id: string; fields?: string }[] = [];
  let last: Record<string, unknown> = {};
  const client = {
    async post(path: string, params: Record<string, unknown>) {
      posts.push({ path, params });
      last = typeof answer === "function" ? answer(params) : answer;
      return { success: true };
    },
    async get(id: string, o: { fields?: string } = {}) {
      gets.push({ id, fields: o.fields });
      return last;
    },
  } as unknown as MetaClient;
  return { client, posts, gets };
}

describe("the write", () => {
  it("writes the name and nothing else, reads the name back, and is verified only when Meta says the new name", async () => {
    expect(payloadOf(item())).toEqual({ name: NEW });
    const ok = fakeMeta((p) => ({ name: p.name }));
    const r = await applyItem(item(), "live", ok.client);
    expect(ok.posts).toEqual([{ path: "111111", params: { name: NEW } }]);
    expect(ok.gets[0]).toMatchObject({ id: "111111", fields: "name" });
    expect(r.verified).toBe(true);
    const bad = fakeMeta(() => ({ name: OLD }));
    expect((await applyItem(item(), "live", bad.client)).verified).toBe(false);
  });
  it("a trial sends nothing", async () => {
    const m = fakeMeta({});
    const r = await applyItem(item(), "dry_run", m.client);
    expect(m.posts).toEqual([]);
    expect(r.response).toMatchObject({ dryRun: true, wouldPost: { id: "111111", name: NEW } });
  });
});

describe("a rename that cannot be undone or is empty is never sent", () => {
  it("no new name, or no old name to go back to: it throws before any post", async () => {
    const m = fakeMeta({});
    await expect(applyItem(item({ after: { name: "" } }), "live", m.client)).rejects.toThrow("ناقص");
    await expect(applyItem(item({ before: {} }), "live", m.client)).rejects.toThrow("ناقص");
    expect(m.posts).toEqual([]);
  });
});

describe("what a rename is NOT (the engine's pure rules)", () => {
  it("it moves no money, restarts no learning, lowers nothing, and on a «قراءة» account it is not sent", () => {
    expect(spendDeltaDaily([item()])).toBe(0);
    expect(isSignificant(item())).toBe(false);
    expect(lowersSpendOnly([item()])).toBe(false);
    expect(itemVerdict(item(), { permission: "read", cleanAt: null }, true).send).toBe(false);
    expect(itemVerdict(item(), { permission: "write", cleanAt: new Date() }, true).send).toBe(true);
  });
});

describe("who executes", () => {
  it("a rename waits for a person on an account that runs at level 1 or 2 (like a new ad), and only runs by itself at level 3; at level 0 it is a suggestion", () => {
    expect([0, 1, 2, 3].map((l) => modeFor("rename", l as 0 | 1 | 2 | 3))).toEqual(["suggest", "approval", "approval", "auto"]);
  });
  it("a rename is no direction of spend: the loop guard skips it on both sides, and the site's copy takes the page, concept and audience of the new name", () => {
    const src = readFileSync("src/server/changes.ts", "utf8");
    expect(src).toContain('if (i.op === "rename") continue;');
    expect(src).toContain('h.op !== "rename"');
    expect(src).toContain("renamedParts(i.after.name");
    expect(src).toContain('before.name ? [{ op: "rename"');
  });
  it("a waiting rename does not make the group «busy» for the night round and the scale run, and it is a locked row on the «مين بينفّذ» screen", () => {
    expect(readFileSync("src/server/changes.ts", "utf8")).toContain('op: { not: "rename" }');
    expect(readFileSync("src/core/who-executes.ts", "utf8")).toMatch(/kind: "rename", title: "تغيير اسم مجموعة", fixed:/);
  });
  it("the engine mirrors the new name onto the site's copy and undoes a rename by writing the old one back", () => {
    const src = readFileSync("src/server/changes.ts", "utf8");
    expect(src).toContain('i.op === "rename" ? { name: i.after.name ?? "" }');
    expect(src).toContain('{ op: "rename", objectType, objectId: i.objectId, before: { name: after.name }, after: { name: before.name } }');
  });
});

// ───────────── the proposal, with a fake database ─────────────

const s = vi.hoisted(() => ({
  set: null as null | Record<string, unknown>,
  siblings: [] as { name: string }[],
  open: null as null | { id: string },
  proposed: [] as Record<string, unknown>[],
  permission: "write" as "write" | "read",
  hiddenCampaigns: [] as string[],
  hiddenAccounts: [] as string[],
}));
vi.mock("@/server/account-permission", () => ({ loadAccountStates: async (ids: string[]) => new Map(ids.map((i) => [i, { permission: s.permission, cleanAt: null }])) }));
vi.mock("@/server/hidden-accounts", () => ({ loadHiddenAccounts: async () => s.hiddenAccounts }));
vi.mock("@/server/not-ours", () => ({ loadHiddenCampaigns: async () => s.hiddenCampaigns }));
vi.mock("@/server/db", () => ({ db: { adSet: { findUnique: async () => s.set, findMany: async () => s.siblings }, changeSet: { findFirst: async () => s.open } } }));
vi.mock("@/server/changes", () => ({ propose: async (p: Record<string, unknown>) => (s.proposed.push(p), { id: "cs1", state: "pending_approval" }) }));

import { proposeRename } from "@/server/group-rename";

const owner = { id: "u1", role: "OWNER", demo: false } as never;
const reset = () => {
  s.set = { metaId: "111111", name: OLD, campaignId: "c1", campaign: { metaId: "222222", account: { metaId: "act_100" } } };
  s.permission = "write";
  s.hiddenCampaigns = [];
  s.hiddenAccounts = [];
  s.siblings = [{ name: "BROAD_ADV_SP_CPT0012_v1" }];
  s.open = null;
  s.proposed = [];
};

describe("the press (proposeRename)", () => {
  it("is refused in words on an account on «قراءة» and on a campaign or account the owner took off — before anybody approves", async () => {
    reset();
    s.permission = "read";
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("قراءة") });
    reset();
    s.hiddenCampaigns = ["222222"];
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("مش إلنا") });
    reset();
    s.hiddenAccounts = ["act_100"];
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 422 });
    expect(s.proposed.length).toBe(0);
  });
  it("the sentence says when the new name moves the group to another page or concept", async () => {
    reset();
    await proposeRename({ adSetId: "111111", name: "BROAD_ADV_VP_CPT0022_v1" }, owner);
    expect((s.proposed[0] as { sentence: string }).sentence).toContain("الصفحة والمفهوم");
    reset();
    await proposeRename({ adSetId: "111111", name: NEW }, owner);
    expect((s.proposed[0] as { sentence: string }).sentence).not.toContain("⚠️");
  });
  it("sends ONE change of kind rename, on the group's account, with the old name kept to go back to", async () => {
    reset();
    const out = await proposeRename({ adSetId: "111111", name: NEW }, owner);
    expect(out).toMatchObject({ from: OLD, to: NEW });
    expect(s.proposed.length).toBe(1);
    expect(s.proposed[0]).toMatchObject({ kind: "rename", source: "user", sourceRef: "rename:111111", accountMetaId: "act_100", items: [{ op: "rename", objectType: "adset", objectId: "111111", before: { name: OLD }, after: { name: NEW } }] });
  });
  it("refuses in words: an unknown group (404), a name that does not read or is used in the campaign (422), a rename already waiting (409), and a role that may not propose (403)", async () => {
    reset();
    s.set = null;
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 404 });
    reset();
    await expect(proposeRename({ adSetId: "111111", name: "اسم" }, owner)).rejects.toMatchObject({ status: 422 });
    s.siblings = [{ name: NEW }];
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 422 });
    reset();
    s.open = { id: "x" };
    await expect(proposeRename({ adSetId: "111111", name: NEW }, owner)).rejects.toMatchObject({ status: 409 });
    reset();
    await expect(proposeRename({ adSetId: "111111", name: NEW }, { id: "u2", role: "VIEWER", demo: false } as never)).rejects.toMatchObject({ status: 403 });
    expect(s.proposed.length).toBe(0);
  });
});
