import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { currentCaller } from "@/server/auth";
import { can } from "@/core/roles";
import { encryptionKeyConfigured } from "@/server/crypto";
import { envProblems, omsLinked } from "@/server/env";
import { assistantConfigured, externalModelsOff } from "@/server/assistant/config";
import { workspaceConfigFrom } from "@/core/workspace-door";
import { isDemo } from "@/core/readiness";
import { WORKER_TICK_KEY, publicHealth, tickTime, workerState } from "@/core/health";
import { loadSourceFacts } from "@/lib/source-facts";
import { runtimeProblems } from "@/core/runtime-watch";
import { lastRuntimeSample } from "@/server/runtime-watch";
import { readHealthFacts } from "@/server/health-facts";
import { recentTimings } from "@/server/timing";
import { timingSummary } from "@/core/server-timing";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — is the system alive. Anyone gets `{ ok, version, worker: { ok } }`: `ok` is the database AND a worker heartbeat newer
 * than 3 minutes. The status code stays 200 while the database answers (the container health check and the CI start-up check read the code,
 * and the worker waits for this very route — a worker that is down must never keep the site from starting). A signed-in owner also gets
 * which links are configured (never their values) and, in `numbers`, the few facts the numbers stand on (is Meta linked, when the OMS last really answered, what is missing — never a figure or a name).
 */
export async function GET() {
  let database = false;
  let tick: Date | null = null;
  try {
    await db.$queryRaw`SELECT 1`;
    database = true;
    tick = tickTime((await db.setting.findUnique({ where: { key: WORKER_TICK_KEY }, select: { value: true } }))?.value);
  } catch {
    // a missing heartbeat row or a failed read is «no heartbeat»; the database flag above stays as it was
  }
  const facts = { database, version: process.env.APP_VERSION ?? "dev", worker: workerState(tick, new Date()) };
  const status = database ? 200 : 503;
  const me = await currentCaller().catch(() => null);
  if (!me || !can(me.role, "owner_only")) return NextResponse.json(publicHealth(facts), { status });

  const stored = await readHealthFacts();
  const has = (k: string) => Boolean(process.env[k]?.trim());
  const body = {
    ...publicHealth(facts),
    worker: facts.worker,
    mock: isDemo(process.env),
    database,
    encryption: encryptionKeyConfigured(),
    env: { missing: (await envProblems()).map((p) => p.name) },
    // P6 (docs/rebuild-v6/04-numbers.md §6): what the numbers stand on; null when it could not be read — the health answer never fails because of it
    numbers: await loadSourceFacts().catch(() => null),
    links: {
      meta: has("META_SYSTEM_USER_TOKEN"),
      oms: omsLinked(),
      telegram: has("TELEGRAM_BOT_TOKEN") && has("TELEGRAM_OWNER_CHAT_ID"),
      drive: has("GOOGLE_SERVICE_ACCOUNT_JSON"),
      studioDrive: has("GOOGLE_SERVICE_ACCOUNT_JSON") && has("DRIVE_STUDIO_FOLDER_ID"),
      driveLibrary: has("GOOGLE_SERVICE_ACCOUNT_JSON") && has("DRIVE_PRODUCTION_FOLDER_ID"),
      replies: has("REPLIES_BASE_URL") && has("REPLIES_TOKEN"),
      internalModel: has("INTERNAL_MODEL_BASE_URL"),
      assistant: (await assistantConfigured()) && !externalModelsOff(),
      workspace: workspaceConfigFrom(process.env) !== null,
      stepRunner: has("N8N_BASE_URL") && has("N8N_WEBHOOK_SECRET") && (has("N8N_ALLOWED_PATHS") || has("STEP_HTTP_ALLOW")),
    },
    // D194: the process's own reading (event loop · memory · database), every 30 s; null before the first one
    runtime: (() => {
      const s = lastRuntimeSample();
      return s ? { ...s, problems: runtimeProblems(s) } : null;
    })(),
    // D200: the worker's one-time tasks (did they run, fail or wait) and the campaigns the last pull could not link to a product
    // D202: the daily spend the site holds against Meta's own total of the day (last 14 days), and the days each account was really pulled for
    // D205: both are made by the worker (every minute · the spend check every five) and only read here; `facts.at` says when
    oneTime: stored?.oneTime ?? null,
    spendCheck: stored?.spendCheck ?? null,
    // D212: steps done green (a proof or a note came with them) against grey (done with nothing to show), last 24 h, per task — read only, made by the worker
    proof: stored?.proof ?? null,
    facts: stored?.at ?? null,
    // D205: the last 60 requests this process answered, newest first (db · layout · page · total · done, in ms) and a per-screen summary — the same numbers as the Server-Timing header of each answer
    timings: { recent: recentTimings().slice(0, 30), byRoute: timingSummary(recentTimings()) },
    at: new Date().toISOString(),
  };
  return NextResponse.json(body, { status });
}
