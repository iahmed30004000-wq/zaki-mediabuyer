import Link from "next/link";
import { AllList } from "@/components/tasks/all-list";
import { AllMenu } from "@/components/tasks/all-menu";
import { DecideAll } from "@/components/tasks/decide-all";
import { InventoryPanel } from "@/components/tasks/inventory-panel";
import { loadInventory } from "@/server/job-inventory";
import { TidyPanel, type TidyPair } from "@/components/tasks/tidy-panel";
import { Chip } from "@/components/ui/chip";
import type { DuplicateReason } from "@/core/job-map";
import { ALL_KINDS, ALL_KIND_AR, type AllKind } from "@/core/tasks-view";
import { can } from "@/core/roles";
import { loadJobs } from "@/lib/jobs-view";
import { loadAll, loadUnplaced } from "@/lib/tasks-view";
import { cn } from "@/lib/utils";
import { currentCaller, requirePage } from "@/server/auth";
import { taskKeysFor } from "@/server/directory";
import { listDuplicates, listNeverRun } from "@/server/job-map";
import { isDemo } from "@/core/readiness";
import { db } from "@/server/db";
import { loadPlaces } from "@/server/places";
import { countryName } from "@/core/places";
import { CountryStrip } from "@/components/tasks/country-strip";
import { LineAssignPanel } from "@/components/tasks/line-assign-panel";
import { LINE_FILTER_NONE, linesAreHis } from "@/core/business-lines";
import { UnplacedPanel, type UnplacedItem } from "@/components/tasks/unplaced-panel";
import { countryChoices, selectedCountry } from "@/server/country";
import { countUnplaced } from "@/server/country-assign";

export const metadata = { title: "كل المهام" };
export const dynamic = "force-dynamic";

const WHY: Record<DuplicateReason, string> = { name: "نفس الاسم", schedule: "نفس الموعد ونفس المنفّذ", steps: "خطواتها موجودة جوّا مهمة ثانية", linked: "مرتبطتين" };

/**
 * المهام ← كل المهام: ONE list of the jobs and the people's tasks (kind «لشخص»), in two groups; filters for the kind and the person. «⋯»: «قرّر عليهم مرة وحدة» (the decision sheet),
 * «نسخة للطباعة», and «نظّف المكرّر» when the site found a job written twice — the screen where the owner tidies the map once (`?tidy=1`).
 */
export default async function TasksAllPage({ searchParams: searchParamsP }: { searchParams: Promise<{ kind?: string; who?: string; country?: string; market?: string; line?: string; decide?: string; tidy?: string; inventory?: string; unplaced?: string }> }) {
  await requirePage("work.view");
  const sp = await searchParamsP;
  const me = await currentCaller();
  const owner = !!me && !me.demo && can(me.role, "work.control");
  // the lines are the owner's own plans: their counts, the lines with no work and the assign list are his alone (a manager controls tasks, not lines)
  const isOwner = linesAreHis(me?.role, me?.demo);
  const kind = (ALL_KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as AllKind) : null;
  const who = /^[a-z][a-z0-9_-]{1,31}$/.test(sp.who ?? "") ? (sp.who as string) : null;
  // T11 · D179: the country is the header's (address, else the last choice, else Syria); «عام» shows what is written «عام»; what has no country is in `?unplaced=1`
  const [country, options, places, unplacedCount] = await Promise.all([selectedCountry(sp), countryChoices(), isDemo(process.env) ? null : loadPlaces().catch(() => null), countUnplaced()]);
  const keys = me ? await taskKeysFor(me) : [];
  const live = !isDemo(process.env);
  const [pairs, neverRun] = owner && live ? await Promise.all([listDuplicates(), listNeverRun()]) : [[], []];
  const view = await loadAll({ kind, who, taskKeys: keys, duplicates: pairs.length, country, line: sp.line ?? null, owner: isOwner });
  const unplaced: UnplacedItem[] | null = sp.unplaced ? (await loadUnplaced({ taskKeys: keys })).map((u) => ({ type: u.type, key: u.key, number: u.number, name: u.name, written: u.countries.map((c) => countryName(c, places?.countries ?? [])).join(" + "), why: u.why, who: u.who, countries: u.countries })) : null;
  const lf = view.lineFilter;
  const chosenLine = lf?.chosen.kind === "line" ? lf.chosen.key : lf?.chosen.kind === "none" ? LINE_FILTER_NONE : null;
  const href = (next: { kind?: AllKind | null; who?: string | null; line?: string | null }) => {
    const k = next.kind === undefined ? kind : next.kind;
    const w = next.who === undefined ? who : next.who;
    const l = next.line === undefined ? chosenLine : next.line;
    const q = [k ? `kind=${k}` : "", w ? `who=${w}` : "", l ? `line=${encodeURIComponent(l)}` : ""].filter(Boolean).join("&");
    return `/tasks/all${q ? `?${q}` : ""}`;
  };
  const chip = (on: boolean) => cn("h-10 max-md:h-11 px-3 text-sm", on && "border-accent bg-accent text-accent-fg");

  // the tasks put away: «احذف كل المؤرشف» in the tidy-up deletes them for good (D85)
  const archivedCount = live && !!me && !me.demo && can(me.role, "owner_only") ? await db.workflow.count({ where: { archivedAt: { not: null }, mergedInto: null } }) : 0;
  let tidy: TidyPair[] = [];
  if (sp.tidy && owner) {
    const { jobs } = await loadJobs();
    const by = new Map(jobs.map((j) => [j.key, { key: j.key, name: j.name, number: j.number }]));
    tidy = pairs.flatMap((p) => {
      const keep = by.get(p.keep);
      const drop = by.get(p.drop);
      return keep && drop ? [{ keep, drop, why: p.reasons.map((r) => WHY[r]).join(" · ") }] : [];
    });
  }
  const sheet = sp.decide && owner ? (await loadJobs()).jobs : null;

  return (
    <div className="space-y-5">
      {unplaced ? null : <CountryStrip count={unplacedCount} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" role="group" aria-label="فلتر">
          <Link href={href({ kind: null })} aria-current={!kind ? "true" : undefined}>
            <Chip className={chip(!kind)}>الكل</Chip>
          </Link>
          {ALL_KINDS.map((k) => (
            <Link key={k} href={href({ kind: k === kind ? null : k })} aria-current={k === kind ? "true" : undefined}>
              <Chip className={chip(k === kind)}>{ALL_KIND_AR[k]}</Chip>
            </Link>
          ))}
        </div>
        <AllMenu canDecide={owner} duplicates={pairs.length} archived={archivedCount} />
      </div>
      {view.who.length ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="مين">
          {view.who.map((w) => (
            <Link key={w.key} href={href({ who: w.key === who ? null : w.key })} aria-current={w.key === who ? "true" : undefined}>
              <Chip className={chip(w.key === who)}>{w.label}</Chip>
            </Link>
          ))}
        </div>
      ) : null}
      {lf && (lf.options.length || lf.none) ? (
        <div className="space-y-1" data-tour="line-filter">
          <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="الخط">
            <Link href={href({ line: null })} aria-current={!chosenLine ? "true" : undefined} className="shrink-0">
              <Chip className={chip(!chosenLine)}>كل الخطوط</Chip>
            </Link>
            {lf.options.map((o) => (
              <Link key={o.key} href={href({ line: o.key === chosenLine ? null : o.key })} aria-current={o.key === chosenLine ? "true" : undefined} className="shrink-0">
                <Chip className={chip(o.key === chosenLine)}>{o.count === null ? o.nameAr : `${o.nameAr} (${o.count})`}</Chip>
              </Link>
            ))}
            {lf.none ? (
              <Link href={href({ line: chosenLine === LINE_FILTER_NONE ? null : LINE_FILTER_NONE })} aria-current={chosenLine === LINE_FILTER_NONE ? "true" : undefined} className="shrink-0">
                <Chip className={chip(chosenLine === LINE_FILTER_NONE)}>{lf.none.count === null ? "بدها خط" : `بدها خط (${lf.none.count})`}</Chip>
              </Link>
            ) : null}
          </div>
          {isOwner && lf.options.some((o) => o.count !== null) ? <p className="m-0 text-base text-fg-muted">الأرقام بكل البلدان. المهمة بأكتر من خط بتنعدّ تحت كل واحد، و«عام» بتنعدّ تحت الكل.</p> : null}
        </div>
      ) : null}
      {sheet ? <DecideAll jobs={sheet} /> : null}
      {sp.inventory && owner && live ? <InventoryPanel jobs={await loadInventory()} /> : null}
      {sp.tidy && owner ? <TidyPanel pairs={tidy} neverRun={neverRun} archived={archivedCount} /> : null}
      {unplaced ? (
        <Link href="/tasks/all" className="text-base font-semibold text-info hover:underline">
          رجوع لكل المهام
        </Link>
      ) : null}
      {unplaced ? (
        <UnplacedPanel items={unplaced} options={options} canAssign={owner} />
      ) : lf?.chosen.kind === "none" ? (
        <LineAssignPanel items={view.groups.flatMap((g) => g.rows).filter((r) => r.type === "job").map((r) => ({ key: r.key, number: r.number, name: r.name, who: r.who }))} offered={lf.options.map((o) => ({ key: o.key, nameAr: o.nameAr }))} canAssign={isOwner} />
      ) : (
        <AllList groups={view.groups} canSwitch={owner} merged={kind || who || chosenLine ? [] : view.merged} />
      )}
    </div>
  );
}
