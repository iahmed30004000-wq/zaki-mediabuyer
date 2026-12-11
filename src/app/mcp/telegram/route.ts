/**
 * /mcp/telegram — the Telegram tools as a connector of their own («Zaki Telegram» in claude.ai). The same server code and the same auth as /mcp (src/server/mcp/serve.ts); only tg_topics · tg_read · tg_send
 * are on this door (D237), and a token needs the scope `mcp:telegram` (or the old all-tools `mcp`).
 */
import { makeDoor } from "@/server/mcp/serve";
import { TG_INSTRUCTIONS, TG_TOOLS } from "@/server/mcp/tg-tools";

export const dynamic = "force-dynamic";

export const POST = makeDoor({ tools: TG_TOOLS, instructions: TG_INSTRUCTIONS, path: "/mcp/telegram", name: "zaki-telegram" });

/** No server-initiated stream: a client that asks for one is told so (405), as the transport allows. */
export async function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
