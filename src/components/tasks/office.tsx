"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownUp, ChevronDown, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Desk } from "@/components/ui/desk";
import { Input } from "@/components/ui/input";
import { OfficeRoom } from "@/components/ui/office-room";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { Tap } from "@/components/ui/tap";
import { searchDesks, type DeskView, type OfficeView, type Room } from "@/core/office";
import type { WorldSnapshot } from "@/core/world";
import { callJson } from "@/lib/call";
import { buzz } from "@/lib/haptic";
import { cn } from "@/lib/utils";
import { DeskOrderSheet } from "./desk-order-sheet";
import { DeskSheet } from "./desk-sheet";
import { NewDeskSheet } from "./new-desk-sheet";
import { LogoPicker } from "./logo-picker";
import { OfficeWall } from "./office-wall";

/** The 3D world is loaded only in the browser (three.js is not part of the page until it is on it). */
const World3D = dynamic(() => import("@/components/ui/world/world-3d").then((m) => m.World3D), { ssr: false, loading: () => <div className="-mx-2 grid h-40 place-items-center rounded-3xl bg-surface-2 text-base text-fg-muted">عم نجهّز المكتب…</div> });

export const OFFICE_KEY = ["office"] as const;

async function fetchOffice(): Promise<OfficeView> {
  const r = await callJson<OfficeView>("/api/office", { cache: "no-store" });
  if (!r.ok || !r.data) throw new Error(r.error ?? "ما قدرنا نقرا المكتب");
  return r.data;
}

/** The office as the site sees it, kept fresh: every 5 seconds while somebody works, every 20 otherwise, and not at all while the tab is hidden. */
export function useOffice(initial?: OfficeView, enabled = true) {
  return useQuery({
    queryKey: OFFICE_KEY,
    queryFn: fetchOffice,
    enabled,
    ...(initial ? { initialData: initial } : {}),
    staleTime: 4_000,
    refetchInterval: (q) => ((q.state.data?.counters.working ?? 0) > 0 ? 5_000 : 20_000),
    refetchIntervalInBackground: false,
  });
}

function Counter({ label, n, tone }: { label: string; n: number; tone: "ok" | "warn" | "danger" }) {
  return (
    <li className="rounded-2xl border border-border bg-surface-1 px-2 py-3 text-center">
      <b className={cn("block font-display text-3xl font-extrabold tabular-nums", n === 0 ? "text-fg-muted" : tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-danger")}>{n}</b>
      <span className="block text-sm font-semibold text-fg-muted">{label}</span>
    </li>
  );
}

const busy = (r: Room) => r.desks.filter((d) => d.state === "working" || d.state === "waiting" || d.cut).length;

/**
 * THE OFFICE (docs/lego/SPEC.md · L5, 2.5): the wall (title, clock, window), three counters (working · waiting · cut off), «ناطرين قرارك» (the decision cards, drawn by the page), then a room per group — the agents
 * two desks to a row, the people three. A tap on a desk opens its sheet. With more than twelve desks the rooms fold (the ones with something going on stay open), the silent desks sit at the end, and a search appears.
 * Pull down at the top to refresh. Everything is what the site saw; with nobody in the directory it says how to start.
 */
export function Office({ initial, world = null, decisions, canEdit, live = true }: { initial: OfficeView; /** the world as the site says it now (the 3D map «وين كل واحد هلق»); null: not drawn */ world?: WorldSnapshot | null; decisions?: React.ReactNode; canEdit: boolean; /** false: draw `initial` as it is and never ask (the sample on /dev/office) */ live?: boolean }) {
  const { data: view = initial, refetch, isFetching, isError } = useOffice(initial, live);
  const [open, setOpen] = useState<DeskView | null>(null);
  const [adding, setAdding] = useState(false);
  const [logoFor, setLogoFor] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [q, setQ] = useState("");
  const [folded, setFolded] = useState<Record<string, boolean>>({});

  // pull down at the top of the page to refresh
  const start = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const onTouchStart = (e: React.TouchEvent) => {
    start.current = typeof window !== "undefined" && window.scrollY <= 0 ? e.touches[0]!.clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (start.current === null) return;
    setPull(Math.max(0, Math.min(90, (e.touches[0]!.clientY - start.current) * 0.5)));
  };
  const onTouchEnd = () => {
    if (pull >= 60) {
      buzz();
      void refetch();
    }
    start.current = null;
    setPull(0);
  };

  const taken = view.rooms.flatMap((r) => r.desks.map((d) => d.key));
  const matches = q.trim() ? searchDesks(view, q) : null;
  const isFolded = (r: Room) => (r.key in folded ? folded[r.key]! : view.big && busy(r) === 0);
  const deskEl = (d: DeskView) => <Desk key={d.key} name={d.name} line={d.line} kind={d.kind} tone={d.tone} state={d.state} icon={d.work?.icon ? PIECE_ICONS[d.work.icon] : undefined} inactive={d.inactive} cut={d.cut} onTap={() => setOpen(d)} />;

  return (
    <div className="space-y-4" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} data-tour="office">
      <div aria-hidden={pull === 0} className="flex h-0 items-center justify-center overflow-visible text-fg-muted" style={{ transform: `translateY(${pull}px)`, opacity: pull / 60 }}>
        <RefreshCw className={cn("size-5", (pull >= 60 || isFetching) && "text-fg")} />
      </div>

      {isError ? (
        <p role="status" className="rounded-xl border border-dashed border-warn/60 bg-warn/5 px-3 py-2 text-base text-warn">
          ما قدرنا نحدّث المكتب — هاد آخر شي شفناه. بنجرّب كمان شوي.
        </p>
      ) : null}

      <OfficeWall />

      <ul aria-label="شو صاير" className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        <Counter label="شغّالين" n={view.counters.working} tone="ok" />
        <Counter label="ناطرين" n={view.counters.waiting} tone="warn" />
        <Counter label="مقطوعين" n={view.counters.cut} tone="danger" />
      </ul>

      {decisions}

      {world?.systems.length ? (
        <section className="space-y-2" aria-label="وين كل واحد هلق" data-tour="world">
          <h2 className="px-1.5 font-display text-xl font-extrabold">وين كل واحد هلق</h2>
          <World3D initial={world} live={live} {...(canEdit ? { onRoom: (k: string) => setLogoFor(k) } : {})} onDesk={(k) => setOpen(view.rooms.flatMap((r) => r.desks).find((d) => d.key === k) ?? null)} />
        </section>
      ) : null}

      {view.total === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-border bg-surface-1 p-4">
          <h3 className="font-display text-lg font-extrabold text-fg">المكتب فاضي</h3>
          <p className="text-base text-fg-muted">ما في حدا بدليل الفريق لسا. ضيف أول مكتب: وكيل بيفكّر، أو منفّذ، أو موظف.</p>
          {canEdit ? (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-5" aria-hidden /> مكتب جديد
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            {view.big ? <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على مكتب…" aria-label="دوّر على مكتب" className="flex-1" /> : <span className="flex-1" />}
            {canEdit && view.total > 1 ? (
              <Button variant="secondary" size="md" aria-label="رتّب المكاتب" onClick={() => setOrdering(true)}>
                <ArrowDownUp className="size-5" aria-hidden />
              </Button>
            ) : null}
            {canEdit ? (
              <Button variant="secondary" size="md" onClick={() => setAdding(true)}>
                <Plus className="size-5" aria-hidden /> مكتب جديد
              </Button>
            ) : null}
          </div>

          {matches ? (
            matches.length ? (
              <OfficeRoom name="نتيجة البحث" count={matches.length} columns={2}>
                {matches.map(deskEl)}
              </OfficeRoom>
            ) : (
              <p className="rounded-2xl border border-border bg-surface-1 p-4 text-base text-fg-muted">ما لقيت مكتب بهالاسم.</p>
            )
          ) : (
            view.rooms.map((r) =>
              isFolded(r) ? (
                <Tap key={r.key} aria-expanded={false} onClick={() => setFolded((f) => ({ ...f, [r.key]: false }))} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border bg-surface-1 px-4 text-start text-base font-bold">
                  <span>
                    {r.name} <span className="font-normal text-fg-muted">· {r.desks.length}</span>
                  </span>
                  <ChevronDown className="size-5 text-fg-muted" aria-hidden />
                </Tap>
              ) : (
                <div key={r.key} className="space-y-1">
                  {view.big ? (
                    <Tap aria-expanded onClick={() => setFolded((f) => ({ ...f, [r.key]: true }))} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-info">
                      اطوِ «{r.name}» <ChevronDown className="size-4 rotate-180" aria-hidden />
                    </Tap>
                  ) : null}
                  <OfficeRoom name={r.name} count={r.desks.length} columns={r.columns}>
                    {r.desks.map(deskEl)}
                  </OfficeRoom>
                </div>
              ),
            )
          )}
        </>
      )}

      <p className="text-sm text-fg-muted">
        الشغل الجاري والمستني تحت.{" "}
        <Link href="/tasks/day" className="inline-flex min-h-11 items-center font-semibold text-info hover:underline">
          جدول اليوم
        </Link>
      </p>

      {logoFor ? <LogoPicker kind="system" keyOf={logoFor} current={world?.systems.find((s) => s.key === logoFor)?.logoUrl ?? null} onClose={() => setLogoFor(null)} /> : null}
      <DeskSheet desk={open} onClose={() => setOpen(null)} canEdit={canEdit} />
      {canEdit ? <DeskOrderSheet open={ordering} onClose={() => setOrdering(false)} view={view} /> : null}
      <NewDeskSheet open={adding} onClose={() => setAdding(false)} takenKeys={taken} />
    </div>
  );
}
