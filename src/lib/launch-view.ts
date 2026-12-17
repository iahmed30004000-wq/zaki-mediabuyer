/**
 * What the launch wizard, the tests tab and the reports' health/safety sections draw: the demo data
 * (MOCK_MODE=1) or the real rows from the database, mapped to plain shapes the client can take.
 */
import { resolveCapiSend } from "@/core/capi-switch";
import { refreshCapiSend } from "@/server/capi-switch";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { ACCOUNTS, CREATIVES, PRODUCTS, targetsOf } from "@/lib/mock/data";
import { productTargets } from "@/server/launch";
import { nameOf, productLabels } from "@/core/product-name";
import { judgeExperiment, KIND_AR, type ExperimentKind, type StopRules } from "@/core/experiments";
import { missingRateText } from "@/core/currency";
import { spendConverter } from "@/server/money";
import { capiHealth } from "@/core/capi";
import { ACCOUNT_STATUS_AR, type AttributionHealth } from "@/core/account-safety";
import { isDemo } from "@/core/readiness";
import { parsePermission } from "@/core/account-permission";
import { countedFilter } from "@/server/counted-orders";

export interface LaunchOptions {
  /** false = the demo: the wizard shows everything but nothing is proposed */
  live: boolean;
  products: { code: string; name: string; market: string; tOrder: number; estimated: boolean; stockDays: number | null }[];
  /** `accountMetaId`: the account the video was uploaded to, null when nobody recorded it; absent in the demo */
  creatives: { code: string; product: string; label: string; accountMetaId?: string | null }[];
  /** `market` null: the owner set none on the account */
  accounts: { metaId: string; name: string; market: string | null; currency: string; /** «قراءة» = the launch button stays off for it */ permission: "read" | "write" }[];
  /** `market`: the country of the page's store (T11 · D182); null when the page has no store yet, so it is offered to every market */
  pages: { metaId: string; code: string; name: string; market?: string | null }[];
  datasets: { metaId: string; name: string }[];
  /** the product's landing pages from the settings (LP1 → its link) */
  landing: { productCode: string; lpCode: string; url: string }[];
}

export async function loadLaunchOptions(): Promise<LaunchOptions> {
  if (isDemo(process.env)) {
    return {
      live: false,
      products: PRODUCTS.map((p) => ({ code: p.code, name: p.name, market: p.market, tOrder: targetsOf(p).tOrder, estimated: targetsOf(p).estimated, stockDays: p.stockDays })),
      creatives: CREATIVES.filter((c) => c.stage === "ready" || c.stage === "live").map((c) => ({ code: c.code, product: c.product, label: [c.hook, c.angle, `${c.duration}ث`].filter(Boolean).join(" · ") })),
      accounts: ACCOUNTS.map((a) => ({ metaId: a.id, name: a.name, market: a.market, currency: "USD", permission: "write" as const })),
      pages: [{ metaId: "demo-sp", code: "SP", name: "صحة بلس" }],
      datasets: [{ metaId: "demo-px", name: "البكسل" }],
      landing: [{ productCode: "TRF01", lpCode: "LP1", url: "https://crm.zakiai.io/lp/kamaa" }],
    };
  }
  const [econ, assets, accounts, pages, datasets, aliasRows, stores] = await Promise.all([
    db.productEconomics.findMany({ orderBy: { productCode: "asc" } }),
    db.creativeAsset.findMany({ where: { metaVideoId: { not: null }, status: { in: ["uploaded", "ready"] }, policyFlag: { not: "red" } }, orderBy: { crCode: "desc" }, take: 200 }),
    db.adAccount.findMany({ orderBy: { name: "asc" } }),
    db.page.findMany({ where: { code: { not: null } }, orderBy: { code: "asc" } }),
    db.dataset.findMany({ orderBy: { createdAt: "asc" } }),
    db.productAlias.findMany({ select: { productCode: true, alias: true } }),
    db.store.findMany({ select: { key: true, countryKey: true } }),
  ]);
  const storeCountry = new Map(stores.map((s) => [s.key, s.countryKey]));
  // U-08: the launch wizard lists a product by its Arabic name
  const labels = productLabels(econ, aliasRows);
  const products = await Promise.all(econ.map(async (e) => ({ code: e.productCode, name: nameOf(labels, e.productCode), market: e.market, tOrder: (await productTargets(e.productCode))?.tOrder ?? 0, estimated: e.source !== "actual", stockDays: e.stockDays })));
  return {
    live: true,
    products,
    creatives: assets.map((a) => ({ code: a.crCode, product: a.productCode ?? "", accountMetaId: a.metaAccountId, label: [a.hookType, a.angle, a.conceptId, a.durationS ? `${Number(a.durationS).toFixed(0)}ث` : null].filter(Boolean).join(" · ") })),
    accounts: accounts.map((a) => ({ metaId: a.metaId, name: a.name, market: a.market, currency: a.currency, permission: parsePermission(a.writePermission) })),
    pages: pages.map((p) => ({ metaId: p.metaId, code: p.code!, name: p.name, market: p.storeKey ? (storeCountry.get(p.storeKey) ?? null) : null })),
    datasets: datasets.map((d) => ({ metaId: d.metaId, name: d.name })),
    landing: (await getSetting("landing.pages")) as LaunchOptions["landing"],
  };
}

export interface ExperimentView {
  id: string;
  kind: string;
  title: string;
  hypothesis: string;
  status: "planned" | "running" | "done" | "stopped";
  campaign: string;
  day: number;
  days: number;
  verdict: string;
  winner: string | null;
  /** the market the test runs in */
  market?: string | null;
  /** the ad account (its Meta id) of the test's campaign, null when it is not known */
  account?: string | null;
  arms: { key: string; spend: number | null; orders: number; confirmed: number; cost: number | null }[];
}

/** Every test with its arms read from the truth: spend from Meta's archive, orders from the OMS (mature confirmed only). */
export async function loadExperiments(): Promise<ExperimentView[]> {
  if (isDemo(process.env)) return [];
  const rows = await db.experiment.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  const now = new Date();
  // the account of each test's campaign: one read for all of them
  const campaigns = await db.campaign.findMany({ where: { metaId: { in: rows.flatMap((r) => (r.campaignMetaId ? [r.campaignMetaId] : [])) } }, select: { metaId: true, account: { select: { metaId: true } } } });
  const accountOf = new Map(campaigns.map((c) => [c.metaId, c.account?.metaId ?? null]));
  return Promise.all(
    rows.map(async (e) => {
      const setup = e.setup as { campaign?: string };
      const rules = e.stopRules as unknown as StopRules;
      const ads = e.campaignMetaId ? await db.ad.findMany({ where: { adSet: { campaign: { metaId: e.campaignMetaId } } }, select: { metaId: true, adSet: { select: { conceptId: true, name: true } } } }) : [];
      const arms = new Map<string, { key: string; spend: number; orders: number; confirmed: number }>();
      /** v6 · P11: currencies with no rate among the test's spend: then no arm has a cost and there is no verdict */
      const noRate = new Set<string>();
      if (ads.length) {
        const money = await spendConverter();
        const spend = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: ads.map((a) => a.metaId) } }, _sum: { spend: true } });
        const orders = await db.attributedOrder.findMany({ where: { adId: { in: ads.map((a) => a.metaId) }, isFake: false, ...(await countedFilter()) }, select: { adId: true, confirmedAt: true, matureAt: true } });
        for (const a of ads) {
          const key = a.adSet.conceptId ? `CPT${a.adSet.conceptId.replace(/^CPT/, "")}` : a.adSet.name;
          const arm = arms.get(key) ?? { key, spend: 0, orders: 0, confirmed: 0 };
          for (const s of spend.filter((x) => x.objectId === a.metaId)) {
            const c = money.usd({ objectId: s.objectId, spend: s._sum.spend, currency: s.currency, source: s.source });
            if (c.usd === null) noRate.add(c.missing!);
            else arm.spend += c.usd.toNumber() * 1.01;
          }
          const mine = orders.filter((o) => o.adId === a.metaId);
          arm.orders += mine.length;
          arm.confirmed += mine.filter((o) => o.confirmedAt && o.matureAt <= now).length;
          arms.set(key, arm);
        }
      }
      const day = e.startedAt ? Math.max(0, Math.floor((now.getTime() - e.startedAt.getTime()) / 86_400_000)) : 0;
      const missing = [...noRate].sort();
      const v = (e.status === "running" || e.status === "done") && !missing.length ? judgeExperiment([...arms.values()], rules, day) : null;
      return {
        id: e.id,
        kind: e.kind,
        title: KIND_AR[e.kind as ExperimentKind] ?? e.kind,
        hypothesis: e.hypothesis,
        status: (v?.status === "done" ? "done" : e.status) as ExperimentView["status"],
        market: e.market,
        account: e.campaignMetaId ? (accountOf.get(e.campaignMetaId) ?? null) : null,
        campaign: setup.campaign ?? "",
        day,
        days: rules.maxDays,
        verdict: missing.length ? `${missingRateText(missing)} — ما في حكم على الاختبار قبل ما ينكتب السعر` : v?.sentence ?? (e.status === "planned" ? "بانتظار موافقتك على الإطلاق" : e.verdict ?? ""),
        winner: v?.winner ?? null,
        arms: [...arms.values()].map((a) => ({ ...a, spend: missing.length ? null : Math.round(a.spend * 100) / 100, cost: v?.costs[a.key] ?? null })),
      };
    }),
  );
}

export interface DataHealthView {
  attributedPct: number | null;
  gapWorst: { campaign: string; gap: number; cause: string } | null;
  capiAcceptedPct: number | null;
  capi: { sent: number; rejected: number; expired: number; skipped: number; pending: number };
  health: AttributionHealth["attribution_health"] | null;
  gaps: { campaign: string; gap: number; cause: string }[];
  /** T4 · D142: the week by channel, and where the orders without an ad id were lost (null in a report written before) */
  byChannel: AttributionHealth["by_channel"] | null;
  losses: AttributionHealth["losses"] | null;
  /** v7: the orders that came through messaging channels, apart from the ratio (null in a report written before) */
  messaging: AttributionHealth["messaging"] | null;
  /** v7: why there may be no purchase-events percentage — read live (the window's counts and the switch), not from the stored report */
  capiState: NonNullable<AttributionHealth["capi_state"]>;
}

export async function loadDataHealth(): Promise<DataHealthView | null> {
  if (isDemo(process.env)) return null;
  const since = new Date(Date.now() - 7 * 86_400_000);
  const counts = Object.fromEntries((await db.capiEvent.groupBy({ by: ["state"], _count: true, where: { createdAt: { gte: since } } })).map((g) => [g.state, g._count]));
  const report = await db.report.findFirst({ where: { kind: "attribution" }, orderBy: { forDate: "desc" } });
  const h = report ? (JSON.parse(report.text) as AttributionHealth) : null;
  const gaps = (h?.gaps ?? []).map((g) => ({ campaign: g.campaign, gap: g.gap_pct, cause: g.likely_cause }));
  return {
    attributedPct: h?.attributed_pct ?? null,
    gapWorst: gaps[0] ?? null,
    capiAcceptedPct: capiHealth(counts).acceptedPct,
    capi: { sent: counts.sent ?? 0, rejected: counts.rejected ?? 0, expired: counts.expired ?? 0, skipped: counts.skipped ?? 0, pending: counts.pending ?? 0 },
    health: h?.attribution_health ?? null,
    gaps,
    byChannel: h?.by_channel ?? null,
    losses: h?.losses ?? null,
    messaging: h?.messaging ?? null,
    // live, like the percentage beside it (the report may be a day old): the counts of the window and the owner's switch now
    capiState: { sent: counts.sent ?? 0, rejected: counts.rejected ?? 0, pending: counts.pending ?? 0, expired: counts.expired ?? 0, skipped: counts.skipped ?? 0, sending: resolveCapiSend(await refreshCapiSend(), process.env.CAPI_SEND).on },
  };
}

export interface SafetyView {
  metaId: string;
  name: string;
  verdict: "ok" | "watch" | "restricted";
  status: string;
  notes: string[];
  frozenUntil: string | null;
  issues: { id: string; adName: string; reasons: string; draft: string | null; status: string }[];
}

export async function loadSafety(): Promise<SafetyView[] | null> {
  if (isDemo(process.env)) return null;
  const accounts = await db.adAccount.findMany({ orderBy: { name: "asc" } });
  return Promise.all(
    accounts.map(async (a) => {
      const h = await db.accountHealth.findFirst({ where: { accountMetaId: a.metaId }, orderBy: { createdAt: "desc" } });
      const freeze = await db.freeze.findFirst({ where: { targetId: a.metaId, kind: "create", liftedAt: null, until: { gt: new Date() } } });
      const issues = await db.reviewIssue.findMany({ where: { accountMetaId: a.metaId, status: "open" }, orderBy: { createdAt: "desc" }, take: 10 });
      return {
        metaId: a.metaId,
        name: a.name,
        verdict: (h?.verdict ?? "ok") as SafetyView["verdict"],
        status: ACCOUNT_STATUS_AR[Number(a.status)] ?? a.status,
        notes: (h?.notes as string[] | null) ?? [],
        frozenUntil: freeze?.until ? new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(freeze.until) : null,
        issues: issues.map((i) => ({ id: i.id, adName: i.adName, reasons: Object.values(i.feedback as Record<string, string>).join(" · ") || "ما في سبب مكتوب", draft: i.appealDraft, status: i.status })),
      };
    }),
  );
}

export interface ReportsView {
  archive: { id: string; kind: string; label: string; sent: boolean }[];
  selected: { id: string; label: string; text: string } | null;
  plan: { total: number; by: string; lines: { product: string; bucket: string; usd: number; reason: string }[]; risks: string[]; needs: string[]; tests: string[] } | null;
  lessons: { text: string; evidence: string; week: string }[];
  analysis: { by: string; products: { product_code: string; status: string; weak_point: string; likely_cause: string; proposed_action: string; sample: string }[]; top: string[] } | null;
}

const KIND_LABEL: Record<string, string> = { morning: "الصباحي", weekly: "الأسبوعي", monthly: "الشهري" };

/** The report archive, the week's plan (M03) and the lessons log (T5.3) — real rows only. */
export async function loadReportsView(selectedId?: string): Promise<ReportsView | null> {
  if (isDemo(process.env)) return null;
  const day = (d: Date) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "numeric" }).format(d);
  const rows = await db.report.findMany({ where: { kind: { in: ["morning", "weekly", "monthly"] }, empty: false }, orderBy: [{ forDate: "desc" }, { kind: "asc" }], take: 14 });
  const archive = rows.map((r) => ({ id: r.id, kind: r.kind, label: `${KIND_LABEL[r.kind] ?? r.kind} — ${day(r.forDate)}`, sent: !!r.sentAt }));
  // no report chosen: the latest one that was written (the screen never invents a report from demo numbers)
  const pick = selectedId ? rows.find((r) => r.id === selectedId) ?? (await db.report.findUnique({ where: { id: selectedId } })) : rows[0] ?? null;
  const planRow = await db.report.findFirst({ where: { kind: "plan" }, orderBy: { forDate: "desc" } });
  const BUCKET: Record<string, string> = { scale: "تكبير", test: "اختبار", new: "جديد" };
  const plan = planRow
    ? (() => {
        const p = JSON.parse(planRow.text) as { total_usd: number; by?: string; daily_allocation: { product_code: string; bucket: string; usd: number; reason: string }[]; risks: string[]; creative_needs: string[]; tests: { hypothesis: string; budget_usd: number; days: number }[] };
        return {
          total: p.total_usd,
          by: p.by === "agent" ? "الأرقام من الكود · الكلام من المخطط" : "من الكود (بلا موديل)",
          lines: p.daily_allocation.map((a) => ({ product: a.product_code, bucket: BUCKET[a.bucket] ?? a.bucket, usd: a.usd, reason: a.reason })),
          risks: p.risks,
          needs: p.creative_needs,
          tests: p.tests.map((t) => `${t.hypothesis} — ${t.budget_usd}$ على ${t.days} أيام`),
        };
      })()
    : null;
  const lessons = (await db.lesson.findMany({ orderBy: [{ week: "desc" }, { createdAt: "desc" }], take: 10 })).map((l) => ({ text: l.text, evidence: l.evidence, week: day(l.week) }));
  const an = await db.report.findFirst({ where: { kind: "analysis" }, orderBy: { forDate: "desc" } });
  const a = an ? (JSON.parse(an.text) as { by: string; products: NonNullable<ReportsView["analysis"]>["products"]; top_decisions: string[] }) : null;
  const analysis = a ? { by: a.by === "agent" ? "النقطة من الكود · الكلام من المحلل" : "من الكود (بلا موديل)", products: a.products, top: a.top_decisions } : null;
  return { analysis, archive, selected: pick ? { id: pick.id, label: `${KIND_LABEL[pick.kind] ?? pick.kind} — ${day(pick.forDate)}`, text: pick.text } : null, plan, lessons };
}
