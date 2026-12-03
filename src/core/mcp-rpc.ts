/**
 * THE MCP PROTOCOL, the part that needs no web server (v4 · A). Streamable HTTP, stateless: every POST is one JSON-RPC
 * message (or a batch), answered with one JSON body — or 202 with no body for a notification. No sessions, no SSE: the
 * tools are quick, and a stateless server survives a restart of the app.
 *
 *   initialize · notifications/* · ping · tools/list · tools/call   (+ empty resources/prompts lists, so a probing client is happy)
 *
 * A tool that fails because of what it was given answers with `isError: true` and says why in words — so the model can
 * fix the call itself. Only a malformed message, an unknown method or an unknown tool is a JSON-RPC error.
 */
import type { ZodTypeAny } from "zod";
import { toJsonSchema } from "./zod-schema";

export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export type JsonRpcId = string | number | null;

export interface ToolResult {
  /** what the model reads first */
  text: string;
  /** the same answer as data (an object) */
  data?: Record<string, unknown>;
  isError?: boolean;
}

export interface ToolDef<Ctx> {
  name: string;
  title: string;
  /** Arabic */
  description: string;
  /** what the call is checked against */
  input: ZodTypeAny;
  /** what `tools/list` tells the model, when it should be richer than `input` (a list whose rows are checked one by one inside the tool) */
  listSchema?: ZodTypeAny;
  /** true when the tool only reads */
  readOnly: boolean;
  run: (args: unknown, ctx: Ctx) => Promise<ToolResult>;
}

export interface ServerInfo {
  name: string;
  version: string;
  instructions?: string;
}

export interface RpcReply {
  status: 200 | 202;
  body?: unknown;
}

/** The most messages one POST may carry : a batch is not a way round the rate limit. */
export const MAX_BATCH = 10;

export interface RpcOptions {
  /** the most messages in one batch (default MAX_BATCH) */
  maxBatch?: number;
  /** told after EVERY tool call, in a batch or alone, with the name it was asked for and whether it failed — the route audits each one */
  onToolCall?: (call: { name: string; isError: boolean }) => Promise<void> | void;
}

/** How many tool calls this body carries (a batch counts each) — what the rate limit is charged. */
export function countToolCalls(body: unknown): number {
  const list = Array.isArray(body) ? body : [body];
  return list.filter((m) => !!m && typeof m === "object" && (m as { method?: unknown }).method === "tools/call").length;
}

const error = (id: JsonRpcId, code: number, message: string, data?: unknown) => ({ jsonrpc: "2.0" as const, id, error: { code, message, ...(data === undefined ? {} : { data }) } });
const ok = (id: JsonRpcId, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });

export function toolList<Ctx>(tools: ToolDef<Ctx>[]) {
  return tools.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: toJsonSchema(t.listSchema ?? t.input),
    annotations: { readOnlyHint: t.readOnly, destructiveHint: false, idempotentHint: t.readOnly, openWorldHint: false },
  }));
}

/** The version to speak: the client's if we know it, else our latest (the client decides whether it can live with that). */
export function negotiate(requested: unknown): string {
  return (SUPPORTED_VERSIONS as readonly string[]).includes(String(requested)) ? String(requested) : SUPPORTED_VERSIONS[0];
}

function validationText(e: { issues: { path: readonly PropertyKey[]; message: string }[] }): string {
  return "المدخلات مش صحيحة: " + e.issues.slice(0, 8).map((i) => `${i.path.map(String).join(".") || "(الأساس)"} — ${i.message}`).join(" · ");
}

/**
 * A client may keep the tool's schema it saw at the start of a long session, or send a flag the way a form does: `"true"` / `"false"` as text. Where (and only where) the tool asks for a boolean and got exactly that word, the
 * word is read as the boolean — a text field that holds the word «true» is never touched, and the schema the tool publishes does not change.
 */
export function parseLenient(schema: ZodTypeAny, input: unknown) {
  let value: unknown = input;
  for (let pass = 0; pass < 6; pass++) {
    const r = schema.safeParse(value);
    if (r.success) return r;
    const fixes = r.error.issues.filter((i) => i.code === "invalid_type" && (i as { expected?: string }).expected === "boolean");
    let changed = false;
    for (const i of fixes) {
      const path = i.path;
      if (!path.length) continue;
      let parent: unknown = value;
      for (const k of path.slice(0, -1)) parent = (parent as Record<PropertyKey, unknown> | undefined)?.[k];
      const last = path[path.length - 1]!;
      if (!parent || typeof parent !== "object") continue;
      const cur = (parent as Record<PropertyKey, unknown>)[last];
      if (typeof cur !== "string") continue;
      const word = cur.trim().toLowerCase();
      if (word !== "true" && word !== "false") continue;
      // never mutate the caller's object: copy the way down to the field
      if (!changed) value = structuredClone(value);
      let p2: unknown = value;
      for (const k of path.slice(0, -1)) p2 = (p2 as Record<PropertyKey, unknown>)[k];
      (p2 as Record<PropertyKey, unknown>)[last] = word === "true";
      changed = true;
    }
    if (!changed) return r;
  }
  return schema.safeParse(value);
}

async function callTool<Ctx>(tools: ToolDef<Ctx>[], params: unknown, ctx: Ctx) {
  const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
  const tool = tools.find((t) => t.name === p.name);
  if (!tool) return { unknown: true as const };
  const parsed = parseLenient(tool.input, p.arguments ?? {});
  if (!parsed.success) return { result: { content: [{ type: "text", text: validationText(parsed.error) }], isError: true } };
  try {
    const r = await tool.run(parsed.data, ctx);
    return { result: { content: [{ type: "text", text: r.text }], ...(r.data ? { structuredContent: r.data } : {}), ...(r.isError ? { isError: true } : {}) } };
  } catch (e) {
    // an unexpected failure: the model is told something went wrong, never the details (they are in the server log)
    console.error(`mcp tool ${tool.name} failed:`, e);
    return { result: { content: [{ type: "text", text: "صار خطأ عند الميديا باير — جرّب بعد شوي. إذا تكرر، قول للمالك." }], isError: true } };
  }
}

async function one<Ctx>(msg: unknown, tools: ToolDef<Ctx>[], ctx: Ctx, info: ServerInfo, opts: RpcOptions = {}): Promise<unknown | null> {
  if (!msg || typeof msg !== "object" || (msg as { jsonrpc?: unknown }).jsonrpc !== "2.0" || typeof (msg as { method?: unknown }).method !== "string") {
    const id = (msg as { id?: JsonRpcId } | null)?.id;
    // a response from the client (an id with a result or an error, and no method) is accepted and ignored
    if (msg && typeof msg === "object" && "id" in msg && !("method" in msg) && ("result" in msg || "error" in msg)) return null;
    return error(id ?? null, -32600, "رسالة JSON-RPC مش صحيحة");
  }
  const { id, method, params } = msg as { id?: JsonRpcId; method: string; params?: unknown };
  const isNotification = id === undefined;
  if (isNotification) return null;

  switch (method) {
    case "initialize":
      return ok(id, {
        protocolVersion: negotiate((params as { protocolVersion?: unknown } | undefined)?.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: info.name, version: info.version },
        ...(info.instructions ? { instructions: info.instructions } : {}),
      });
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: toolList(tools) });
    case "tools/call": {
      const r = await callTool(tools, params, ctx);
      const name = String((params as { name?: unknown } | undefined)?.name ?? "?");
      await opts.onToolCall?.({ name, isError: "unknown" in r ? true : !!(r.result as { isError?: boolean }).isError });
      return "unknown" in r ? error(id, -32602, `الأداة مش موجودة: ${name}`) : ok(id, r.result);
    }
    case "resources/list":
      return ok(id, { resources: [] });
    case "resources/templates/list":
      return ok(id, { resourceTemplates: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      return error(id, -32601, `الطريقة مش معروفة: ${method}`);
  }
}

/**
 * One HTTP POST body → what to answer. A batch answers with an array of the replies to its requests; it is at most `maxBatch` messages (a larger
 * one is refused whole) and its messages run one after the other, each audited — never all at once.
 */
export async function handleRpc<Ctx>(body: unknown, tools: ToolDef<Ctx>[], ctx: Ctx, info: ServerInfo, opts: RpcOptions = {}): Promise<RpcReply> {
  if (Array.isArray(body)) {
    if (!body.length) return { status: 200, body: error(null, -32600, "دفعة فاضية") };
    const max = opts.maxBatch ?? MAX_BATCH;
    if (body.length > max) return { status: 200, body: error(null, -32600, `الدفعة كبيرة — ${max} رسايل بالكتير بالطلب الواحد (بعتّ ${body.length})`) };
    const replies: unknown[] = [];
    for (const m of body) {
      const r = await one(m, tools, ctx, info, opts);
      if (r !== null) replies.push(r);
    }
    return replies.length ? { status: 200, body: replies } : { status: 202 };
  }
  const reply = await one(body, tools, ctx, info, opts);
  return reply === null ? { status: 202 } : { status: 200, body: reply };
}
