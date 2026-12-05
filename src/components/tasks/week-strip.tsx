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
import { dayFlow, topicOf, WEEK_ORDER, WEEKDAY_AR, weekdayOfKey, type Week } from "@/core/week";
import { safeFetch } from "@/lib/call";
import { cn } from "@/lib/utils";

type Mode = "off" | "add" | "instead";

/** «الأيام»: the week from Saturday, today marked. Under the picked day: its line and its whole flow of work; a day that is off does not run. */
export function WeekStrip({ jobKey, week, today, canEdit, steps: base, bare = false }: { jobKey: string; week: Week | null; today: string; canEdit: boolean; /** the task's own steps, in order */ steps: string[]; /** D212: inside a fold that already carries the title «الأيام» and the frame */ bare?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const todayDay = weekdayOfKey(today);
  const [picked, setPicked] = useState(todayDay);
  const [edit, setEdit] = useState<{ day: number; mode: Mode; text: string; steps: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const entry = week?.days[String(picked) as keyof Week["days"]];
  const runs = (d: number) => !week || !!week.days[String(d) as keyof Week["days"]];
  const topicToday = topicOf(week, today);
  const flow = dayFlow(base, week, picked);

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

  const Wrap = bare ? "div" : Panel;
  return (
    <Wrap className="space-y-3">
      {bare ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-bold text-fg">الأيام</p>
          {topicToday ? <Pill tone="info">{`موضوع اليوم: ${topicToday}`}</Pill> : null}
        </div>
      )}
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
          {flow.length ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-sm font-semibold text-fg-muted">{`خط سير يوم ${WEEKDAY_AR[picked]}`}</p>
              <ol className="m-0 list-none p-0">
                {flow.map((s, i) => (
                  <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
                    {/* the line that joins one step to the next */}
                    {i < flow.length - 1 ? <span aria-hidden className="absolute bottom-0 start-4 top-8 w-px bg-border" /> : null}
                    <span dir="ltr" className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold tabular-nums", s.ofDay ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface-2 text-fg")}>
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 pt-1">
                      <span className="block break-words text-base text-fg">{s.title}</span>
                      {s.time || s.ofDay ? (
                        <span className="mt-1 flex flex-wrap gap-2">
                          {s.time ? <Pill tone="neutral">{s.time}</Pill> : null}
                          {s.ofDay ? <Pill tone="info">خاصة بهاليوم</Pill> : null}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : runs(picked) ? (
            <p className="text-base text-fg-muted">ما في خطوات مكتوبة لهالمهمة.</p>
          ) : null}
          {canEdit ? (
            <Button size="sm" variant="secondary" onClick={open}>
              عدّل هاليوم
            </Button>
          ) : null}
        </div>
      )}
    </Wrap>
  );
}
