/** v7 · 9-A3 (D274) · the topic settings of the results page: a topic being added must be one the register knows; one already stored (and gone since) does not lock the list. */
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ stored: [] as string[], saved: [] as unknown[] }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return { ...actual, requireCapability: async () => ({ id: "u1", demo: false }) };
});
vi.mock("@/server/settings", () => ({
  getSetting: async () => h.stored,
  setSetting: async (_k: string, v: unknown) => { h.saved.push(v); return 2; },
}));
vi.mock("@/server/topics", () => ({ loadBook: async () => ({}) }));
vi.mock("@/core/telegram-topics", () => ({ topicRows: () => [{ key: "tp-a" }, { key: "tp-b" }] }));
vi.mock("@/server/market-links", () => ({ relinkCampaigns: async () => undefined }));
vi.mock("@/server/demo", () => ({ rememberDemoSwitch: () => undefined }));

import { POST } from "@/app/api/settings/[key]/route";

const put = (key: string, value: unknown) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key }) });

describe("the topic settings", () => {
  it("accept topics the register knows and refuse a key it does not", async () => {
    h.stored = [];
    expect((await put("results.customerTopics", ["tp-a"])).status).toBe(200);
    expect((await put("results.customerTopics", ["tp-a", "nowhere"])).status).toBe(400);
    expect((await put("results.ownerTopic", "tp-b")).status).toBe(200);
    expect((await put("results.ownerTopic", "nowhere")).status).toBe(400);
  });
  it("the owner topic may be emptied", async () => {
    expect((await put("results.ownerTopic", "")).status).toBe(200);
  });
  it("a key stored before and gone from the register stays editable: only a new key is checked", async () => {
    h.stored = ["gone"];
    expect((await put("results.customerTopics", ["gone", "tp-a"])).status).toBe(200);
    expect((await put("results.customerTopics", [])).status).toBe(200);
    expect((await put("results.customerTopics", ["gone", "other-gone"])).status).toBe(400);
  });
});
