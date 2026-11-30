"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { topicOf, WEEK_ORDER, WEEKDAY_AR, weekdayOfKey, type Week } from "@/core/week";
import { safeFetch } from "@/lib/call";
import { cn } from "@/lib/utils";

type Mode = "off" | "add" | "instead";

/** «الأيام»: the week from Saturday, today marked. Each day says what it adds to the task (or puts in its place); a day that is off does not run. */
export function WeekStrip({ jobKey, week, today, canEdit }: { jobKey: string; week: Week | null; today: string; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const todayDay = weekdayOfKey(today);
  const [picked, setPicked] = useState(todayDay);
  const [edit, setEdit] = useState<{ day: number; mode: Mode; text: string; steps: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const entry = week?.days[String(picked) as keyof Week["days"]];
  const runs = (d: number) => !week || !!week.days[String(d) as keyof Week["days"]];
  const topicToday = topicOf(week, today);

  const open = () =>
    setEdit({ day: picked, mode: !runs(picked) ? "off" : entry?.instead ? "instead" : "add", text: entry?.text ?? "", steps: (entry?.steps ?? []).join("\n") });

  async function save(next: Week | null) {
    setBusy(true);
    try {
      const r = await safeFetch(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ week: next }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      toast("انحفظت الأيام", "success");
      setEdit(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!edit) return;
    // a task with no days yet starts with every day running as it is
    const days: Record<string, { text?: string; steps?: string[]; instead?: boolean }> = week ? { ...week.days } : Object.fromEntries(WEEK_ORDER.map((d) => [String(d), {}]));
    const steps = edit.steps.split("\n").map((s) => s.trim()).filter(Boolean);
    if (edit.mode === "off") delete days[String(edit.day)];
    else days[String(edit.day)] = { ...(edit.text.trim() ? { text: edit.text.trim() } : {}), ...(steps.length ? { steps } : {}), ...(edit.mode === "instead" && steps.length ? { instead: true } : {}) };
    if (!Object.keys(days).length) return toast("خلّي يوم واحد على الأقل", "error");
    void save({ ...(week?.topics ? { topics: week.topics } : {}), days: days as Week["days"] });
  }

  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-bold text-fg">الأيام</p>
        {topicToday ? <Pill tone="info">{`موضوع اليوم: ${topicToday}`}</Pill> : null}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="أيام الأسبوع">
        {WEEK_ORDER.map((d) => (
          <Button
            key={d}
            variant="ghost"
            size="sm"
            aria-pressed={picked === d}
            onClick={() => {
              setPicked(d);
              setEdit(null);
            }}
            className="h-auto min-h-11 px-0 no-underline"
          >
            <Chip className={cn("h-10 px-3 text-sm", picked === d && "border-accent bg-accent text-accent-fg", d === todayDay && "ring-2 ring-accent", !runs(d) && "opacity-50")}>
              {WEEKDAY_AR[d]}
              {d === todayDay ? " · اليوم" : ""}
            </Chip>
          </Button>
        ))}
      </div>

      {edit ? (
        <div className="space-y-3">
          <Field label={`يوم ${WEEKDAY_AR[edit.day]}`}>
            <Select value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value as Mode })}>
              <option value="add">بتشتغل، وهاد زيادة على خطواتها</option>
              <option value="instead">بتشتغل، وهاي الخطوات بدل خطواتها</option>
              <option value="off">ما بتشتغل هاليوم</option>
            </Select>
          </Field>
          {edit.mode === "off" ? null : (
            <>
              <Field label="نص اليوم">
                <Textarea rows={3} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} maxLength={1200} />
              </Field>
              <Field label="خطوات اليوم" hint="كل خطوة بسطر">
                <Textarea rows={4} value={edit.steps} onChange={(e) => setEdit({ ...edit, steps: e.target.value })} />
              </Field>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={apply}>
              احفظ اليوم
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEdit(null)}>
              ارجع
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {!week ? <p className="text-sm text-fg-muted">هالمهمة نفسها كل يوم. اختار يوم وعدّله إذا بيختلف.</p> : !runs(picked) ? <p className="text-base text-fg-muted">ما بتشتغل يوم {WEEKDAY_AR[picked]}.</p> : null}
          {entry?.text ? <p className="whitespace-pre-line break-words text-base text-fg">{entry.text}</p> : null}
          {entry?.steps?.length ? (
            <>
              <p className="text-sm text-fg-muted">{entry.instead ? "خطوات اليوم (بدل خطوات المهمة):" : "زيادة اليوم:"}</p>
              <ol className="m-0 list-inside list-decimal space-y-1 p-0">
                {entry.steps.map((s, i) => (
                  <li key={i} className="break-words text-base text-fg">
                    {s}
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {week && entry && !entry.text && !entry.steps?.length ? <p className="text-base text-fg-muted">بتشتغل بخطواتها العادية.</p> : null}
          {canEdit ? (
            <Button size="sm" variant="secondary" onClick={open}>
              عدّل هاليوم
            </Button>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
