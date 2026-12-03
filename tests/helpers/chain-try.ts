/**
 * The harness of the T8 chain tests (D161): a job is rebuilt as its chain, then «جرّب» runs on mocked clients — the OMS answers from a table, every other address is a trap. What a chain test asserts:
 * the step report, the missing-key sentence, ZERO outbound writes (no POST, no row, no notice, no handoff, no approval), and the approval gate. Nothing real is ever called.
 */
import { expect } from "vitest";
import { chainGraph, titlesHash, type JobChain } from "@/core/job-chains";
import type { FakeDb } from "./fake-db";

export const NOW = new Date("2026-12-03T11:40:00Z");

/** The graph a job has before its chain: a trigger and the original titles as free steps (ids as given). */
export function originalGraph(titles: readonly string[], ids: readonly string[]) {
  const nodes = [{ id: "start", type: "trigger", label: "الساعة 14:40", executor: "system", permission: "green" }, ...titles.map((t, i) => ({ id: ids[i]!, type: "step", label: t, executor: "claude_mcp", dataSource: "mcp", permission: "green" }))];
  return { nodes, edges: nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id })) };
}

export function chainJob(db: FakeDb, chain: JobChain, graphBefore: ReturnType<typeof originalGraph>, extra: Record<string, unknown> = {}) {
  const graph = chainGraph(chain, graphBefore as never);
  expect(graph, "the chain must recognise the original steps").not.toBeNull();
  return db.workflow.create({ data: { key: chain.key, name: chain.key, graph, assigneeKey: "claude", ...extra } });
}

/** Every write table of the fake database stays empty during a try. */
export function expectNothingWritten(rows: (name: string) => unknown[]): void {
  for (const t of ["workflowRun", "notification", "handoff", "approval", "task", "counterDay"]) expect(rows(t), t).toHaveLength(0);
}

/** A fetch that answers GET {base}/api/v1/orders/attribution from a list and refuses everything else. */
export function omsFetch(orders: unknown[], seen: { url: string; method: string }[]): typeof fetch {
  return (async (url: unknown, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    seen.push({ url: String(url), method });
    if (method !== "GET" || !String(url).startsWith("https://oms.test/api/v1/orders/attribution")) throw new Error(`outbound call not allowed in a test: ${method} ${String(url)}`);
    return new Response(JSON.stringify({ items: orders, next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

export const order = (id: string, product: string, status: string, page: string | null, at = "2026-12-03T08:00:00Z") => ({ order_id: id, product_code: product, country: "SY", channel: "landing", status, created_at: at, order_value: "10.00", currency: "USD", landing_page: page });

/**
 * Placeholder titles for a job whose real step titles must not be written in this public repo (names, figures): the conversion tests run on a copy of the chain whose `fromHash` is the placeholders' hash. The real hash
 * is checked by shape only (64 hex), and by the live conversion on the first deploy.
 */
export function withPlaceholders(chain: JobChain, ids: readonly string[]): { chain: JobChain; titles: string[]; graph: ReturnType<typeof originalGraph> } {
  const titles = ids.map((id) => `الخطوة الأصلية ${id}`);
  const copy: JobChain = { ...chain, fromHash: titlesHash(titles) };
  return { chain: copy, titles, graph: originalGraph(titles, ids) };
}

/** The plan of the converted chain, every step (what the site runs, what goes to whom, what stops and why): the part «جرّب» cannot show after the first handoff. */
export async function planOf(chain: JobChain, graphBefore: ReturnType<typeof originalGraph>) {
  const { planWorkflow } = await import("@/core/step-exec");
  const { adapterMissing, adapterSupports } = await import("@/server/piece-adapters");
  const graph = chainGraph(chain, graphBefore as never)!;
  return planWorkflow(graph, { allow: [], n8nSecret: null, n8nBase: null } as never, { adapters: adapterSupports, missing: adapterMissing, jobAssignee: "claude" });
}
