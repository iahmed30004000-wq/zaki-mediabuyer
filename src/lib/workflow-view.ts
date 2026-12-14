/**
 * The workflows as الورك فلو draws them: the real ones (MOCK_MODE=0), or — on the demo — the seeded jobs with no runs,
 * so the page shows what runs and when without pretending that anything ran.
 */
import { isValidCron, nextRuns } from "@/core/cron";
import { SEED_JOB_META } from "@/core/jobs";
import { SEED_WORKFLOWS, assigneeOfExecutor } from "@/core/workflow";
import { listWorkflows, type WorkflowCard } from "@/server/workflows";
import { isDemo } from "@/core/readiness";

export async function loadWorkflowCards(now = new Date()): Promise<{ cards: WorkflowCard[]; demo: boolean }> {
  if (!isDemo(process.env)) return { cards: await listWorkflows(now), demo: false };
  return {
    demo: true,
    cards: SEED_WORKFLOWS.map((s) => ({
      id: s.key,
      key: s.key,
      name: s.name,
      description: s.description,
      schedule: s.schedule,
      executor: s.executor,
      dataSource: "mcp",
      permission: s.permission,
      enabled: true,
      version: 1,
      updatedAt: now.toISOString(),
      graph: s.graph,
      nextRun: s.schedule && isValidCron(s.schedule) ? (nextRuns(s.schedule, now, 1)[0]?.toISOString() ?? null) : null,
      lastRun: null,
      live: null,
      number: SEED_JOB_META[s.key]?.number ?? null,
      domain: SEED_JOB_META[s.key]?.domain ?? "ads",
      kind: SEED_JOB_META[s.key]?.kind ?? "recurring",
      scheduleText: null,
      runsAt: null,
      endsAt: null,
      finishedAt: null,
      runsFrom: null,
      origin: null,
      touches: [],
      talksTo: [],
      note: null,
      advice: null,
      adviceText: null,
      decision: null,
      decidedAt: null,
      source: "seed",
      wake: "self",
      graceMin: 15,
      maxRunMin: 90,
      silenceMin: null,
      measuredMin: null,
      measuredRuns: null,
      assigneeKey: assigneeOfExecutor(s.executor),
      ownerEdited: [],
      notifyOn: ["missed", "stuck", "failed"],
      recipe: null,
      rules: null,
      expectedMin: null,
      approvalEnds: null,
      needs: null,
      summaryName: null,
      summarySource: null,
      resultTopic: null,
      resultTypes: [],
      resultSources: [],
      requestedBy: "schedule",
      lines: [],
      countries: [],
      storeKey: null,
      pageKeys: [], sheetTargets: [],
    })),
  };
}
