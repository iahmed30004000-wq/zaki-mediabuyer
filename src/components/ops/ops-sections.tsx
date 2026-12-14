import Link from "next/link";
import { OrdersSection } from "@/components/work/orders-section";
import { JobCard } from "@/components/work/job-card";
import { Card, CardBody } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pill } from "@/components/ui/pill";
import { ProductName } from "@/components/ui/product-name";
import { SectionTitle } from "@/components/ui/section-title";
import { Stat } from "@/components/ui/stat";
import { ammanKey } from "@/core/dates";
import { productHref } from "@/core/markets";
import { funnel, noAnswerRate, teamFreshness, teamRateWhy, type OpsRules, type PersonFlag } from "@/core/ops";
import { Num } from "@/components/mb/num";
import { can, type RoleKey } from "@/core/roles";
import { runTextFor } from "@/core/run-access";
import { fmt } from "@/lib/format";
import { loadJobs } from "@/lib/jobs-view";
import { loadNumbers } from "@/lib/numbers-view";
import { loadSourceFacts } from "@/lib/source-facts";
import { currentCaller } from "@/server/auth";
import { lastStockAlert, latestMetric, loadOpsRules, loadTeam, metricSeries, type TeamData, type TeamRow } from "@/server/ops";
import { listOrders } from "@/server/orders";
import { OpsRulesForm } from "./ops-rules-form";

const pctText = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const num = (v: number | null) => (v === null ? "—" : String(Math.round(v)));

/** What the OMS leaves out of the shipping figures, said under them. */
function ShipGaps({ data }: { data: { demo: boolean; deliveredNoShipDate: number; totals: { current: { shippedOrders: number | null; shippedPieces: number | null } } } }) {
  const c = data.totals.current;
  return (
    <>
      {data.deliveredNoShipDate > 0 ? <p className="text-sm text-fg-muted">بعض المسلّم بلا تاريخ شحن من الـOMS ({data.deliveredNoShipDate}) — محسوب بـ«تسلّم» ومش بـ«انشحن».</p> : null}
      {!data.demo && c.shippedOrders !== null && c.shippedPieces === null ? <p className="text-sm text-fg-muted">عدد القطع «—»: الـOMS ما بيبعت كمية الطلب.</p> : null}
    </>
  );
}

/** The funnel: دخل ← مؤكد ← نزل على الشحن ← انشحن ← تسلّم, each with its share of the step before. The «landed» step shows only when the shipments check said it. */
export async function FunnelSection({ market = null }: { market?: string | null } = {}) {
  // the shipments check's «landed» carries no market: it is not shown beside one market's numbers
  const [data, landed] = await Promise.all([loadNumbers({ d: "7d", market }), market ? Promise.resolve(null) : latestMetric("shipments-check", "landed")]);
  const c = data.totals.current;
  const steps = funnel({ ordersIn: c.ordersIn, confirmed: c.confirmed, landed: landed?.value ?? null, shippedOrders: c.shippedOrders, delivered: c.delivered });
  return (
    <section className="space-y-3" data-tour="funnel">
      <SectionTitle hint="آخر 7 أيام — كل مرحلة وتحتها نسبتها من اللي قبلها">رحلة الطلب</SectionTitle>
      <div className={`grid grid-cols-2 gap-3 ${steps.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {steps.map((s) => (
          <Stat key={s.key} label={s.label} value={s.value} note={s.pctOfPrev === null ? undefined : `${s.pctOfPrev}% من اللي قبله`} />
        ))}
      </div>
      <ShipGaps data={data} />
    </section>
  );
}

/** The leak: orders open over 24 hours, the last 7 days. Hidden when the plan never said it (no tile, no guess). */
export async function LeakSection() {
  const series = await metricSeries("leak-plan", "open_over_24h", 7);
  if (series.every((p) => p.value === null)) return null;
  const max = Math.max(1, ...series.map((p) => p.value ?? 0));
  return (
    <section className="space-y-3">
      <SectionTitle hint="طلبات مفتوحة أكتر من 24 ساعة، كل يوم">التسريب</SectionTitle>
      <Card>
        <CardBody>
          <ul className="flex items-end gap-2" aria-label="التسريب آخر 7 أيام">
            {series.map((p) => (
              <li key={p.day} className="flex flex-1 flex-col items-center gap-1">
                <span dir="ltr" className="text-sm font-bold tabular-nums text-fg">{p.value === null ? "—" : p.value}</span>
                <span aria-hidden className="block w-full rounded-t-md bg-warn/60" style={{ height: `${p.value === null ? 2 : Math.max(4, (p.value / max) * 64)}px` }} />
                <span dir="ltr" className="text-sm text-fg-muted">{p.day.slice(5)}</span>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </section>
  );
}

const flagPill = (f: PersonFlag | null) => (f ? <Pill tone={f.tone}>{f.label}</Pill> : <span className="text-fg-muted">—</span>);

/**
 * When the team's numbers were last filled — said every time — and, when they are older than the owner's limit for a window that reaches today, «⚠️ الأرقام قديمة» with what to do: the task that fills them (the owner types its key in the limits under the team) or, until he does, where to
 * say it. The limit is his (`teamStaleMin`); nothing here is read live from the order system.
 */
export function TeamFresh({ filledAt, rules, reachesToday, owner }: { filledAt: string | null; rules: OpsRules; reachesToday: boolean; owner: boolean }) {
  const f = teamFreshness(filledAt, new Date(), rules.teamStaleMin, reachesToday);
  return (
    <div className="space-y-2">
      <p className="text-base text-fg-muted">{f.line}</p>
      {f.stale ? (
        <div role="status" className="space-y-1 rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg">
          <p className="font-semibold">⚠️ الأرقام قديمة</p>
          <p>
            🔧{" "}
            {rules.teamFillTask ? (
              <Link href={`/tasks/${encodeURIComponent(rules.teamFillTask)}`} className="inline-flex min-h-11 items-center font-semibold hover:underline">
                افتح المهمة اللي بتعبّي أرقام الفريق وشغّلها
              </Link>
            ) : owner ? (
              "اكتب مفتاح المهمة اللي بتعبّي أرقام الفريق بآخر هالصفحة (حدود الشارات)."
            ) : (
              "المالك بيحدّد أي مهمة بتعبّي أرقام الفريق."
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** The team table: a row per person, or one row for the whole team when the caller may not see names (the loader decides, not this table). */
export function TeamTable({ rows }: { rows: TeamRow[] }) {
  const cols: Column<TeamRow>[] = [
    { key: "name", header: "الموظف", cell: (r) => <span className="font-bold text-fg">{r.name}</span> },
    { key: "claims", header: "مسكات", numeric: true, cell: (r) => num(r.claims) },
    { key: "confirmed", header: "مؤكد", numeric: true, cell: (r) => num(r.confirmed) },
    { key: "rate", header: "نسبة التأكيد", numeric: true, cell: (r) => (r.confirmRate === null ? "—" : <span className="inline-flex flex-col items-end"><Num value={Math.round(r.confirmRate * 100)} unit="%" term="teamConfirmRate" /><span className="text-sm text-fg-muted">{teamRateWhy(r)}</span></span>) },
    { key: "noAnswer", header: "ما ردّ", numeric: true, cell: (r) => (r.noAnswer === null ? "—" : `${r.noAnswer} (${pctText(r.noAnswerRate)})`) },
    { key: "stuck", header: "عالق +48", numeric: true, cell: (r) => num(r.stuck48h) },
    { key: "flag", header: "الوضع", cell: (r) => flagPill(r.flag) },
  ];
  return <DataTable columns={cols} rows={rows} rowKey={(r) => r.key} label="فريق التأكيد" />;
}

/** May this caller see a person by name? (`ops.people`; the demo caller is an owner.) */
export async function mayNames(): Promise<boolean> {
  const me = await currentCaller();
  return !!me && can(me.role, "ops.people");
}

/** One row for the whole team, for a role that may not see names. */
const wholeTeam = (t: TeamData): TeamRow[] =>
  t.total.claims === null && t.total.confirmed === null ? [] : [{ key: "all", name: "كل الفريق", claims: t.total.claims, confirmed: t.total.confirmed, rejected: t.total.rejected, confirmRate: t.total.confirmRate, noAnswer: t.total.noAnswer, noAnswerRate: noAnswerRate({ claims: t.total.claims, noAnswer: t.total.noAnswer }), firstClaimSec: null, stuck48h: t.total.stuck48h, reactivated: null, daysOfData: 0, flag: null }];


interface StockRow {
  /** the line's key (a product in two markets has one per market) */
  key?: string;
  code: string;
  name: string;
  units: number | null;
  daily: number | null;
  cover: number | null;
  urgency: "red" | "orange" | "yellow" | null;
}

async function stockRows(market: string | null): Promise<StockRow[]> {
  const data = await loadNumbers({ d: "7d", market });
  return data.products
    .filter((p) => p.current.stockUnits !== null || p.current.stockCover !== null)
    .map((p) => ({ key: p.key ?? p.code, code: p.code, name: p.name, units: p.current.stockUnits, daily: p.current.shippedPieces === null ? null : p.current.shippedPieces / 7, cover: p.current.stockCover, urgency: p.stockUrgency }));
}

const URG: Record<string, { label: string; tone: "danger" | "warn" | "info" }> = { red: { label: "أقل من أسبوع", tone: "danger" }, orange: { label: "قريب", tone: "warn" }, yellow: { label: "انتبه", tone: "info" } };

export function StockTable({ rows }: { rows: StockRow[] }) {
  const cols: Column<StockRow>[] = [
    { key: "name", header: "المنتج", cell: (r) => <Link href={`/numbers/products/${encodeURIComponent(r.code)}`} className="inline-flex min-h-11 items-center hover:underline"><ProductName name={r.name} code={r.code} /></Link> },
    { key: "units", header: "القطع", numeric: true, cell: (r) => num(r.units) },
    { key: "daily", header: "البيع اليومي", numeric: true, cell: (r) => (r.daily === null ? "—" : fmt(r.daily, "", 1)) },
    { key: "cover", header: "بيكفي (يوم)", numeric: true, cell: (r) => (r.cover === null ? "—" : fmt(r.cover, "", 1)) },
    { key: "u", header: "الحالة", cell: (r) => (r.urgency ? <Pill tone={URG[r.urgency]!.tone}>{URG[r.urgency]!.label}</Pill> : <span className="text-fg-muted">—</span>) },
  ];
  return <DataTable columns={cols} rows={rows} rowKey={(r) => r.key ?? r.code} label="المخزون" empty={<p className="rounded-card border border-dashed border-border p-4 text-sm text-fg-muted">ما في مخزون مسجّل. Claude لسا ما بعته، ولما يبعته بيظهر هون.</p>} />;
}


export async function StockPage({ market = null }: { market?: string | null } = {}) {
  const [rows, alert, facts] = await Promise.all([stockRows(market), lastStockAlert(), loadSourceFacts()]);
  return (
    <div className="space-y-4">
      <p className="text-base text-fg-muted">المخزون قراءة هلق، ما بتتأثر باختيار الأيام.</p>
      {rows.length && !facts.stockFresh ? <p className="rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg">قراءة المخزون أقدم من 24 ساعة: الأيام اللي بتكفي تقدير لحد ما Claude يبعت قراءة جديدة.</p> : null}
      <StockTable rows={rows.sort((a, b) => (a.cover ?? 9e9) - (b.cover ?? 9e9))} />
      {alert ? <p className="text-sm text-fg-muted">آخر تنبيه مخزون: <span className="font-semibold text-fg">{alert.title}</span></p> : null}
    </div>
  );
}

/** The operations jobs (domain ops): their last result and the next run. */
export async function OpsJobs() {
  const { jobs } = await loadJobs();
  const mine = jobs.filter((j) => j.domain === "ops");
  return (
    <section className="space-y-3">
      <SectionTitle href="/tasks/all" linkLabel="كل المهام">
        مهام التشغيل
      </SectionTitle>
      {mine.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {mine.map((j) => (
            <JobCard key={j.key} job={j} />
          ))}
        </div>
      ) : (
        <p className="rounded-card border border-dashed border-border p-4 text-sm text-fg-muted">ما في مهام تشغيل بالخريطة.</p>
      )}
    </section>
  );
}

export async function OpsOrders() {
  const [orders, me] = await Promise.all([listOrders({ domain: "ops" }), currentCaller()]);
  return <OrdersSection orders={orders} scope={{ domain: "ops" }} canCreate={!!me && !me.demo && can(me.role, "orders.restrict")} canEnd={!!me && !me.demo && can(me.role, "owner_only")} />;
}

/**
 * «الفريق» (numbers · step 10): the team of the chosen days, the reasons for rejection, the manager's comment and the owner's limits for the flags. `days` is the one range of the control (`teamPeriod`); the loader reads it once, and
 * says by itself whether a name may be shown (a caller that does not say so gets the team's totals only). «مسكات» is the stored count of orders each person took. The rate of confirmation is NOT drawn: the base it is read from
 * (confirmed out of pulled?) waits for the owner's word (BUILD-ORDER step 10, S6), and a number that is guessed is not shown.
 */
export async function TeamPage({ days }: { days: { from: string; to: string } }) {
  const people = await mayNames();
  const me = await currentCaller();
  const [team, rules, comment] = await Promise.all([loadTeam(days, { people }), loadOpsRules(), latestComment(me?.role ?? null)]);
  const shown = people ? team.rows : wholeTeam(team);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SectionTitle {...(people ? {} : { hint: "المجموع بس: الأسماء مش من صلاحياتك" })}>فريق التأكيد</SectionTitle>
        <TeamFresh filledAt={team.filledAt} rules={rules} reachesToday={days.to >= ammanKey(new Date())} owner={!!me && !me.demo && can(me.role, "owner_only")} />
        {shown.length ? <TeamTable rows={shown} /> : <p className="rounded-card border border-dashed border-border p-4 text-sm text-fg-muted">ما في أرقام للفريق بهالأيام. لما Claude يبعتها بتظهر هون.</p>}
      </section>
      {team.reasons.length ? (
        <section className="space-y-3">
          <SectionTitle>أسباب الرفض</SectionTitle>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface-1">
            {team.reasons.map((r) => (
              <li key={r.reason} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="text-fg">{r.reason}</span>
                <span dir="ltr" className="font-bold tabular-nums text-fg">{r.count}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {comment ? (
        <section className="space-y-3">
          <SectionTitle hint={comment.at}>تعليق المدير</SectionTitle>
          <Card>
            <CardBody>
              <p className="whitespace-pre-wrap text-sm leading-7 text-fg">{comment.text}</p>
            </CardBody>
          </Card>
        </section>
      ) : null}
      {me && !me.demo && can(me.role, "owner_only") ? (
        <section className="space-y-3">
          <SectionTitle>حدود الشارات</SectionTitle>
          <OpsRulesForm initial={rules} />
        </section>
      ) : null}
    </div>
  );
}

async function latestComment(role: RoleKey | null): Promise<{ text: string; at: string } | null> {
  const { db } = await import("@/server/db");
  const { isDemo } = await import("@/core/readiness");
  if (isDemo(process.env)) return null;
  const r = await db.workflowRun.findFirst({ where: { workflow: { key: "manager-comment" }, report: { not: null } }, orderBy: { startedAt: "desc" }, select: { report: true, startedAt: true } });
  return r?.report ? { text: runTextFor(role, r.report) ?? "", at: new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(r.startedAt) } : null;
}

/** The shipping page: what the shipments check said last (not landed · ready · postponed) and each product's stuck and returned. */
export async function ShippingPage({ market = null }: { market?: string | null } = {}) {
  // the shipments check carries no market: its three figures are shown only for every market together
  const check = (key: string) => (market ? Promise.resolve(null) : latestMetric("shipments-check", key));
  const [data, notLanded, ready, postponed] = await Promise.all([loadNumbers({ d: "7d", market }), check("not_landed"), check("ready"), check("postponed")]);
  const rows = data.products.filter((p) => p.hasData);
  const cols: Column<(typeof rows)[number]>[] = [
    { key: "name", header: "المنتج", cell: (r) => <Link href={productHref(r, "")} className="inline-flex min-h-11 items-center hover:underline"><ProductName name={r.name} code={r.code} /></Link> },
    { key: "shipped", header: "انشحن", numeric: true, cell: (r) => num(r.current.shippedOrders) },
    { key: "out", header: "عند المندوب", numeric: true, cell: (r) => num(r.current.outForDelivery) },
    { key: "stuck", header: "عالق +7 أيام", numeric: true, cell: (r) => num(r.current.stuck) },
    { key: "returned", header: "مرتجع", numeric: true, cell: (r) => num(r.current.returned) },
  ];
  return (
    <div className="space-y-6">
      {notLanded || ready || postponed ? (
        <section className="space-y-3">
          <SectionTitle hint="من آخر تشغيل لفحص نزول الشحنات">ما نزل على الشحن</SectionTitle>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="ما نزلوا" value={notLanded?.value ?? null} />
            <Stat label="جاهزين" value={ready?.value ?? null} />
            <Stat label="مأجّلين" value={postponed?.value ?? null} />
          </div>
        </section>
      ) : null}
      <section className="space-y-3">
        <SectionTitle hint="آخر 7 أيام">العالق والمرتجع</SectionTitle>
        <DataTable columns={cols} rows={rows} rowKey={(r) => r.key ?? r.code} label="الشحن" empty={<p className="rounded-card border border-dashed border-border p-4 text-sm text-fg-muted">ما في أرقام شحن لسا — بتيجي من نظام الطلبات أو لما Claude يبعتها.</p>} />
        <p className="text-sm text-fg-muted">«انشحن» بآخر 7 أيام حسب تاريخ الشحن. «عند المندوب» و«عالق» حسب حالة الطلبات هلق.</p>
        <ShipGaps data={data} />
      </section>
    </div>
  );
}
