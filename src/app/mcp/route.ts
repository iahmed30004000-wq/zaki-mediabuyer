/**
 * /mcp — the MCP server Claude connects to (v4 · A). Streamable HTTP, stateless, JSON only (src/core/mcp-rpc.ts). The work is src/server/mcp/serve.ts (shared with /mcp/telegram, D237).
 *
 * Who may call: a token the owner made in «الإعدادات ← الربط ← Claude»: `Authorization: Bearer mbm_…`, shown once,
 * stored as a sha256. No cookie is ever read here, so a web page cannot make the owner's browser call it. The call is
 * rate-limited per token, every tool call is in the audit log, and no tool can spend, delete or approve (src/server/mcp).
 */
import { makeDoor } from "@/server/mcp/serve";
import { SERVER_INSTRUCTIONS, TOOLS } from "@/server/mcp/tools";

export const dynamic = "force-dynamic";

export const POST = makeDoor({ tools: TOOLS, instructions: SERVER_INSTRUCTIONS, path: "/mcp", name: "zaki-mediabuyer" });

/** No server-initiated stream: a client that asks for one is told so (405), as the transport allows. */
export async function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

/** No sessions to end. */
export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
