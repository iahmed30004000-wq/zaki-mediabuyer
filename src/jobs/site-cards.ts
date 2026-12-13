/**
 * THE SITE'S OWN CARDS (v7 · step 6, D251) — the jobs. Each builds a card from the site's numbers (no model, no token) and puts it on the results board as a run of the task the owner named for it
 * (`cards.production.taskKey`). With no task named the card is not posted and the run says so: this code never creates or edits a task (G10) — the replaced agent task stays enabled until the card has run beside it.
 */
import { ammanKey } from "@/core/dates";
import { BANK_READY_STATUS, MORNING_BUILT_BY, PRODUCTION_BUILT_BY, morningCard, morningSettingsOf, productionCard, productionSettingsOf } from "@/core/site-cards";
import { omsWord } from "@/core/freshness";
import { loadSourceFacts } from "@/lib/source-facts";
import { loadAccountFigures } from "./morning-report";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { logRun } from "@/server/workflows";
import { productLabels } from "@/core/product-name";

export type CardJobResult = { skipped: string } | { posted: true; run: string; products: number };

/** The task the owner named for a card, or the reason the card is not posted (a missing, archived, merged or switched-off task never gets one). */
async function cardTask(taskKey: string | null, what: string): Promise<{ key: string } | { skipped: string }> {
  if (!taskKey) return { skipped: `ما في مهمة مسمّاة لبطاقة ${what} (الإعدادات)` };
  const wf = await db.workflow.findUnique({ where: { key: taskKey }, select: { key: true, enabled: true, archivedAt: true, mergedInto: true } });
  if (!wf) return { skipped: `المهمة المسمّاة لبطاقة ${what} مش موجودة` };
  if (wf.archivedAt || wf.mergedInto) return { skipped: `المهمة المسمّاة لبطاقة ${what} مؤرشفة أو مدموجة` };
  if (!wf.enabled) return { skipped: `المهمة المسمّاة لبطاقة ${what} مطفية` };
  return { key: wf.key };
}

export async function postProductionCard(now = new Date()): Promise<CardJobResult> {
  const cfg = productionSettingsOf(await getSetting("cards.production"));
  const wf = await cardTask(cfg.taskKey, "الإنتاج");
  if ("skipped" in wf) return wf;
  // every product the bank knows, ready or not: a product with NO ready video is the one most under the limit
  const [all, ready] = await Promise.all([db.videoBankItem.groupBy({ by: ["productCode"], _count: { _all: true } }), db.videoBankItem.groupBy({ by: ["productCode"], where: { status: BANK_READY_STATUS }, _count: { _all: true } })]);
  const readyBy = new Map(ready.map((g) => [g.productCode, g._count._all]));
  const groups = all.map((g) => ({ productCode: g.productCode, ready: readyBy.get(g.productCode) ?? 0 }));
  const codes = groups.map((g) => g.productCode);
  const econ = await db.productEconomics.findMany({ where: { productCode: { in: codes } }, select: { productCode: true, name: true } });
  const labels = productLabels(econ, await db.productAlias.findMany({ where: { productCode: { in: codes } }, select: { productCode: true, alias: true } }));
  const rows = groups.map((g) => ({ productCode: g.productCode, name: labels.get(g.productCode)?.name ?? null, ready: g.ready }));
  const day = ammanKey(now);
  const ref = `site.production:${day}`;
  const card = productionCard(rows, cfg.lowLimit);
  await logRun({ job: wf.key, ref, status: "ok", summary: `بطاقة الإنتاج: ${rows.reduce((n, r) => n + r.ready, 0)} جاهز`, cards: [card] }, { type: "system", id: "site-cards" }, "worker", now, { site: true, builtBy: PRODUCTION_BUILT_BY });
  return { posted: true, run: ref, products: rows.length };
}

/** «أرقام أمس»: yesterday's account figures (the same function the morning report reads) as a card on the task the owner named. No model; nothing is sent anywhere. */
export async function postMorningCard(now = new Date()): Promise<CardJobResult> {
  const cfg = morningSettingsOf(await getSetting("cards.morning"));
  const wf = await cardTask(cfg.taskKey, "الصبح");
  if ("skipped" in wf) return wf;
  const day = ammanKey(now);
  const yesterday = new Date(new Date(`${day}T00:00:00Z`).getTime() - 86_400_000);
  const f = await loadAccountFigures(yesterday);
  const word = omsWord(await loadSourceFacts({ now }));
  const card = morningCard({ spend: f.accountSpend, hasSpendRows: f.insights.length > 0, hasOrderRows: f.products.length > 0, orders: f.total.orders, confirmed: f.total.confirmed, mature: f.total.mature, estimate: word === "تقدير" });
  const ref = `site.morning:${day}`;
  await logRun({ job: wf.key, ref, status: "ok", summary: `أرقام أمس: ${f.total.confirmed} مؤكد من ${f.total.orders}`, cards: [card] }, { type: "system", id: "site-cards" }, "worker", now, { site: true, builtBy: MORNING_BUILT_BY });
  return { posted: true, run: ref, products: f.products.length };
}
