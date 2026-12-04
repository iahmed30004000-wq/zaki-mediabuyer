"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Segmented } from "@/components/ui/segmented";
import { Tap } from "@/components/ui/tap";
import { FILTERS, applyFilter, defaultFilter, groupSystems, linkedLine, type Filter } from "@/core/connections-list";
import type { ConnectionsView } from "@/server/connections";
import { cn } from "@/lib/utils";
import { safeFetch } from "@/lib/call";
import { SystemRow } from "./connections-panel-system";

export { OmsBeatLine } from "./connections-panel-beat";

/** Extra panels a system carries inside its «خيارات إضافية» (the Claude runner's status, the Workspace people and columns): the page hands them in by the system's key. */
export type SystemExtras = Record<string, { label: string; node: ReactNode }>;

export interface ConnectionsListProps {
  view: ConnectionsView;
  filter: Filter;
  onFilter: (f: Filter) => void;
  open: ReadonlySet<string>;
  onToggle: (key: string) => void;
  optionalOpen: boolean;
  onOptional: () => void;
  onChanged: () => Promise<void>;
  extras?: SystemExtras;
}

/** The page itself, drawn from the data and the choices (no fetching): the line, the filters, «أساسي», and «اختياري» folded. */
export function ConnectionsList({ view, filter, onFilter, open, onToggle, optionalOpen, onOptional, onChanged, extras = {} }: ConnectionsListProps) {
  const groups = groupSystems(view.rows);
  const essential = applyFilter(groups.essential, filter, open);
  const optional = applyFilter(groups.optional, filter, open);
  const row = (r: (typeof essential)[number]) => <SystemRow key={r.key} row={r} masterKey={view.masterKey} open={open.has(r.key)} onToggle={() => onToggle(r.key)} onChanged={onChanged} extra={extras[r.key]} />;
  return (
    <div className="space-y-4">
      {!view.masterKey ? (
        <Panel className="space-y-1 border-warn/40">
          <p className="text-base font-semibold text-warn">مفتاح التشفير ناقص</p>
          <p className="text-sm leading-6 text-fg-muted">
            بدّك تحط مفتاح تشفير الأسرار بإعدادات الخادم مرة وحدة (32 بايت base64 أو 64 خانة hex) وتعيد التشغيل. لحد هيك الأسرار ما بتنحفظ من الموقع، والعناوين والمعرّفات بتنحفظ عادي، ومفاتيح Coolify بتضل شغّالة.
          </p>
        </Panel>
      ) : null}
      <div className="space-y-2">
        <p data-tour="linked-count" className="text-lg font-extrabold text-fg">
          {linkedLine(view.rows)}
        </p>
        <div data-tour="filter">
          <Segmented value={filter} onChange={onFilter} options={FILTERS} label="أي أنظمة بدك تشوف" />
        </div>
      </div>
      <section aria-labelledby="group-essential" className="space-y-3" data-tour="essential">
        <h2 id="group-essential" className="text-base font-bold text-fg">
          أساسي
        </h2>
        {essential.length ? essential.map(row) : <p className="text-base text-fg-muted">ما في شي هون بهالفلتر.</p>}
      </section>
      {optional.length ? (
        <section aria-labelledby="group-optional" className="space-y-3" data-tour="optional">
          <h2 id="group-optional" className="text-base font-bold text-fg">
            <Tap grow aria-expanded={optionalOpen} onClick={onOptional} className="flex min-h-11 w-full items-center gap-2 text-start">
              <span className="flex-1">اختياري ({optional.length})</span>
              <ChevronDown className={cn("size-5 shrink-0 text-fg-muted transition-transform", optionalOpen && "rotate-180")} aria-hidden />
            </Tap>
          </h2>
          {optionalOpen ? optional.map(row) : null}
        </section>
      ) : null}
      <p className="text-sm text-fg-muted">اكتب المفتاح مرة وحدة وما بيرجع يظهر. إذا ما كتبت شي هون، بيضل شغّال اللي بإعدادات الخادم.</p>
    </div>
  );
}

/**
 * «الربط»: one line («9 من 19 مربوطين»), three filters, and the systems as ONE collapsed row each — «أساسي» first, «اختياري» folded under it, the missing ones first in each. Tap a row and only the boxes it needs
 * open; one «احفظ» per system. A key is typed or uploaded once and never comes back. Nothing about how a value is saved, sealed or tested changed: the calls are the ones this page always made. Owner only.
 */
export function ConnectionsPanel({ extras = {} }: { extras?: SystemExtras }) {
  const [view, setView] = useState<ConnectionsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [optionalOpen, setOptionalOpen] = useState(false);
  const hashDone = useRef(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/connections", { cache: "no-store" });
    if (!r.ok) {
      setFailed(true);
      return;
    }
    setFailed(false);
    const next = (await r.json()) as ConnectionsView;
    setView(next);
    // the first answer picks the filter («ناقص» when something is missing); later answers never move it under the owner's finger
    setFilter((f) => f ?? defaultFilter(next.rows));
  }, []);

  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  // a link from elsewhere (#row-firebase) opens that system, whichever group it is in
  useEffect(() => {
    if (!view || hashDone.current || typeof window === "undefined") return;
    hashDone.current = true; // only the first answer: a later reload must not reopen what the owner closed
    const key = /^#row-(.+)$/.exec(window.location.hash)?.[1];
    if (!key || !view.rows.some((r) => r.key === key)) return;
    setFilter("all");
    setOpen((o) => new Set(o).add(key));
    setOptionalOpen(true);
    window.setTimeout(() => document.getElementById(`row-${key}`)?.scrollIntoView({ block: "start" }), 50);
  }, [view]);

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب سطور الربط — حدّث الصفحة.</p>;
  if (!view || !filter) return <p className="text-sm text-fg-muted">…</p>;

  const toggle = (key: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  return <ConnectionsList view={view} filter={filter} onFilter={setFilter} open={open} onToggle={toggle} optionalOpen={optionalOpen} onOptional={() => setOptionalOpen((o) => !o)} onChanged={load} extras={extras} />;
}
