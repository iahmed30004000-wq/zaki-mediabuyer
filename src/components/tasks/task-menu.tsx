"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Clock, Copy, Ellipsis, History, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { ammanInstant, ammanKey } from "@/core/dates";
import { splitInstant } from "@/core/job-draft";
import { defaultWhen, toCron, whenWords, type When } from "@/core/job-draft";
import { callJson } from "@/lib/call";
import { EventFields, WhenFields } from "./new-job";
import { validateEvent, type EventSpec } from "@/core/triggers";
import { VersionsSheet } from "./versions-sheet";

type Mode = "daily" | "weekly" | "hourly" | "manual" | "event" | "once";
interface Answer {
  ok?: boolean;
  demo?: boolean;
  workflow?: { key: string };
}

/**
 * THE MENU OF A TASK (docs/lego/SPEC.md · L2): rename · change the time · pause · copy · the versions · delete for good. The owner's only. «غيّر الوقت» changes the start piece: every day, on days, every few
 * hours, or only when the owner presses it. Deleting is a confirm sheet that says what goes (the task, its versions, its runs) and offers archiving — which keeps everything — instead; a task that is
 * running right now is not deleted (the site says so). Every change goes through the same PATCH the rest of the page uses.
 */
export function TaskMenu({ jobKey, name, enabled, demo = false }: { jobKey: string; name: string; enabled: boolean; demo?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [sheet, setSheet] = useState<"rename" | "time" | "delete" | null>(null);
  const [versions, setVersions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState(name);
  const url = `/api/workflow/${encodeURIComponent(jobKey)}`;
  const run = async (f: () => Promise<{ ok: boolean; error?: string | null; data?: Answer | null }>, done: string, after?: () => void) => {
    setBusy(true);
    try {
      const r = await f();
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      toast(done, "success");
      setSheet(null);
      after ? after() : router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton aria-label="المزيد" title="المزيد">
            <Ellipsis className="size-5" aria-hidden />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => { setNewName(name); setSheet("rename"); }}>
            <Pencil className="size-4" aria-hidden /> غيّر الاسم
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setSheet("time")}>
            <Clock className="size-4" aria-hidden /> غيّر الوقت
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run(() => callJson<Answer>(url, { method: "PATCH", body: { enabled: !enabled } }), enabled ? "انطفت المهمة" : "اشتغلت المهمة")}>
            {enabled ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />} {enabled ? "أوقفها مؤقتاً" : "شغّلها"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run(() => callJson<Answer>("/api/workflow", { method: "POST", body: { name: `${name} (نسخة)`.slice(0, 120), copy_of: jobKey } }), "انعملت نسخة")}>
            <Copy className="size-4" aria-hidden /> انسخها
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setVersions(true)}>
            <History className="size-4" aria-hidden /> النسخ السابقة
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSheet("delete")} className="text-danger">
            <Trash2 className="size-4" aria-hidden /> احذفها
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Sheet open={sheet === "rename"} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>غيّر الاسم</SheetTitle>
            <SheetDescription className="sr-only">اسم المهمة</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <Input value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} aria-label="اسم المهمة" />
          </SheetBody>
          <SheetFooter className="justify-stretch">
            <Button block loading={busy} disabled={!newName.trim() || newName.trim() === name} onClick={() => void run(() => callJson<Answer>(url, { method: "PATCH", body: { name: newName.trim() } }), "اتغيّر الاسم")}>
              احفظ
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ChangeTimeSheet jobKey={jobKey} open={sheet === "time"} onClose={() => setSheet(null)} />

      <Sheet open={sheet === "delete"} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>تحذف «{name}»؟</SheetTitle>
            <SheetDescription>بتنحذف نهائياً هي وكل نسخ خطواتها وتشغيلاتها، وما بترجع. بتتسجّل بالسجل. ما بتنحذف وهي شغّالة.</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <p className="text-base text-fg-muted">لو بدك بس تخبّيها وتحافظ على كل شي، أرشفها بدل الحذف.</p>
          </SheetBody>
          <SheetFooter className="flex-col items-stretch">
            <Button variant="danger" block loading={busy} onClick={() => void run(() => callJson<Answer>(url, { method: "DELETE" }), "انحذفت المهمة", () => { router.push("/tasks/all"); router.refresh(); })}>
              <Trash2 className="size-5" aria-hidden /> احذفها نهائياً
            </Button>
            <Button variant="secondary" block loading={busy} onClick={() => void run(() => callJson<Answer>(url, { method: "PATCH", body: { archived: true } }), "انأرشفت المهمة", () => { router.push("/tasks/all"); router.refresh(); })}>
              <Archive className="size-5" aria-hidden /> أرشفها بدل الحذف
            </Button>
            <Button variant="ghost" block onClick={() => setSheet(null)}>
              لأ، خليها
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <VersionsSheet open={versions} onClose={() => setVersions(false)} workflowKey={jobKey} canEdit={false} demo={demo} onLoad={() => undefined} />
    </>
  );
}

/** «غيّر الوقت»: the start piece's words — every day · on days · every few hours · only when the owner presses it. Saves the clock and its words with the same PATCH the rest of the page uses. */
export function ChangeTimeSheet({ jobKey, open, onClose, current = null, onceAt = null }: { jobKey: string; open: boolean; onClose: () => void; /** the moment of a one-time job (ISO), when it is one */ onceAt?: string | null; /** the event the start piece holds now («لما …»), when it holds one */ current?: EventSpec | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  // v7 · 4-B: the time lands on another task of the same doer: told before it is saved, the owner presses «احفظ رغم هيك»
  const [warn, setWarn] = useState<string | null>(null);
  const onceWhen = (): When | null => {
    const s = onceAt ? splitInstant(onceAt) : null;
    return s ? { kind: "once", date: s.date, time: s.time } : null;
  };
  const [mode, setMode] = useState<Mode>(current ? "event" : onceWhen() ? "once" : "daily");
  const [ev, setEv] = useState<EventSpec>(current ?? { on: "task_ended" });
  const [today] = useState(() => ammanKey(new Date()));
  const [when, setWhen] = useState<When>(() => onceWhen() ?? defaultWhen("daily", new Date()));
  const pickMode = (m: Mode) => {
    setWarn(null);
    setMode(m);
    if (m !== "manual" && m !== "event") setWhen(defaultWhen(m === "daily" ? "daily" : m === "weekly" ? "weekly" : m === "once" ? "once" : "hourly", new Date(), when));
  };
  const save = async (overlapOk = false) => {
    const clock = mode === "manual" ? { schedule: null, scheduleText: "بكبسة مني", kind: "manual" } : { schedule: toCron(when, new Date()), scheduleText: whenWords(when), kind: "recurring" };
    // «لما …» is written on the start piece; leaving it for a clock takes it off
    // «مرة وحدة»: the day and the hour, as an instant on the Amman clock; every other way of changing the time takes the moment off
    const once = when.kind === "once" ? ammanInstant(when.date, when.time) : null;
    const body = mode === "event" ? { event: ev } : mode === "once" ? { kind: "once", schedule: null, runsAt: once?.toISOString() ?? null, scheduleText: whenWords(when), ...(current ? { event: null } : {}) } : { ...clock, runsAt: null, ...(current ? { event: null } : {}) };
    if (mode === "once" && (!once || once.getTime() <= Date.now())) return toast("هالموعد فات — اختار يوم وساعة جاية", "error");
    if (mode === "event") {
      const bad = validateEvent(ev);
      if (bad) return toast(bad, "error");
    } else if (mode !== "manual" && mode !== "once" && !clock.schedule) return toast("الوقت مش مضبوط — راجع الساعات", "error");
    setBusy(true);
    try {
      const r = await callJson<Answer & { overlap?: string[] }>(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body: overlapOk ? { ...body, overlapOk: true } : body });
      if (!r.ok && r.status === 409 && r.data?.overlap) return setWarn(r.error);
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      toast("اتغيّر الوقت", "success");
      setWarn(null);
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) { setWarn(null); onClose(); } }}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>غيّر الوقت</SheetTitle>
          <SheetDescription>الأوقات بتوقيت عمّان.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <Segmented<Mode>
            label="كل قديش"
            value={mode}
            onChange={pickMode}
            options={[
              { value: "daily", label: "كل يوم" },
              { value: "weekly", label: "أيام معيّنة" },
              { value: "hourly", label: "كل كم ساعة" },
              { value: "once", label: "مرة وحدة" },
              { value: "event", label: "لما يصير شي" },
              { value: "manual", label: "بكبسة مني" },
            ]}
          />
          {mode === "manual" ? <p className="text-base text-fg-muted">ما بتشتغل لحالها: بتشتغل لما تضغط «شغّلها هلق».</p> : mode === "event" ? <EventFields value={ev} onChange={(e) => { setWarn(null); setEv(e); }} /> : <WhenFields when={when} onChange={(w) => { setWarn(null); setWhen(w); }} today={today} />}
          {warn ? <p className="text-base font-semibold text-fg">{warn}</p> : null}
        </SheetBody>
        <SheetFooter className="justify-stretch">
          <Button block loading={busy} onClick={() => void save(!!warn)}>
            {warn ? "احفظ رغم هيك" : "احفظ الوقت"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
