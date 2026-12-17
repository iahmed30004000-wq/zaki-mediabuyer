"use client";

import { Num } from "@/components/mb/num";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { GROUP_VERDICT_AR, type GroupView } from "@/core/ad-groups";
import { compareGroups } from "@/core/group-compare";
import { CompareChart } from "@/components/ads/groups/compare-chart";

const shortName = (g: GroupView) => `${g.name.product ?? ""} ${g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName}`.trim();

/**
 * «قارن» (D364): two or three ad groups, one block per number with a line for every group (its name and its value), and «الأحسن» on the better one where it can be judged. Reads what the cards already hold: no request, nothing is written.
 * Lines (not columns) so each value has its group's name beside it and nothing is wider than a phone.
 */
export function CompareGroupsDialog({ groups, onClose }: { groups: readonly GroupView[]; onClose: () => void }) {
  return (
    <Modal open title="مقارنة المجموعات" onClose={onClose}>
      <CompareBody groups={groups} chart />
    </Modal>
  );
}

/** the comparison itself (the dialog's inside) */
export function CompareBody({ groups, chart = false }: { groups: readonly GroupView[]; /** draw the groups' days too (the dialog does; the pure body is also tested without it) */ chart?: boolean }) {
  const rows = compareGroups(groups);
  return (
    <div className="space-y-4">
      <ul className="space-y-1 text-base">
        {groups.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words font-bold text-fg">{shortName(g)}</span>
            <Pill tone={g.running ? "ok" : "neutral"}>{g.running ? "شغّالة" : "موقوفة"}</Pill>
            {g.verdict ? <Pill tone={g.verdict === "success" ? "ok" : "danger"}>{GROUP_VERDICT_AR[g.verdict]}</Pill> : null}
          </li>
        ))}
      </ul>
      {chart ? <CompareChart key={groups.map((g) => g.id).join(",")} ids={groups.map((g) => g.id)} names={groups.map(shortName)} /> : null}
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.key} className="space-y-1 rounded-lg bg-surface-2 p-3">
            <p className="text-sm font-semibold text-fg-muted">{r.label}</p>
            <ul className="space-y-1">
              {r.values.map((v, i) => (
                <li key={groups[i]!.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words text-base text-fg-muted">{shortName(groups[i]!)}</span>
                  <span className="inline-flex items-center gap-2">
                    {r.best === i ? <span className="text-sm font-semibold text-ok">الأحسن</span> : null}
                    <Num value={v} unit={r.unit} mid {...(r.term ? { term: r.term } : {})} {...(r.best === i ? { tone: "ok" as const } : {})} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-sm text-fg-muted">الأحسن بس لما أكتر من مجموعة عندها الرقم، وبالرقم لحاله: مجموعة بتصرف أكتر ممكن تربح بالطلبات وهي أقل كفاءة، فشوف التكلفة والربح مع بعض. الميزانية والصرف والنقرات مش حكم، بس أرقام.</p>
    </div>
  );
}
