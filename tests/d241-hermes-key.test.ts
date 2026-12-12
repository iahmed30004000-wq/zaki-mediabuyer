/**
 * D241 · Hermes's own key. The key is made in the settings (owner only), holds ONE scope (`mcp:hermes`) and reaches nine tools — the video queue, the handoff queue, `log_run` and `notify` — and nothing else;
 * a stopped key is refused; every call is recorded under «hermes»; and Muse's key (and every older one) keeps working exactly as it did. The database is the engine's in-memory stand-in.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_KEY_SCOPES, AGENT_SCOPES, HERMES_TOOLS, MCP_SCOPES, SCOPE_AR, TOOL_SCOPE, agentKeyProblem, isMcpToken, toolAllowed, toolsOf } from "@/core/token-scopes";
import { HERMES_TOKEN_PLACEHOLDER, hermesSetup } from "@/core/agent-test";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, any>, audits: [] as { actor: any; action: string; target: any; change: any }[], caller: { id: "owner1", demo: false } as { id: string; demo: boolean } }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const hasAny = (scopes: string[], want: string[]) => scopes.some((s) => want.includes(s));
  h.db = Object.assign(base, {
    videoRequest: makeTable(() => ({}), [], () => new Date("2026-12-12T10:00:00Z")),
    // the stand-in does not know the array operators the token list uses: the same questions, answered by hand
    apiToken: Object.assign(base.apiToken, {
      count: async (a: any) => (base.apiToken as any).rows.filter((r: any) => !r.revokedAt && hasAny(r.scopes, a.where.scopes.hasSome)).length,
      findMany: async () => [...(base.apiToken as any).rows],
    }),
  });
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => {
  const real = await orig<typeof import("@/server/audit")>();
  return { ...real, audit: async (actor: unknown, action: string, target: unknown, change: unknown) => void h.audits.push({ actor, action, target, change }) };
});
vi.mock("@/server/auth", async (orig) => {
  const real = await orig<typeof import("@/server/auth")>();
  return { ...real, requireCapability: async () => h.caller };
});
vi.mock("@/server/env", () => ({ appOrigin: () => "https://mb.test" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { hashToken } from "@/server/api-token";
import { TOOLS } from "@/server/mcp/tools";
import { POST as mcpPOST } from "@/app/mcp/route";
import { GET as tokensGET, POST as tokensPOST } from "@/app/api/mcp/tokens/route";
import { DELETE as tokenDELETE } from "@/app/api/mcp/tokens/[id]/route";
import { GET as agentTestGET } from "@/app/api/agents/[key]/test/route";

const rpc = (name: string, args: unknown, id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const post = (token: string, body: unknown) => mcpPOST(new Request("https://mb.test/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
const listOf = async (token: string) => (((await (await post(token, { jsonrpc: "2.0", id: 1, method: "tools/list" })).json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name)).sort();
const callText = async (token: string, name: string, args: unknown = {}) => {
  const res = await post(token, rpc(name, args));
  const body = (await res.json()) as { result?: { content: { text: string }[]; isError?: boolean } };
  return { status: res.status, text: body.result?.content?.[0]?.text ?? "", isError: !!body.result?.isError };
};
const makeKey = (body: Record<string, unknown>) => tokensPOST(new Request("https://mb.test/api/mcp/tokens", { method: "POST", body: JSON.stringify(body) }));

let hermes = "";
beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  h.caller = { id: "owner1", demo: false };
  for (const [key, name] of [["claude", "Claude"], ["muse", "ميوز"], ["hermes", "هيرميز"]] as const) await h.db.actor.create({ data: { key, name, kind: "agent" } });
  // the key as the card makes it: the request asks for more than Hermes may hold, and the site gives it its own scope only
  const res = await makeKey({ name: "hermes", kind: "mcp", scopes: ["mcp:read", "mcp:push", "mcp:ask"], actorKey: "hermes" });
  expect(res.status).toBe(200);
  hermes = ((await res.json()) as { token: string }).token;
});

describe("the scope", () => {
  it("is nine tools and nothing else: not Meta, not money, not approvals, not rules, not customers", () => {
    expect([...HERMES_TOOLS].sort()).toEqual(["claim_handoff", "claim_video_request", "complete_handoff", "complete_video_request", "create_handoff", "get_handoffs", "get_video_requests", "log_run", "notify"]);
    for (const t of HERMES_TOOLS) expect(toolAllowed(["mcp:hermes"], t), t).toBe(true);
    for (const t of Object.keys(TOOL_SCOPE).filter((x) => !HERMES_TOOLS.includes(x))) expect(toolAllowed(["mcp:hermes"], t), t).toBe(false);
    expect(toolAllowed(["mcp:hermes"], "no_such_tool")).toBe(false);
    expect(toolsOf(["mcp:hermes"]).sort()).toEqual([...HERMES_TOOLS].sort());
  });
  it("is an agent scope: not in the list a connector or a picker offers, but a real MCP scope with a sentence", () => {
    expect(AGENT_SCOPES).toEqual(["mcp:hermes"]);
    expect((MCP_SCOPES as readonly string[]).includes("mcp:hermes")).toBe(false);
    expect(isMcpToken(["mcp:hermes"])).toBe(true);
    expect(SCOPE_AR["mcp:hermes"].length).toBeGreaterThan(10);
  });
  it("belongs to Hermes alone, and Hermes holds nothing else", () => {
    expect(AGENT_KEY_SCOPES).toEqual({ hermes: ["mcp:hermes"] });
    expect(agentKeyProblem("hermes", ["mcp:hermes"])).toBeNull();
    expect(agentKeyProblem("hermes", ["mcp:hermes", "mcp:read"])).not.toBeNull();
    expect(agentKeyProblem("hermes", ["mcp:read"])).not.toBeNull();
    expect(agentKeyProblem("muse", ["mcp:hermes"])).not.toBeNull();
    expect(agentKeyProblem(null, ["mcp:hermes"])).not.toBeNull();
    expect(agentKeyProblem("muse", ["mcp:read", "mcp:run"])).toBeNull();
  });
});

describe("making the key", () => {
  it("stores exactly the Hermes scope, tied to hermes, whatever the request asked for; the key shows once", async () => {
    const [row] = h.db.apiToken.rows as { scopes: string[]; actorKey: string; name: string; tokenHash: string }[];
    expect(row).toMatchObject({ scopes: ["mcp:hermes"], actorKey: "hermes", name: "hermes", tokenHash: hashToken(hermes) });
    expect(hermes.startsWith("mbm_")).toBe(true);
    const list = (await (await tokensGET()).json()) as { tokens: { name: string; scopes: string[] }[] };
    expect(JSON.stringify(list)).not.toContain(hermes);
    expect(list.tokens.find((t) => t.name === "hermes")!.scopes).toEqual(["mcp:hermes"]);
  });
  it("another agent cannot get the Hermes scope, and an unknown agent is refused", async () => {
    const res = await makeKey({ name: "x", kind: "mcp", scopes: ["mcp:hermes"], actorKey: "muse" });
    expect(res.status).toBe(400);
    expect((await makeKey({ name: "x", kind: "mcp", scopes: ["mcp:read"], actorKey: "nobody" })).status).toBe(400);
  });
});

describe("what the key reaches on /mcp", () => {
  it("lists the nine tools and no other", async () => {
    expect(await listOf(hermes)).toEqual([...HERMES_TOOLS].sort());
  });
  it("refuses every other tool the server has, in words, and runs nothing", async () => {
    const others = TOOLS.map((t) => t.name).filter((n) => !HERMES_TOOLS.includes(n));
    expect(others.length).toBeGreaterThan(15);
    for (const name of others) {
      const r = await callText(hermes, name, {});
      expect(r.isError, name).toBe(true);
      expect(r.text, name).toContain("مفتاح هالوكيل بيفتح أدواته بس");
    }
    for (const name of ["get_rules", "get_approvals", "request_approval", "ack_approval", "push_metrics", "push_stock", "record_order", "end_order", "create_task", "update_task", "get_mode", "get_jobs", "tg_send", "tg_read"]) expect(others, name).toContain(name);
  });
  it("lets its nine tools through to their own handlers (an unknown id is the handler's answer, not a refusal of the key)", async () => {
    expect((await callText(hermes, "get_video_requests", {})).isError).toBe(false);
    expect((await callText(hermes, "get_handoffs", {})).isError).toBe(false);
    for (const name of ["claim_video_request", "claim_handoff"]) {
      const r = await callText(hermes, name, { id: "nope" });
      expect(r.text).not.toContain("مفتاح هالوكيل بيفتح أدواته بس");
    }
    expect(await listOf(hermes)).toContain("notify");
  });
  it("a batch cannot smuggle another tool in: it is not even known to the key", async () => {
    const res = await post(hermes, [rpc("get_video_requests", {}, 1), rpc("get_rules", {}, 2), rpc("request_approval", { title: "x" }, 3)]);
    const body = (await res.json()) as { id: number; result?: { isError?: boolean }; error?: unknown }[];
    expect(body.find((b) => b.id === 1)!.result?.isError).toBeFalsy();
    for (const id of [2, 3]) {
      const b = body.find((x) => x.id === id)!;
      expect(b.result?.isError === true || !!b.error, `call ${id}`).toBe(true);
    }
  });
  it("every call is recorded under the agent hermes (and never the key)", async () => {
    await callText(hermes, "get_video_requests", {});
    await callText(hermes, "get_rules", {});
    const calls = h.audits.filter((a) => a.action === "mcp.call");
    expect(calls.map((c) => c.target.id)).toEqual(["get_video_requests"]); // a refused call never ran, so it is not a call of a tool
    expect(calls[0]!.actor).toEqual({ type: "agent", id: "mcp:hermes" });
    expect(calls[0]!.change.after).toMatchObject({ agent: "hermes", error: false });
    expect(JSON.stringify(h.audits)).not.toContain(hermes);
  });
});

describe("a stopped key", () => {
  it("is refused at once: the list, a call, and a second stop is harmless", async () => {
    const id = (h.db.apiToken.rows as { id: string }[])[0]!.id;
    const del = () => tokenDELETE(new Request("https://mb.test/x", { method: "DELETE" }), { params: Promise.resolve({ id }) });
    expect((await del()).status).toBe(200);
    expect((h.db.apiToken.rows as { revokedAt: Date | null }[])[0]!.revokedAt).toBeInstanceOf(Date);
    for (const body of [{ jsonrpc: "2.0", id: 1, method: "tools/list" }, rpc("get_video_requests", {})]) expect((await post(hermes, body)).status).toBe(401);
    expect((await del()).status).toBe(200);
  });
  it("a key nobody made is refused", async () => {
    expect((await post("mbm_not-a-key-at-all", { jsonrpc: "2.0", id: 1, method: "tools/list" })).status).toBe(401);
  });
});

describe("the other keys are exactly what they were", () => {
  const MUSE_SCOPES = ["mcp:read", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff"];
  const museKey = async () => {
    const res = await makeKey({ name: "ميوز", kind: "mcp", scopes: MUSE_SCOPES, actorKey: "muse" });
    expect(res.status).toBe(200);
    return ((await res.json()) as { token: string }).token;
  };
  it("Muse's key keeps its scopes as the card asks, and lists the tools those scopes open — Hermes's scope adds nothing to them", async () => {
    const muse = await museKey();
    const row = (h.db.apiToken.rows as { actorKey: string; scopes: string[] }[]).find((t) => t.actorKey === "muse")!;
    expect(row.scopes).toEqual(MUSE_SCOPES);
    const want = Object.keys(TOOL_SCOPE).filter((t) => MUSE_SCOPES.includes(TOOL_SCOPE[t]!)).sort();
    expect(await listOf(muse)).toEqual(want);
    expect(want).toContain("get_rules");
    expect(want).not.toContain("push_metrics");
  });
  it("Muse's refusal of a tool it lacks is the old sentence, naming the scope", async () => {
    const muse = await museKey();
    const r = await callText(muse, "push_metrics", {});
    expect(r.isError).toBe(true);
    expect(r.text).toContain("بدها mcp:push");
    expect(r.text).not.toContain("مفتاح هالوكيل");
  });
  it("Muse's calls are audited with the same fields as before (no agent field)", async () => {
    const muse = await museKey();
    await callText(muse, "get_video_requests", {});
    const call = h.audits.find((a) => a.action === "mcp.call")!;
    expect(call.change).toEqual({ after: { tokenId: (h.db.apiToken.rows as { id: string; actorKey: string }[]).find((t) => t.actorKey === "muse")!.id, error: false } });
  });
  it("an old full token still lists every tool and runs them", async () => {
    await h.db.apiToken.create({ data: { name: "Claude", scopes: ["mcp"], tokenHash: hashToken("mbm_old-full-token"), prefix: "mbm_old-fu", actorKey: "claude" } });
    expect(await listOf("mbm_old-full-token")).toEqual(TOOLS.map((t) => t.name).sort());
    expect((await callText("mbm_old-full-token", "get_video_requests", {})).isError).toBe(false);
  });
});

describe("«جرّب الاتصال» for Hermes", () => {
  const test = async () => (await (await agentTestGET(new Request("https://mb.test/x"), { params: Promise.resolve({ key: "hermes" }) })).json()) as { state: string; ok: boolean };
  it("sees the key, then hears from Hermes on its first call — a READ, nothing is sent", async () => {
    expect((await test()).state).toBe("never_heard");
    await callText(hermes, "get_video_requests", {});
    expect((await test()).state).toBe("heard_no_runs");
  });
  it("says «no key» before one is made", async () => {
    (h.db.apiToken.rows as unknown[]).length = 0;
    expect((await test()).state).toBe("no_key");
  });
});

describe("the setup for Hermes", () => {
  const s = hermesSetup("https://mb.test/");
  it("is the site's MCP address and a placeholder where the key goes — never a key", () => {
    expect(s.url).toBe("https://mb.test/mcp");
    expect(s.config).toBe(["mcp_servers:", "  mediabuyer:", '    url: "https://mb.test/mcp"', "    headers:", `      Authorization: "Bearer ${HERMES_TOKEN_PLACEHOLDER}"`].join("\n"));
    expect(`${s.config}${s.instructions}`).not.toMatch(/mbm_[A-Za-z0-9_-]{30,}/);
    expect(s.every).toBe("*/2 * * * *");
  });
  it("tells Hermes to claim before it works, complete with the Drive link as proof, and names no tool outside its nine", () => {
    for (const t of HERMES_TOOLS) expect(s.instructions, t).toContain(t);
    for (const t of Object.keys(TOOL_SCOPE).filter((x) => !HERMES_TOOLS.includes(x))) expect(s.instructions, t).not.toContain(t);
    expect(s.instructions.indexOf("claim_video_request")).toBeLessThan(s.instructions.indexOf("complete_video_request"));
    expect(s.instructions).toMatch(/Drive link as proof/);
    expect(s.instructions).toMatch(/desktop window/);
  });
  it("is the English text Hermes needs and the example calls in it are real shapes", async () => {
    const { VideoRequestComplete } = await import("@/server/video-requests");
    const { HandoffComplete } = await import("@/server/handoffs");
    expect(VideoRequestComplete.safeParse({ note: "done: https://drive.google.com/x", new_videos: [{ job: "JOB-1", v_name: "V1", drive_file_id: "abc" }] }).success).toBe(true);
    expect(HandoffComplete.safeParse({ note: "done: https://drive.google.com/x", run_status: "ok", claim: "c1" }).success).toBe(true);
    expect(/[؀-ۿ]/.test(s.instructions)).toBe(false);
  });
});

describe("the card", () => {
  it("renders the key button, the test button, the config block and the cron text with the placeholder (no key)", async () => {
    const { HermesLink } = await import("@/components/settings/hermes-link");
    const out = renderToStaticMarkup(createElement(HermesLink, { setup: hermesSetup("https://mb.test") }));
    expect(out).toContain("اعمل مفتاح لهيرمز");
    expect(out).toContain("جرّب الاتصال");
    expect(out).toContain("mcp_servers:");
    expect(out).toContain(HERMES_TOKEN_PLACEHOLDER);
    expect(out).toContain("*/2 * * * *");
    expect(out).toContain("claim_video_request");
  });
});
