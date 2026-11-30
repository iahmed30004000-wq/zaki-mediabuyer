import { describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ events: [] as { action: string; after: unknown }[] }));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, d: { after: unknown }) => void s.events.push({ action, after: d.after }) }));

import { judgeCapacity, CAPACITY_DEFAULTS, type CapacityReading } from "@/core/replies";
import { inboxTitle, minutesOf, readCapacity, repliesFromEnv } from "@/adapters/replies";
import { connStatus, jobReason } from "@/core/connection-status";
import { testRow } from "@/server/connection-tests";
import { detect, type AlertFacts } from "@/core/alerts";

const now = new Date("2026-11-04T12:00:00Z");
const fine: CapacityReading = { unanswered: 12, firstResponseMin: 6, replyMin: 4, hour: null, day: null, inboxes: [], timesRefused: false, at: new Date("2026-11-04T11:50:00Z") };

describe("replies capacity (spec 9.3 · 9.8 · T2.4)", () => {
  it("a calm inbox lets message campaigns scale", () => expect(judgeCapacity(fine, 0, CAPACITY_DEFAULTS, now)).toEqual({ ok: true, cause: null, sentence: null }));
  it("the replies system not answering is the worst case: held", () => expect(judgeCapacity(null, null, CAPACITY_DEFAULTS, now)).toMatchObject({ ok: false, cause: "down" }));
  it("a reading older than the limit is held even if the numbers were good", () => {
    expect(judgeCapacity({ ...fine, at: new Date("2026-11-04T08:00:00Z") }, 0, CAPACITY_DEFAULTS, now)).toMatchObject({ ok: false, cause: "stale" });
    expect(judgeCapacity(fine, 5, CAPACITY_DEFAULTS, now)).toMatchObject({ ok: false, cause: "stale" });
  });
  it("too many waiting, or a slow first answer, holds it — with the numbers in the sentence", () => {
    const behind = judgeCapacity({ ...fine, unanswered: 80 }, 0, CAPACITY_DEFAULTS, now);
    expect(behind).toMatchObject({ ok: false, cause: "behind" });
    expect(behind.sentence).toContain("80");
    expect(judgeCapacity({ ...fine, firstResponseMin: 45 }, 0, CAPACITY_DEFAULTS, now)).toMatchObject({ ok: false, cause: "slow" });
  });
  it("a time nobody measured does not hold by itself", () => expect(judgeCapacity({ ...fine, firstResponseMin: null }, 0, CAPACITY_DEFAULTS, now).ok).toBe(true));
  it("the limits are the owner's: a stricter one holds a reading the default allows", () => expect(judgeCapacity(fine, 0, { ...CAPACITY_DEFAULTS, maxUnanswered: 10 }, now).ok).toBe(false));
});

interface Asked {
  url: URL;
  headers: Headers;
  redirect: RequestRedirect | undefined;
}

/** A Chatwoot that answers its three doors; `change` replaces the answer of a door. */
function chatwoot(change: (url: URL) => Response | null = () => null) {
  const asked: Asked[] = [];
  const answer = (b: unknown) => new Response(JSON.stringify(b));
  const f = (async (u: string, init: RequestInit) => {
    const url = new URL(u);
    asked.push({ url, headers: new Headers(init.headers), redirect: init.redirect });
    const other = change(url);
    if (other) return other;
    const inbox = url.searchParams.get("inbox_id") ?? url.searchParams.get("id");
    if (url.pathname.endsWith("/conversations/meta")) return answer({ meta: { mine_count: 1, assigned_count: 30, unassigned_count: inbox ? 3 : 7, all_count: 37, sender: "x" } });
    if (url.pathname.endsWith("/inboxes")) return answer({ payload: [{ id: 4, name: "Shop one", phone_number: "+962790000000", webhook_url: "https://secret.example" }] });
    const lastHour = Number(url.searchParams.get("until")) - Number(url.searchParams.get("since")) === 3600;
    return answer({ conversations_count: lastHour ? 5 : 90, incoming_messages_count: 40, avg_first_response_time: lastHour ? "360" : 1200, reply_time: lastHour ? null : 300, previous: { conversations_count: 1 } });
  }) as unknown as typeof fetch;
  return { f, asked };
}
const opts = (f: typeof fetch) => ({ baseUrl: "https://chat.example/", token: "key-example", accountId: "1", fetch: f });
const refused = () => new Response(JSON.stringify({ error: "x" }), { status: 401 });

describe("the Chatwoot adapter", () => {
  it("reads who waits and how long the answers take — the account and each inbox, last hour and last day", async () => {
    const { f } = chatwoot();
    const r = await readCapacity(opts(f), now);
    // the hour measured a first answer (6 min) but no next answer: that one comes from the day
    expect(r).toMatchObject({ unanswered: 7, firstResponseMin: 6, replyMin: 5, timesRefused: false });
    expect(r.hour).toEqual({ firstResponseMin: 6, replyMin: null, conversations: 5, incoming: 40 });
    expect(r.day).toEqual({ firstResponseMin: 20, replyMin: 5, conversations: 90, incoming: 40 });
    expect(r.inboxes).toEqual([{ id: 4, name: "Shop one", unanswered: 3, hour: r.hour, day: r.day }]);
  });

  it("sends its own header, only reads, follows no redirect, and asks for the right windows", async () => {
    const { f, asked } = chatwoot();
    await readCapacity(opts(f), now);
    for (const a of asked) {
      expect(a.url.origin).toBe("https://chat.example");
      expect(a.headers.get("api_access_token")).toBe("key-example");
      expect(a.headers.get("authorization")).toBeNull();
      expect(a.redirect).toBe("error");
      expect(a.url.search).not.toContain("key-example");
    }
    expect(asked[0]!.url.pathname + asked[0]!.url.search).toBe("/api/v1/accounts/1/conversations/meta?status=open");
    const until = Math.floor(now.getTime() / 1000);
    expect(asked.find((a) => a.url.pathname === "/api/v2/accounts/1/reports/summary")!.url.search).toBe(`?type=account&since=${until - 3600}&until=${until}`);
    expect(new Set(asked.map((a) => a.url.pathname))).toEqual(new Set(["/api/v1/accounts/1/conversations/meta", "/api/v1/accounts/1/inboxes", "/api/v2/accounts/1/reports/summary"]));
  });

  it("keeps counts, times and the inbox title — nothing else of the answer, and no title that is a phone number", async () => {
    const { f } = chatwoot((url) => (url.pathname.endsWith("/inboxes") ? new Response(JSON.stringify({ payload: [{ id: 9, name: "+962 79 000 0000", phone_number: "+962790000000" }] })) : null));
    const text = JSON.stringify(await readCapacity(opts(f), now));
    expect(text).not.toMatch(/962|webhook|secret|sender|key-example/);
    expect(text).toContain("صندوق 9");
    expect(inboxTitle(2, "Shop two")).toBe("Shop two");
  });

  it("nothing measured is null, never zero", () => {
    for (const v of [null, undefined, "", "0", 0, "abc"]) expect(minutesOf(v), String(v)).toBeNull();
    expect(minutesOf(90)).toBe(1.5);
  });

  it("a user who may not see the reports still gives the waiting count, and says the times were refused", async () => {
    const { f, asked } = chatwoot((url) => (url.pathname.includes("/api/v2/") ? refused() : null));
    const r = await readCapacity(opts(f), now);
    expect(r).toMatchObject({ unanswered: 7, firstResponseMin: null, replyMin: null, hour: null, day: null, timesRefused: true });
    expect(asked.filter((a) => a.url.pathname.includes("/api/v2/"))).toHaveLength(1);
  });

  it("a rejected token, a failing report and a user in no inbox are errors, not a calm zero", async () => {
    await expect(readCapacity(opts(chatwoot(() => refused()).f), now)).rejects.toThrow(/answered 401/);
    await expect(readCapacity(opts(chatwoot((u) => (u.pathname.includes("/api/v2/") ? new Response("{}", { status: 503 }) : null)).f), now)).rejects.toThrow(/answered 503/);
    await expect(readCapacity(opts(chatwoot((u) => (u.pathname.endsWith("/inboxes") ? new Response(JSON.stringify({ payload: [] })) : null)).f), now)).rejects.toThrow("مش مضاف لأي صندوق");
  });

  it("an account number that is not a number asks nothing", async () => {
    const { f, asked } = chatwoot();
    await expect(readCapacity({ ...opts(f), accountId: "1/../2" }, now)).rejects.toThrow("رقم");
    expect(asked).toEqual([]);
  });

  it("the account is 1 unless the site says another", () => {
    const before = { ...process.env };
    try {
      Object.assign(process.env, { REPLIES_BASE_URL: "https://chat.example", REPLIES_TOKEN: "t" });
      delete process.env.REPLIES_ACCOUNT_ID;
      expect(repliesFromEnv()?.accountId).toBe("1");
      process.env.REPLIES_ACCOUNT_ID = "3";
      expect(repliesFromEnv()?.accountId).toBe("3");
    } finally {
      process.env = before;
    }
  });
});

describe("«اختبر الربط» and the row", () => {
  const run = async (f: typeof fetch) => {
    const before = { ...process.env };
    Object.assign(process.env, { REPLIES_BASE_URL: "https://chat.example", REPLIES_TOKEN: "key-example" });
    try {
      return await testRow("replies", "u", f);
    } finally {
      process.env = before;
    }
  };

  it("is ONE call, the counts", async () => {
    const { f, asked } = chatwoot();
    const r = await run(f);
    expect(r).toMatchObject({ ok: true });
    expect(r.message).toContain("7");
    expect(asked.map((a) => a.url.pathname)).toEqual(["/api/v1/accounts/1/conversations/meta"]);
  });

  it("a 401 reads «مفصول» with the reason, and never echoes the token", async () => {
    const r = await run(chatwoot(() => refused()).f);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("رفض المفتاح");
    expect(r.message).not.toContain("key-example");
    expect(connStatus(true, [{ ok: r.ok, at: now, reason: r.message }])).toMatchObject({ state: "failed", reason: r.message });
    expect(jobReason("replies", "Replies /api/v1/accounts/1/conversations/meta answered 401", "نظام الردود")).toContain("رفض المفتاح");
  });
});

describe("the alert", () => {
  const calm: AlertFacts = { hour: 15, adsets: [], pixelPurchasesToday: 0, webOrdersToday: 0, cpmToday: null, impressionsToday: 0, cpm7: [], metaLinked: false, omsLinked: false, metaAgeHours: null, omsAgeHours: null, attributedPct: null, capiRejectedLastHour: 0, tokenDaysLeft: null };
  it("says it only when the replies system gave a problem", () => {
    expect(detect(calm)).toEqual([]);
    expect(detect({ ...calm, repliesProblem: "80 محادثة منتظرة" }).map((s) => s.key)).toEqual(["replies"]);
  });
});
