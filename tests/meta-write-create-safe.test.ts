/** B7d · a create that has been POSTed is never a throw: no id in the answer, a failed read-back and a copy that came out not paused are all ANSWERS (nothing is made twice), and a copy that is not paused is paused at once. */
import { describe, expect, it } from "vitest";
import type { MetaClient } from "@/meta/client";
import type { ChangeItemDraft } from "@/core/changeset";
import { verifyCreated } from "@/core/verify";
import { applyItem } from "@/meta/write";

const item: ChangeItemDraft = { op: "create", objectType: "adset", objectId: "{{ref:r}}", before: {}, after: { endpoint: "/1/copies", payload: { deep_copy: true, status_option: "PAUSED" }, ref: "r", name: "n", status: "PAUSED", idField: "copied_adset_id", expect: { type: "adset", statusOnly: true } } as never };
const fake = (answer: Record<string, unknown>, read: Record<string, unknown> | Error) => {
  const posts: { path: string; body: unknown }[] = [];
  const client = {
    post: async (path: string, body: unknown) => (posts.push({ path, body }), path === "/1/copies" ? answer : {}),
    get: async () => {
      if (read instanceof Error) throw read;
      return read;
    },
  } as unknown as MetaClient;
  return { client, posts };
};

describe("applyItem · create after the POST", () => {
  it("reads the new id from the field the template names", async () => {
    const { client } = fake({ copied_adset_id: "999" }, { status: "PAUSED" });
    const r = await applyItem(item, "live", client);
    expect(r).toMatchObject({ createdId: "999", verified: true });
  });
  it("an answer without the id is a not-verified answer, not a throw", async () => {
    const { client } = fake({ other: "1" }, { status: "PAUSED" });
    const r = await applyItem(item, "live", client);
    expect(r.verified).toBe(false);
    expect(r.mismatches?.[0]?.sentence).toMatch(/ما في|بلا رقم/);
  });
  it("a read-back that fails is a not-verified answer that keeps the new id", async () => {
    const { client } = fake({ copied_adset_id: "999" }, new Error("down"));
    const r = await applyItem(item, "live", client);
    expect(r).toMatchObject({ verified: false, createdId: "999" });
  });
  it("a copy that came out ACTIVE is paused at once and reported", async () => {
    const { client, posts } = fake({ copied_adset_id: "999" }, { status: "ACTIVE" });
    const r = await applyItem(item, "live", client);
    expect(r.verified).toBe(false);
    expect(posts.some((p) => p.path === "999" && JSON.stringify(p.body) === JSON.stringify({ status: "PAUSED" }))).toBe(true);
  });
});

describe("verifyCreated · statusOnly", () => {
  it("looks at the status only (the copy carries the source's settings, not the launch template's)", () => {
    expect(verifyCreated("x", { status: "PAUSED", targeting: {} }, { type: "adset", statusOnly: true })).toEqual([]);
    expect(verifyCreated("x", { status: "ACTIVE" }, { type: "adset", statusOnly: true })).toHaveLength(1);
  });
});

describe("applyItem · pause when unsure", () => {
  it("a failed read-back pauses the new ad group and says so", async () => {
    const { client, posts } = fake({ copied_adset_id: "999" }, new Error("down"));
    const r = await applyItem(item, "live", client);
    expect(posts.some((p) => p.path === "999" && JSON.stringify(p.body) === JSON.stringify({ status: "PAUSED" }))).toBe(true);
    expect(r.mismatches?.[0]?.sentence).toMatch(/وقّفناه/);
  });
  it("a status that Meta did not return is a mismatch for a status-only check", () => {
    expect(verifyCreated("x", {}, { type: "adset", statusOnly: true })).toHaveLength(1);
  });
});
