import { it, vi } from "vitest";
import { JOB_CHAINS } from "@/core/job-chains/index";
import { chainGraph, chainState } from "@/core/job-chains";
import { SEED_WORKFLOWS } from "@/core/workflow";
import { chainJob, NOW, omsFetch, planOf } from "./helpers/chain-try";
const h = vi.hoisted(() => ({ db: null as any }));
vi.mock("@/server/db", async () => { const { makeFakeDb } = await import("./helpers/fake-db"); h.db = makeFakeDb(); return { db: h.db }; });
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({ loadPageSpend: async () => null }));
import { tryJob } from "@/server/try-run";
it("dump", async () => {
  await h.db.actor.create({ data: { key: "claude", name: "Claude", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test"; process.env.OMS_TOKEN = "t-not-real";
  for (const seedKey of SEED_WORKFLOWS.map((s) => s.key)) {
    const chain = JOB_CHAINS.find((c) => c.key === seedKey);
    const seed = SEED_WORKFLOWS.find((s) => s.key === seedKey)!;
    if (!chain) { console.log("NOCHAIN " + seedKey); continue; }
    console.log("STATE " + seedKey + " " + chainState(chain, seed.graph as never));
    const plan = await planOf(chain, seed.graph as never);
    console.log("PLAN " + seedKey + " " + JSON.stringify(plan.map((p: any) => [p.node.id, p.mode, p.assignee ?? null])));
    await chainJob(h.db, chain, seed.graph as never);
    const r = await tryJob(seedKey, { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch([], []) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });
    console.log("TRY " + seedKey + " " + JSON.stringify(r.steps.map((x) => [x.id, x.kind, x.note.slice(0, 90)])));
  }
});
