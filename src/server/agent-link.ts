/**
 * IS AN AGENT CONNECTED? (T4 · D137) The facts the pure rule `agentLink` (src/core/alert-digest.ts) needs, read in three queries for all the agents at once: who they are,
 * which have a token that was not revoked, and how many runs each has ever written itself. Only the agents that PULL their work and report it with `log_run` are looked at
 * (Claude · Muse · Hermes, from the executors table): the site's own engine and n8n never have a token to lack.
 */
import { agentLink, type AgentFacts, type AgentLink } from "@/core/alert-digest";
import { EXECUTORS } from "@/core/executors";
import { isHubToken } from "@/core/hub-read";
import { db } from "./db";

/** The assignee keys the site waits on for a `log_run`. */
export const LOG_AGENT_KEYS: readonly string[] = EXECUTORS.filter((e) => e.receives === "pull").map((e) => e.key);

/** The agent a token with no agent of its own acts as. */
const OLD_TOKEN_AGENT = "claude";

export type AgentLinkInfo = AgentLink & { key: string; name: string; /** what the answer was read from (the agent test says it in words) */ facts: AgentFacts & { keys: number } };

/** `keys` that are agents of the team directory, with their link state. A key that is not an agent of the directory is left out (the site cannot say anything about it). */
export async function loadAgentLinks(keys: readonly string[]): Promise<Map<string, AgentLinkInfo>> {
  const want = [...new Set(keys.filter((k) => LOG_AGENT_KEYS.includes(k)))];
  const out = new Map<string, AgentLinkInfo>();
  if (!want.length) return out;
  // An older token is tied to nobody and always acted as Claude (the queue, `push_jobs`): its calls and its runs are Claude's (doneBy null, source «mcp»).
  const asClaude = want.includes(OLD_TOKEN_AGENT);
  const [actors, tokens, runs] = await Promise.all([
    db.actor.findMany({ where: { key: { in: want }, kind: "agent" } }),
    db.apiToken.findMany({ where: { revokedAt: null, OR: [{ actorKey: { in: want } }, ...(asClaude ? [{ actorKey: null }] : [])] }, select: { actorKey: true, scopes: true, lastUsedAt: true } }),
    // a run the agent wrote itself: not the «missed» the site wrote in its name, not a request still waiting in the queue
    db.workflowRun.groupBy({ by: ["doneBy"], where: { status: { notIn: ["missed", "queued"] }, OR: [{ doneBy: { in: want } }, ...(asClaude ? [{ doneBy: null, source: "mcp" }] : [])] }, _count: { _all: true } }),
  ]);
  const of = (t: { actorKey: string | null }) => t.actorKey ?? OLD_TOKEN_AGENT;
  const logged = new Map(runs.map((r) => [(r.doneBy as string | null) ?? OLD_TOKEN_AGENT, (r as { _count?: { _all?: number } })._count?._all ?? 0]));
  for (const a of actors) {
    // a key made for ANOTHER system (the hub doors, H4) is tied to nobody too, but it is not Claude's
    const mine = tokens.filter((t) => of(t) === a.key && !isHubToken(t.scopes ?? []));
    const used = mine.map((t) => t.lastUsedAt).filter((d): d is Date => !!d).sort((x, y) => y.getTime() - x.getTime())[0] ?? null;
    const seen = [a.lastSeenAt, used].filter((d): d is Date => !!d).sort((x, y) => y.getTime() - x.getTime())[0] ?? null;
    const facts = { hasToken: mine.length > 0, lastSeenAt: seen, loggedRuns: logged.get(a.key) ?? 0 };
    out.set(a.key, { ...agentLink(facts), key: a.key, name: a.name, facts: { ...facts, keys: mine.length } });
  }
  return out;
}
