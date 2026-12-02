import { Panel } from "@/components/mb/section";
import { Pill } from "@/components/ui/pill";
import { MODE_AR } from "@/core/job-mode";
import type { InvJob, InvStep } from "@/core/job-inventory";

const HOW: Record<InvStep["how"], string> = { site_read: "قراءة بينفّذها الموقع", site_write: "كتابة بينفّذها الموقع بعد موافقتك", site_old: "خطوة قديمة بينفّذها الموقع", queue: "بتروح لوكيل أو شخص", approval: "بتوقف لموافقتك", display_only: "معروضة بس — الموقع ما بينفّذها" };

/**
 * «مين بينفّذ كل خطوة»: every job and, for each step, who carries it out and whether the site does it itself or only shows it — and what is missing for the site to do it. The same plan a real run uses; it changes nothing.
 */
export function InventoryPanel({ jobs }: { jobs: InvJob[] }) {
  if (!jobs.length) return <Panel>ما في مهام.</Panel>;
  const site = jobs.filter((j) => j.executes === "site").length;
  const mixed = jobs.filter((j) => j.executes === "mixed").length;
  return (
    <div className="space-y-3">
      <Panel className="space-y-1">
        <p className="text-base font-bold text-fg">مين بينفّذ كل خطوة</p>
        <p className="text-sm text-fg-muted">
          {jobs.length} مهمة: {site} بينفّذها الموقع كلها · {mixed} مختلطة · {jobs.length - site - mixed} للوكيل أو بلا خطوات. «ناقص» يعني شي بيمنع الموقع ينفّذ الخطوة (مفتاح أو صلاحية).
        </p>
      </Panel>
      {jobs.map((j) => (
        <Panel key={j.key} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <b className="min-w-0 flex-1 basis-56 text-base text-fg">{j.number ? `${j.number}. ` : ""}{j.name}</b>
            <Pill tone={j.mode === "executor" ? "info" : "neutral"}>{MODE_AR[j.mode]}</Pill>
            {j.enabled ? null : <Pill>مطفية</Pill>}
          </div>
          <p className="text-sm text-fg-muted">{j.line}</p>
          {j.steps.length ? (
            <ul className="space-y-1.5">
              {j.steps.map((s) => (
                <li key={s.id} className="text-sm leading-6 text-fg">
                  <span className="font-semibold">{s.doerName}</span> — {s.label}
                  <span className="block text-fg-muted">
                    {HOW[s.how]}
                    {s.missing ? ` · ناقص: ${s.missing}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      ))}
    </div>
  );
}
