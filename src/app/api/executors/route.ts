import { NextResponse } from "next/server";
import { z } from "zod";
import { EXECUTOR_KEYS } from "@/core/executors";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { listExecutors, saveExecutor, testExecutor } from "@/server/executors";

export const dynamic = "force-dynamic";

/** GET /api/executors — the five executors: reach, how work arrives, concurrency, last seen, how many tokens. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ executors: await listExecutors() });
  } catch (e) {
    return errorResponse(e);
  }
}

const Save = z.object({ key: z.enum(EXECUTOR_KEYS), concurrency: z.number().int().min(1).max(20).optional(), pushUrl: z.string().trim().max(500).nullable().optional() }).strict();
const Test = z.object({ key: z.enum(EXECUTOR_KEYS) }).strict();

async function owner() {
  const caller = await requireCapability("owner_only");
  if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
  return caller;
}

/** PUT /api/executors — how many at once, and n8n's webhook. */
export async function PUT(req: Request) {
  try {
    const caller = await owner();
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الطلب مش مفهوم");
    await saveExecutor(b.data.key, { concurrency: b.data.concurrency, pushUrl: b.data.pushUrl }, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/executors — «اختبر الربط» of one executor. For n8n it posts one test message to its webhook. */
export async function POST(req: Request) {
  try {
    const caller = await owner();
    const b = Test.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الطلب مش مفهوم");
    return NextResponse.json(await testExecutor(b.data.key, caller.id));
  } catch (e) {
    return errorResponse(e);
  }
}
