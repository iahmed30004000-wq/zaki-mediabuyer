"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { agoWords } from "@/core/bell";
import { groupRows, topicRows, type TopicBook } from "@/core/telegram-topics";
import { callJson } from "@/lib/call";

export interface TopicsPanelProps {
  book: TopicBook;
  /** the last thing told to each topic (a topic key → how it went and when, ISO) */
  last: Record<string, { status: string; at: string; error?: string }>;
  /** the page's clock (ISO), so the «قبل كم» is the same on the server and the screen */
  nowIso: string;
  demo: boolean;
}

/** The screen keeps the numbers as the owner types them (text); the checks are the site's, on save. */
interface Draft {
  chats: Record<string, string>;
  threads: Record<string, string>;
  groups: TopicBook["groups"];
  topics: TopicBook["topics"];
}

const draftOf = (b: TopicBook): Draft => ({ chats: { ...b.chats }, threads: Object.fromEntries(Object.entries(b.threads).map(([k, v]) => [k, String(v)])), groups: b.groups, topics: b.topics });

/** What the rows say while he types: a number that is not written yet is «ناقص», whatever else is on the screen. */
const bookOf = (d: Draft): TopicBook => ({
  since: null,
  chats: Object.fromEntries(Object.entries(d.chats).filter(([, v]) => v.trim())),
  threads: Object.fromEntries(Object.entries(d.threads).filter(([, v]) => /^\d{1,10}$/.test(v.trim())).map(([k, v]) => [k, Number(v.trim())])),
  groups: d.groups,
  topics: d.topics,
});

const LAST_WORD: Record<string, { tone: "ok" | "warn" | "danger" | "neutral"; text: string }> = {
  sent: { tone: "ok", text: "آخر رسالة انبعتت" },
  failed: { tone: "warn", text: "آخر رسالة ما وصلت — بنعيد" },
  gave_up: { tone: "danger", text: "آخر رسالة ما قدرنا نبعتها" },
  missing: { tone: "warn", text: "في رسالة انحبست لأنه ناقص" },
  private: { tone: "neutral", text: "رسالة ما انبعتت (فيها بيانات خاصة)" },
};

/**
 * «تيليجرام: وين بتروح كل رسالة» (T9 · D168): each group's number and each topic's number — the only place they are written. Nothing leaves from this screen. A topic without both numbers is «ناقص»: the messages that are for it wait
 * for the numbers and go nowhere else. The pasted lines are the same ones the file tool reads.
 */
export function TelegramTopicsPanel({ book, last, nowIso, demo }: TopicsPanelProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [d, setD] = useState<Draft>(() => draftOf(book));
  const [busy, setBusy] = useState<"save" | "paste" | null>(null);
  const [paste, setPaste] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [newGroup, setNewGroup] = useState("");
  const [newTopic, setNewTopic] = useState({ name: "", group: "management" });
  const live = useMemo(() => bookOf(d), [d]);
  const groups = useMemo(() => groupRows(live), [live]);
  const topics = useMemo(() => topicRows(live), [live]);
  const now = Date.parse(nowIso);

  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const nextKey = (prefix: "g" | "t", used: string[]) => {
    for (let n = 1; n < 1000; n++) if (!used.includes(`${prefix}${n}`)) return `${prefix}${n}`;
    return `${prefix}999`;
  };

  async function save() {
    setBusy("save");
    const r = await callJson("/api/telegram/topics", { method: "PUT", body: { book: { chats: d.chats, threads: d.threads, groups: d.groups, topics: d.topics } } });
    setBusy(null);
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast("انحفظت التوبيكات — ما انبعت شي", "success");
    router.refresh();
  }

  async function pasteIn() {
    setBusy("paste");
    const r = await callJson<{ book: TopicBook; notes: string[]; added: { numbers: number } }>("/api/telegram/topics", { method: "POST", body: { text: paste } });
    setBusy(null);
    if (!r.ok || !r.data) return toast(r.error ?? "صار خطأ", "error");
    setD(draftOf(r.data.book));
    setNotes(r.data.notes);
    toast(r.data.added.numbers ? `انحطّ ${r.data.added.numbers} رقم بالجدول — اضغط احفظ` : "ما لقيت أرقام بالنص", r.data.added.numbers ? "success" : "info");
    setPaste("");
  }

  function addGroup() {
    const name = newGroup.trim();
    if (!name) return;
    set({ groups: [...d.groups, { key: nextKey("g", d.groups.map((g) => g.key)), name }] });
    setNewGroup("");
  }

  function addTopic() {
    const name = newTopic.name.trim();
    if (!name) return;
    set({ topics: [...d.topics, { key: nextKey("t", d.topics.map((t) => t.key)), name, group: newTopic.group }] });
    setNewTopic({ ...newTopic, name: "" });
  }

  const ready = topics.filter((t) => t.gap === null).length;
  return (
    <div className="space-y-3" data-tour="telegram-topics">
      <p className="text-sm leading-6 text-fg-muted">
        كل نوع رسالة بيروح للتوبيك اللي اسمه نفس نوعه: المشاكل للمشاكل، التقارير لـ«تقارير وأداء»، والقرارات لـ«الموافقات» (بإشعار ورابط، والقرار نفسه من الموقع بس). اكتب رقم كل جروب مرة وحدة، ورقم كل توبيك. توبيك ناقص رقمه ما بينبعتله شي، وما بنرمي على جروب غلط.
        هالشاشة بس بتحفظ الأرقام، وما بتبعت ولا رسالة.
      </p>
      <p className="text-sm font-semibold text-fg">{ready} من {topics.length} توبيك جاهز</p>

      {groups.map((g) => (
        <Panel key={g.key} className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <p className="min-w-0 flex-1 text-base font-bold text-fg">{g.name}</p>
            <Field label="رقم الجروب" hint="رقم سالب، بيبدأ بإشارة -" className="w-full sm:w-72">
              <Input dir="ltr" inputMode="numeric" autoComplete="off" value={d.chats[g.key] ?? ""} placeholder="-100…" disabled={demo} onChange={(e) => set({ chats: { ...d.chats, [g.key]: e.target.value } })} />
            </Field>
          </div>
          <ul className="divide-y divide-border">
            {topics.filter((t) => t.group === g.key).map((t) => {
              const l = last[t.key];
              const w = l ? LAST_WORD[l.status] : undefined;
              return (
                <li key={t.key} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-fg">{t.name}</p>
                    <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                      {t.gap === null ? <Pill tone="ok">جاهز</Pill> : <Pill tone="warn">{`ناقص: ${t.gap}`}</Pill>}
                      {w && l ? <span>{`${w.text} ${agoWords((now - Date.parse(l.at)) / 60_000)}`}</span> : null}
                    </p>
                    {l?.error && l.status !== "sent" && l.status !== "missing" ? <p className="text-sm text-danger">السبب: {l.error}</p> : null}
                  </div>
                  <Field label="رقم التوبيك" className="w-full sm:w-40">
                    <Input dir="ltr" inputMode="numeric" autoComplete="off" value={d.threads[t.key] ?? ""} disabled={demo} onChange={(e) => set({ threads: { ...d.threads, [t.key]: e.target.value } })} />
                  </Field>
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">زيادة جروب أو توبيك</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="اسم جروب جديد" className="w-full sm:w-64">
            <Input value={newGroup} maxLength={40} disabled={demo} onChange={(e) => setNewGroup(e.target.value)} />
          </Field>
          <Button size="sm" variant="secondary" disabled={demo || !newGroup.trim()} onClick={addGroup}>
            زيد الجروب
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="اسم توبيك جديد" className="w-full sm:w-64">
            <Input value={newTopic.name} maxLength={40} disabled={demo} onChange={(e) => setNewTopic({ ...newTopic, name: e.target.value })} />
          </Field>
          <Field label="بأي جروب" className="w-full sm:w-56">
            <Select value={newTopic.group} disabled={demo} onChange={(e) => setNewTopic({ ...newTopic, group: e.target.value })}>
              {groups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button size="sm" variant="secondary" disabled={demo || !newTopic.name.trim()} onClick={addTopic}>
            زيد التوبيك
          </Button>
        </div>
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">الصق الأرقام دفعة وحدة</p>
        <Field label="سطر لكل جروب" hint="مثل: اسم الجروب (chat -100…): اسم التوبيك 12 · اسم توبيك تاني 34 — بيتحطوا بالجدول فوق وبعدها بتضغط احفظ.">
          <Textarea dir="auto" rows={4} value={paste} disabled={demo} onChange={(e) => setPaste(e.target.value)} />
        </Field>
        <Button size="sm" variant="secondary" loading={busy === "paste"} disabled={demo || !paste.trim()} onClick={() => void pasteIn()}>
          حطّها بالجدول
        </Button>
        {notes.length ? (
          <ul className="space-y-1 text-sm text-warn">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <Button loading={busy === "save"} disabled={demo || busy !== null} onClick={() => void save()}>
          احفظ التوبيكات
        </Button>
        {demo ? <span className="text-sm text-fg-muted">بالوضع التجريبي ما بيتغيّر شي.</span> : null}
      </div>
    </div>
  );
}
