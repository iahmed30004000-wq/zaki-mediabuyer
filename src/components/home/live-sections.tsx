"use client";

import Link from "next/link";
import { Character } from "@/components/ui/character";
import { JobNumber } from "@/components/ui/job-number";
import { LightStrip } from "@/components/ui/light-strip";
import { SectionTitle } from "@/components/ui/section-title";
import { StateWord } from "@/components/ui/state-word";
import { useLive } from "@/components/tasks/live";
import { useOffice } from "@/components/tasks/office";
import type { DeskView } from "@/core/office";

/**
 * «شغّالة هلق» (docs/rebuild-v6/02-screens.md §2, section 2): a card for every run that is going right now — its number and name, its light strip (a lamp for every step, as the run stored them)
 * and the sentence under it. It follows the live answer by itself (every 5 seconds while a run is going), so the home never has to be reloaded. With nothing going it draws nothing.
 */
export function RunningNow() {
  const { data } = useLive();
  const going = (data?.runs ?? []).filter((r) => r.status === "running");
  if (!going.length) return null;
  return (
    <section className="space-y-3" data-tour="running" aria-label="شغّالة هلق">
      <SectionTitle href="/tasks" linkLabel="كل المهام">
        شغّالة هلق
      </SectionTitle>
      <div className="space-y-3">
        {going.map((r) => (
          <Link key={r.id} href={`/tasks/${encodeURIComponent(r.jobKey)}/runs/${encodeURIComponent(r.id)}`} className="block space-y-3 rounded-2xl border border-border bg-surface-1 p-4 hover:bg-surface-2" data-state="run">
            <span className="flex items-center gap-3">
              <JobNumber n={r.jobNumber} />
              <b className="min-w-0 flex-1 text-base font-extrabold leading-6 text-fg">{r.jobName}</b>
              <StateWord state="run" />
            </span>
            {r.steps.length ? <LightStrip steps={r.steps.map((s) => ({ id: s.id, label: s.label, lamp: s.lamp, ...(s.inferred ? { inferred: true } : {}), ...(s.unconfirmed ? { unconfirmed: true } : {}) }))} label={r.sentence} /> : null}
            <span className="block text-base text-fg">{r.sentence}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** What a desk says in one word on the home strip. */
const WORD: Record<string, string> = { working: "شغّال", waiting: "ناطر", cut: "مقطوع", ready: "جاهز", off: "موقوف" };

/**
 * «مين شغّال» (section 3), a short strip of THE OFFICE (LEGO · L5): a small character with his lamp and a word («شغّال» · «ناطر» · «مقطوع» · «جاهز» · «موقوف»), the ones that have something going on first, at most eight
 * and then «+N». A tap opens the whole office. It is what the site saw, never a guess; with nobody in the directory it draws nothing. Four to a row on a phone, no sideways scroll.
 */
export function WhoWorks() {
  const { data } = useOffice();
  if (!data || data.total === 0) return null;
  const rank = (d: DeskView) => (d.state === "waiting" ? 0 : d.state === "working" ? 1 : d.cut ? 2 : d.inactive ? 4 : 3);
  const all = data.rooms.flatMap((r) => r.desks).sort((a, b) => rank(a) - rank(b));
  const shown = all.slice(0, 8);
  return (
    <section className="space-y-3" data-tour="agents" aria-label="مين شغّال">
      <SectionTitle href="/tasks" linkLabel="المكتب كله" hint="بيتحدّث لحاله">
        مين شغّال
      </SectionTitle>
      <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0">
        {shown.map((d) => (
          <li key={d.key}>
            <Link href="/tasks" aria-label={`${d.name}: ${d.line}`} className="flex min-h-[4.5rem] flex-col items-center gap-0.5 rounded-xl border border-border bg-surface-1 px-1 py-2 text-center">
              <Character kind={d.kind} tone={d.tone} state={d.inactive ? "off" : d.state} size={36} />
              <span className="w-full truncate text-sm font-bold text-fg">{d.name}</span>
              <span className="text-sm text-fg-muted">{WORD[d.state] ?? ""}</span>
            </Link>
          </li>
        ))}
      </ul>
      {all.length > shown.length ? (
        <Link href="/tasks" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
          و{all.length - shown.length} كمان — افتح المكتب
        </Link>
      ) : null}
    </section>
  );
}
