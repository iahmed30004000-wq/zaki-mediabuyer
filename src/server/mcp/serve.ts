/**
 * ONE DOOR OF THE MCP SERVER (v4 · A; D237 made it shareable). `/mcp` serves every tool; `/mcp/telegram` serves only the Telegram ones, as a connector of its own — the same auth (a token the owner made, or the
 * OAuth a connector goes through), the same limits, the same audit. Streamable HTTP, stateless, JSON only (src/core/mcp-rpc.ts). No cookie is ever read here, so a web page cannot make the owner's browser call it.
 */
import { NextResponse } from "next/server";
import { MAX_BATCH, countToolCalls, handleRpc, type ToolDef } from "@/core/mcp-rpc";
import { wwwAuthenticate } from "@/core/oauth";
import { makeLimiter, originAllowed } from "@/core/rate-limit";
import { AGENT_SCOPES, toolAllowed, TOOL_SCOPE } from "@/core/token-scopes";
import { ContractError, requireToken } from "../api-token";
import { audit } from "../audit";
import { appOrigin } from "../env";
import { touchAgent } from "../agent-seen";
import type { McpCtx } from "./tools";

const MAX_BODY = 2_000_000;
const NO_STORE = { "Cache-Control": "no-store" };

const rpcError = (status: number, code: number, message: string, headers: Record<string, string> = {}) => NextResponse.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers: { ...NO_STORE, ...headers } });

export interface Door {
  tools: ToolDef<McpCtx>[];
  instructions: string;
  /** the path of this door (what the client was told to call): `/mcp` or `/mcp/telegram` */
  path: string;
  /** the server name a client shows */
  name: string;
}

/** A door: its own rate limit, and the POST handler. */
export function makeDoor(door: Door) {
  const limit = makeLimiter(120, 60_000);
  return async function POST(req: Request): Promise<Response> {
    if (!originAllowed(req.headers.get("origin"), appOrigin())) return rpcError(403, -32000, "origin مش مسموح");

    let token;
    try {
      token = await requireToken(req, "mcp");
    } catch (e) {
      if (e instanceof ContractError) return rpcError(e.status, -32001, e.message, e.status === 401 ? { "WWW-Authenticate": wwwAuthenticate(appOrigin(), door.path) } : {});
      console.error("mcp auth failed:", e instanceof Error ? e.message : e);
      return rpcError(500, -32603, "صار خطأ عند الميديا باير");
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY) return rpcError(413, -32600, "الطلب كبير — قسّمه دفعات أصغر");
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return rpcError(400, -32700, "JSON مش صحيح");
    }
    // a batch is at most MAX_BATCH messages, and every tool call in it is charged to the rate limit (a batch is not a way round it)
    if (Array.isArray(body) && body.length > MAX_BATCH) return rpcError(400, -32600, `الدفعة كبيرة — ${MAX_BATCH} رسايل بالكتير بالطلب الواحد (بعتّ ${body.length})`);
    const rl = limit(token.id, Date.now(), Math.max(1, countToolCalls(body)));
    if (!rl.ok) return rpcError(429, -32002, `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية`, { "Retry-After": String(rl.retryAfterS) });

    // a token with finer scopes sees only its tools; asking for another one is answered in words, so the agent knows which scope it lacks
    const one0 = Array.isArray(body) ? null : (body as { id?: unknown; method?: string; params?: { name?: string } });
    if (one0?.method === "tools/call" && typeof one0.params?.name === "string" && door.tools.some((t) => t.name === one0.params!.name) && !toolAllowed(token.scopes, one0.params.name)) {
      const need = TOOL_SCOPE[one0.params.name] ?? "mcp";
      // an agent's own key (D241) opens a short fixed list: the answer says so instead of sending the agent to ask for a scope it can never have
      const text = AGENT_SCOPES.some((a) => token.scopes.includes(a)) ? "مفتاح هالوكيل بيفتح أدواته بس (طلبات الفيديو، التسليمات، تسجيل التشغيل، الإشعار). هالأداة مش منها." : `هالتوكن ما إله صلاحية لهالأداة (بدها ${need}). المالك بيعطيه إياها من الإعدادات ← الفريق.`;
      return NextResponse.json({ jsonrpc: "2.0", id: one0.id ?? null, result: { content: [{ type: "text", text }], isError: true } }, { status: 200, headers: NO_STORE });
    }
    const visible = door.tools.filter((t) => toolAllowed(token.scopes, t.name));
    const ctx: McpCtx = { tokenId: token.id, tokenName: token.name, actor: { type: "agent", id: `mcp:${token.name}`.slice(0, 60) }, actorKey: token.actorKey };
    // the agent was heard from just now (once a minute at most): the site knows who is awake
    if (countToolCalls(body) > 0) await touchAgent(token.actorKey);
    // every tool call — alone or inside a batch — is in the audit log (name and token id, never the arguments: the tools audit what they changed)
    const reply = await handleRpc(body, visible, ctx, { name: door.name, version: process.env.APP_VERSION ?? "dev", instructions: door.instructions }, {
      maxBatch: MAX_BATCH,
      onToolCall: async ({ name, isError }) => {
        await audit(ctx.actor, "mcp.call", { type: "tool", id: name.slice(0, 60) }, { after: { tokenId: token.id, error: isError, ...(token.actorKey && AGENT_SCOPES.some((a) => token.scopes.includes(a)) ? { agent: token.actorKey } : {}) } }).catch(() => undefined);
      },
    });

    if (reply.status === 202) return new Response(null, { status: 202, headers: NO_STORE });
    return NextResponse.json(reply.body, { status: 200, headers: NO_STORE });
  };
}
