import { NextResponse } from "next/server";
import { makeLimiter } from "@/core/rate-limit";
import { toolAllowed } from "@/core/token-scopes";
import { ContractError, requireToken } from "@/server/api-token";
import { touchAgent } from "@/server/agent-seen";
import { reportFromExecutor, ReportBody } from "@/server/executor-report";
import { HandoffRefused } from "@/server/handoffs";
import { RunRefused, UnknownJob } from "@/server/workflows";

export const dynamic = "force-dynamic";

const limit = makeLimiter(60, 60_000);
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/executor/report — for an executor that speaks plain HTTP (n8n): the same as `log_run` and, at the end, `complete_handoff`. `Authorization: Bearer` an
 * agent token made in «توكنات الوكلاء» for that executor, with «يسجّل تشغيلات». It may only report a run that is its own.
 */
export async function POST(req: Request) {
  let token;
  try {
    token = await requireToken(req, "mcp");
  } catch (e) {
    if (e instanceof ContractError) return no(e.status, e.message);
    return no(500, "صار خطأ عند الميديا باير");
  }
  if (!token.actorKey || !toolAllowed(token.scopes, "log_run")) return no(403, "التوكن لازم يكون لمنفّذ وبصلاحية «يسجّل تشغيلات»");
  const rl = limit(token.id, Date.now(), 1);
  if (!rl.ok) return no(429, `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية`);
  const text = await req.text();
  if (text.length > 20_000) return no(413, "الطلب كبير");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return no(400, "JSON مش صحيح");
  }
  const body = ReportBody.safeParse(json);
  if (!body.success) return no(400, `الطلب مش مفهوم: ${body.error.issues[0]?.path.join(".") ?? ""} ${body.error.issues[0]?.message ?? ""}`.trim());
  await touchAgent(token.actorKey);
  try {
    const r = await reportFromExecutor(body.data, { actorKey: token.actorKey, tokenName: token.name });
    return NextResponse.json({ ok: true, ...r }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof HandoffRefused) return no(e.status, e.message);
    if (e instanceof RunRefused) return no(409, e.message);
    if (e instanceof UnknownJob) return no(404, "المهمة مش موجودة");
    console.error("executor report failed:", e instanceof Error ? e.message : e);
    return no(500, "صار خطأ عند الميديا باير");
  }
}
