/**
 * Tokens for other systems (the content studio). The token is random, shown once, and only its sha256 is stored, so a
 * leaked database opens nothing. Every refusal is `{code, message}` — the studio shows `message` and keys on `code`.
 */
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { Scope } from "@/core/studio-contract";
import type { HubScope } from "@/core/hub-read";
import { isMcpToken } from "@/core/token-scopes";
import { db } from "./db";

/**
 * mbs_ = the content studio · mbm_ = Claude, through the MCP server · mbh_ = Claude Desktop (or any agent) that only reads
 * and answers the handoff queue · mbc_ = Zaki Command, which only reads the snapshot · mbr_ = another system reading the hub doors (`hub:read:*`, src/core/hub-read.ts). Either way: 256 random bits, shown once, only the sha256 is kept.
 */
export function newToken(prefix: "mbs_" | "mbm_" | "mbh_" | "mbc_" | "mbr_" = "mbs_"): string {
  return prefix + randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export class ContractError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function contractResponse(e: unknown) {
  if (e instanceof ContractError) return NextResponse.json({ code: e.code, message: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ code: "server_error", message: "صار خطأ عند الميديا باير، جرّب بعدين" }, { status: 500 });
}

/** The caller's token must exist, be live and carry `scope`. */
export async function requireToken(req: Request, scope: Scope | "mcp" | "handoff" | "videos" | "command.read" | HubScope) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!m) throw new ContractError(401, "unauthorized", "ما في توكن");
  const token = await db.apiToken.findUnique({ where: { tokenHash: hashToken(m[1]!) } });
  if (!token || token.revokedAt) throw new ContractError(401, "unauthorized", "التوكن مرفوض");
  // an OAuth access token lives an hour; the client then refreshes it (a 401 is what tells it to)
  if (token.expiresAt && token.expiresAt <= new Date()) throw new ContractError(401, "unauthorized", "التوكن انتهى");
  // Claude's MCP token is Claude: it may read and answer the handoff queue as well; a token made only for the queue carries «handoff» alone
  // the door of the MCP server takes the old `mcp` and every finer `mcp:*` scope (which tools each may call is decided per call: src/core/token-scopes.ts)
  // one scope per door: the handoff queue takes «handoff», the full `mcp` and `mcp:handoff`; the video requests take «handoff» (the queue token Hermes has always used), the full `mcp` and `mcp:videos` — not each other's
  const accepted: string[] = scope === "handoff" ? ["handoff", "mcp", "mcp:handoff"] : scope === "videos" ? ["handoff", "mcp", "mcp:videos"] : [scope];
  const ok = scope === "mcp" ? isMcpToken(token.scopes) : accepted.some((s) => token.scopes.includes(s));
  if (!ok) throw new ContractError(403, "forbidden", "التوكن ما إله صلاحية لهالعملية");
  // at most one write a minute per token, so a busy sync does not hammer the table
  if (!token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > 60_000) {
    await db.apiToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } });
  }
  return token;
}
