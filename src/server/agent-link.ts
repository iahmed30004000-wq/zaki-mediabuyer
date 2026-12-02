/**
 * IS AN AGENT CONNECTED? (T4 · D137) The facts the pure rule `agentLink` (src/core/alert-digest.ts) needs, read in three queries for all the agents at once: who they are,
 * which have a token that was not revoked, and how many runs each has ever written itself. Only the agents that PULL their work and report it with `log_run` are looked at
 * (Claude · Muse · Hermes, from the executors table): the site's own engine and n8n never have a token to lack.
 */
import { agentLink, type AgentLink } from "@/core/alert-digest";
import { EXECUTORS } from "@/core/executors";
import { db } from "./db";

/** The assignee keys the site waits on for a `log_run`. */
export const LOG_AGENT_KEYS: readonly string[] = EXECUTORS.filter((e) => e.receives === "pull").map((e) => e.key);

export type AgentLinkInfo = AgentLink & { key: string; name: string };

/** `keys` that are agents of the team directory, with their link state. A key that is not an agent of the directory is left out (the site cannot say anything about it). */
export async function loadAgentLinks(keys: readonly string[]): Promise<Map<string, AgentLinkInfo>> {
  const want = [...new Set(keys.filter((k) => LOG_AGENT_KEYS.includes(k)))];
  const out = new Map<string, AgentLinkInfo>();
  if (!want.length) return out;
  const [actors, tokens, runs] = await Promise.all([
    db.actor.findMany({ where: { key: { in: want }, kind: "agent" } }),
    db.apiToken.findMany({ where: { actorKey: { in: want }, revokedAt: null }, select: { actorKey: true } }),
    // a run the agent wrote itself: not the «missed» the site wrote in its name, not a request still waiting in the queue
    db.workflowRun.groupBy({ by: ["doneBy"], where: { doneBy: { in: want }, status: { notIn: ["missed", "queued"] } }, _count: { _all: true } }),
  ]);
  const withToken = new Set(tokens.map((t) => t.actorKey));
  const logged = new Map(runs.map((r) => [r.doneBy as string, (r as { _count?: { _all?: number } })._count?._all ?? 0]));
  for (const a of actors) {
    const link = agentLink({ hasToken: withToken.has(a.key), lastSeenAt: a.lastSeenAt, loggedRuns: logged.get(a.key) ?? 0 });
    out.set(a.key, { ...link, key: a.key, name: a.name });
  }
  return out;
}
