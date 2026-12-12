/**
 * WHAT A TOKEN MAY CALL (docs/rebuild/05-permissions.md §5). The old `mcp` scope stays and means every tool (a working token never breaks); the new
 * scopes are finer, so an agent gets only the doors it needs: Muse takes `mcp:read` + `mcp:ask` + `mcp:tasks` and so cannot push ad numbers.
 * Pure: the MCP route filters its tool list by this, and the team screen prints the same table.
 */
export const MCP_SCOPES = ["mcp:read", "mcp:push", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff", "mcp:videos", "mcp:telegram"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

/**
 * D241 · THE AGENT KEYS. A key made for one agent holds ONE scope of its own, and that scope opens exactly the tools the agent works with — not a mix of the door scopes above, which would also open the rules,
 * the approvals and the rest of what those scopes hold. These scopes are not in `MCP_SCOPES` on purpose: no connector (OAuth), no picker and no other key can hold one.
 * `mcp:hermes` = the video queue (read · take · answer), the handoff queue (read · take · answer · hand over), `log_run` and `notify` — nothing about Meta, money, approvals, rules or customers.
 */
export const AGENT_SCOPES = ["mcp:hermes"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
export const HERMES_TOOLS: readonly string[] = ["get_video_requests", "claim_video_request", "complete_video_request", "get_handoffs", "claim_handoff", "complete_handoff", "create_handoff", "log_run", "notify"];
export const AGENT_SCOPE_TOOLS: Readonly<Record<AgentScope, readonly string[]>> = { "mcp:hermes": HERMES_TOOLS };
/** The scope each agent key holds, and the only one: a key of that agent is made with this list, whatever the request says. */
export const AGENT_KEY_SCOPES: Readonly<Record<string, readonly AgentScope[]>> = { hermes: ["mcp:hermes"] };

/** Why a token of this agent and these scopes may not be made (null: fine). An agent with a scope of its own holds that scope and no other; the scope belongs to that agent alone. */
export function agentKeyProblem(actorKey: string | null | undefined, scopes: readonly string[]): string | null {
  const own = actorKey ? AGENT_KEY_SCOPES[actorKey] : undefined;
  if (own) return scopes.length === own.length && own.every((s) => scopes.includes(s)) ? null : "مفتاح هالوكيل بصلاحيته هو بس — ما بينخلط مع صلاحيات تانية";
  if (scopes.some((s) => (AGENT_SCOPES as readonly string[]).includes(s))) return "هالصلاحية لوكيل واحد بس — اعملها من «ربط هيرمز»";
  return null;
}

export const SCOPE_AR: Record<McpScope | AgentScope | "mcp" | "handoff", string> = {
  mcp: "كل الأدوات",
  "mcp:read": "يقرا القواعد والمهام والطلبات",
  "mcp:push": "يدفع الأرقام والمخزون والفيديوهات والمهام المجدولة، وأنظمة المالك وفريقه وقواعده وأهدافه",
  "mcp:run": "يسجّل تشغيلات ويقول وين بيوصل",
  "mcp:ask": "يطلب موافقة ويبعت إشعار ويسجّل أمر",
  "mcp:tasks": "ينشئ ويحدّث مهام",
  "mcp:handoff": "يمسك الطلبات الواقفة ويكمّلها",
  "mcp:videos": "يمسك طلبات الفيديو ويسلّمها",
  "mcp:telegram": "يقرا ويبعت على تيليجرام (بوت Claude): بس التوبيكات اللي فعّلها المالك للقراءة",
  "mcp:hermes": "مفتاح هيرمز: طلبات الفيديو والتسليمات وتسجيل التشغيل والإشعار — تسع أدوات بس، ولا شي عن ميتا ولا الفلوس ولا الموافقات ولا القواعد",
  handoff: "طابور الطلبات الواقفة بس",
};

/** Which scope opens each tool. Every tool of src/server/mcp/tools.ts is here (tests/token-scopes.test.ts holds it). */
export const TOOL_SCOPE: Readonly<Record<string, McpScope>> = {
  get_rules: "mcp:read",
  get_mode: "mcp:read",
  get_approvals: "mcp:read",
  get_handoffs: "mcp:read",
  get_jobs: "mcp:read",
  get_video_requests: "mcp:read",
  list_tasks: "mcp:read",
  push_metrics: "mcp:push",
  push_stock: "mcp:push",
  push_videos: "mcp:push",
  push_jobs: "mcp:push",
  push_systems: "mcp:push",
  push_directory: "mcp:push",
  push_sentence_rules: "mcp:push",
  push_goals: "mcp:push",
  push_counters: "mcp:push",
  report_reach: "mcp:run",
  log_run: "mcp:run",
  request_approval: "mcp:ask",
  ack_approval: "mcp:ask",
  notify: "mcp:ask",
  record_order: "mcp:ask",
  end_order: "mcp:ask",
  create_task: "mcp:tasks",
  update_task: "mcp:tasks",
  claim_handoff: "mcp:handoff",
  complete_handoff: "mcp:handoff",
  create_handoff: "mcp:handoff",
  claim_video_request: "mcp:videos",
  complete_video_request: "mcp:videos",
  tg_topics: "mcp:telegram",
  tg_read: "mcp:telegram",
  tg_send: "mcp:telegram",
};

/** Is this a token for the MCP door at all (the old `mcp` or any of the finer ones)? */
export const isMcpToken = (scopes: readonly string[]): boolean => scopes.includes("mcp") || scopes.some((s) => (MCP_SCOPES as readonly string[]).includes(s) || (AGENT_SCOPES as readonly string[]).includes(s));

/** May this token call this tool? `mcp` = all; otherwise the tool's own scope must be in the list. An unknown tool is never allowed to a scoped token. */
export function toolAllowed(scopes: readonly string[], tool: string): boolean {
  if (scopes.includes("mcp")) return true;
  const need = TOOL_SCOPE[tool];
  if (!!need && scopes.includes(need)) return true;
  return AGENT_SCOPES.some((a) => scopes.includes(a) && AGENT_SCOPE_TOOLS[a].includes(tool));
}

/** The scopes of a token as the owner chose them: only known ones, no duplicates; empty or `mcp` alone = the old full token. */
export function normalizeScopes(input: unknown): string[] {
  const list = Array.isArray(input) ? input.filter((s): s is string => typeof s === "string") : [];
  const known = [...new Set(list.filter((s) => (MCP_SCOPES as readonly string[]).includes(s)))];
  return known.length ? known : ["mcp"];
}

/** The names of the tools a token holds, for the team screen. */
export const toolsOf = (scopes: readonly string[], tools: readonly string[] = Object.keys(TOOL_SCOPE)): string[] => tools.filter((t) => toolAllowed(scopes, t));
