"use client";

import { Num } from "@/components/mb/num";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { GROUP_VERDICT_AR, type GroupView } from "@/core/ad-groups";
import { compareGroups } from "@/core/group-compare";
import { cn } from "@/lib/utils";

const shortName = (g: GroupView) => `${g.name.product ?? ""} ${g.name.asNumber ? `AS${g.name.asNumber}` : g.rawName}`.trim();

/**
 * «قارن» (D364): two or three ad groups, one number per block with every group's value under its name, and «الأحسن» on the better one where it can be judged. Reads what the cards already hold: no request, nothing is written.
 * Stacked blocks (not a wide table) so it holds on a phone without moving sideways.
 */
export function CompareGroupsDialog({ groups, onClose }: { groups: readonly GroupView[]; onClose: () => void }) {
  return (
    <Modal open title="مقارنة المجموعات" onClose={onClose}>
      <CompareBody groups={groups} />
    </Modal>
  );
}

/** the comparison itself (the dialog's inside) */
export function CompareBody({ groups }: { groups: readonly GroupView[] }) {
  const rows = compareGroups(groups);
  return (
      <div className="space-y-4">
        <ul className="space-y-1 text-base">
          {groups.map((g, i) => (
            <li key={g.id} className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-surface-2 text-sm font-bold text-fg">{i + 1}</span>
              <span className="min-w-0 break-words font-bold text-fg">{shortName(g)}</span>
              <Pill tone={g.running ? "ok" : "neutral"}>{g.running ? "شغّالة" : "موقوفة"}</Pill>
              {g.verdict ? <Pill tone={g.verdict === "success" ? "ok" : "danger"}>{GROUP_VERDICT_AR[g.verdict]}</Pill> : null}
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.key} className="space-y-1 rounded-lg bg-surface-2 p-3">
              <p className="text-sm font-semibold text-fg-muted">{r.label}</p>
              <div className={cn("grid gap-2", groups.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
                {r.values.map((v, i) => (
                  <div key={groups[i]!.id} className="min-w-0 space-y-0.5">
                    <p className="text-sm text-fg-muted">{i + 1}</p>
                    <p className={cn("text-lg font-bold", r.best === i ? "text-ok" : "text-fg")}>
                      <Num value={v} unit={r.unit} {...(r.term ? { term: r.term } : {})} />
                    </p>
                    {r.best === i ? <p className="text-sm font-semibold text-ok">الأحسن</p> : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-sm text-fg-muted">الأحسن بس لما أكتر من مجموعة عندها الرقم. الميزانية والصرف والنقرات مش حكم، بس أرقام.</p>
      </div>
  );
}
