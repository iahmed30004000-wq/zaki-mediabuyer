/**
 * A short judgement from Claude inside a run of the site's engine (audit A16, D131). The owner's key (settings), the owner's monthly limit, nothing but the
 * question and the numbers it stands on, and every call written down with what it cost — on the run and in the agents' ledger. At the limit it stops and says so once.
 */
import { addUsage, costUsd, noUsage, tokensIn, unsupportedNumbers, numbersIn } from "@/core/assistant";
import { ASK_MAX_TOKENS, ASK_MODEL, askWorstUsd, underCap } from "@/core/brain";
import { ammanKey } from "@/core/dates";
import { dayBounds } from "@/core/day";
import { refuseIfPrivate } from "@/core/push-rows";
import { externalModelsOff } from "./assistant/config";
import { makeLlm } from "./assistant";
import { resolveKey } from "./assistant/key";
import type { Llm } from "./assistant/loop";
import { db } from "./db";
import { createNotification } from "./notify";
import { staffMask } from "./ai-staff";
import { getSetting } from "./settings";

export const TASKS_AGENT = "tasks";

const SYSTEM = "إنت بتعطي حكم قصير لمنظومة إعلانات: جاوب بالعربي بسطرين أو تلاتة، من الأرقام اللي بالسؤال بس. ما تخترع رقم. إذا الأرقام ما بتكفي قول شو الناقص. إنت ما بتنفّذ شي.";

/** What Claude was paid for the tasks since the first of this month (Amman). */
export async function claudeSpend(now = new Date()): Promise<number> {
  const from = dayBounds(`${ammanKey(now).slice(0, 7)}-01`).from;
  const r = await db.agentRun.aggregate({ _sum: { costUsd: true }, where: { agent: TASKS_AGENT, createdAt: { gte: from } } });
  return Number(r._sum.costUsd ?? 0);
}

export type Judgement = { ok: true; text: string; costUsd: number } | { ok: false; why: string };

export async function askClaude(input: { question: string; facts: string }, run: { id: string; jobKey: string; jobName: string }, now = new Date(), deps: { llm?: Llm } = {}): Promise<Judgement> {
  const private_ = refuseIfPrivate(input.question, input.facts);
  if (private_) return { ok: false, why: private_ };
  if (externalModelsOff()) return { ok: false, why: "وضع الخصوصية (الداخلي بس) شغّال بالخادم" };
  const key = deps.llm ? null : (await resolveKey())?.key;
  if (!deps.llm && !key) return { ok: false, why: "ما في مفتاح Claude — الإعدادات ← الربط ← ربط Claude" };

  // step 18: staff names go to the model as codes (the owner's setting), and come back as names for his screen
  const mask = await staffMask();
  const content = mask.out(`السؤال: ${input.question}\n\nالأرقام:\n${input.facts}`);
  const cap = Number(await getSetting("tasks.claude_cap"));
  const spent = await claudeSpend(now);
  const room = underCap(spent, askWorstUsd(content.length), cap);
  if (room === "off") return { ok: false, why: "ما في سقف شهري لـClaude — حطّه بالإعدادات ← الربط ← ربط Claude" };
  if (room === "full") {
    const month = ammanKey(now).slice(0, 7);
    await createNotification({ urgency: "orange", audience: "owner", title: "وصل سقف Claude الشهري للمهام", body: `انصرف ${spent.toFixed(2)}$ من ${cap}$. وقّفت الأسئلة لـClaude لآخر الشهر، والمهام بتكمّل على سيرفرك.`, href: "/settings/connections#claude", source: "workflow", key: `claude-cap:${month}`, kind: "run.failed" }).catch(() => undefined);
    return { ok: false, why: "وصل سقف Claude الشهري" };
  }

  const llm = deps.llm ?? makeLlm(key!);
  const t0 = Date.now();
  let res;
  try {
    res = await llm.create({ model: ASK_MODEL, max_tokens: ASK_MAX_TOKENS, system: [{ type: "text", text: SYSTEM }], tools: [], messages: [{ role: "user", content }] });
  } catch (e) {
    await db.agentRun.create({ data: { agent: TASKS_AGENT, provider: "anthropic", model: ASK_MODEL, ok: false, costUsd: 0, ms: Date.now() - t0, error: String((e as Error | null)?.message ?? e).slice(0, 300) } }).catch(() => undefined);
    return { ok: false, why: "Claude ما ردّ" };
  }
  const usage = addUsage(noUsage(), { input: res.usage.input_tokens ?? 0, output: res.usage.output_tokens ?? 0, cacheRead: res.usage.cache_read_input_tokens ?? 0, cacheWrite: res.usage.cache_creation_input_tokens ?? 0 });
  const cost = costUsd(ASK_MODEL, usage);
  await db.agentRun.create({ data: { agent: TASKS_AGENT, provider: "anthropic", model: ASK_MODEL, ok: true, tokensIn: tokensIn(usage), tokensOut: usage.output, costUsd: cost, ms: Date.now() - t0 } });
  const had = await db.workflowRun.findUnique({ where: { id: run.id }, select: { costUsd: true } });
  await db.workflowRun.update({ where: { id: run.id }, data: { costUsd: Number(had?.costUsd ?? 0) + cost } });

  let text = res.content.map((b) => (b.type === "text" ? String((b as { text?: unknown }).text ?? "") : "")).join("").trim();
  // a number that is not in what was sent is not repeated
  for (const n of unsupportedNumbers(text, numbersIn(content))) text = text.replace(new RegExp(`(?<![\\d.,])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\d]|[.,]\\d)`, "g"), "—");
  text = mask.toName(text);
  return text ? { ok: true, text, costUsd: cost } : { ok: false, why: "Claude رجّع رد فاضي" };
}
