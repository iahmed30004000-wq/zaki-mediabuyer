import { protectedResourceMetadata } from "@/core/oauth";
import { appOrigin } from "@/server/env";
import { jsonOk, preflight } from "@/server/oauth-http";

export const dynamic = "force-dynamic";

/** RFC 9728: what /mcp (or /mcp/telegram, D237) is and which server authorizes it. claude.ai reads this after the 401, at the address that carries the path of the resource. */
export const GET = (_req?: Request, ctx?: { params: Promise<{ rest?: string[] }> }) => (ctx?.params ?? Promise.resolve({ rest: undefined as string[] | undefined })).then(({ rest }) => jsonOk(protectedResourceMetadata(appOrigin(), rest?.join("/") === "mcp/telegram" ? "/mcp/telegram" : "/mcp"), 200, true));
export const OPTIONS = preflight;
