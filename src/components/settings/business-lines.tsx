"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import { NAME_MAX, NOTE_MAX, MAX_LINES, type LineRow } from "@/core/business-lines";

interface Country { key: string; nameAr: string }
interface Data { lines: LineRow[]; countries: Country[] }
type Do = (id: string, op: Record<string, unknown>, done: string, after?: () => void) => void;

const flagOf = (r: LineRow, all: LineRow[]) => [r.hidden ? "مخفي" : null, r.mergedInto ? `مدموج بـ«${all.find((x) => x.key === r.mergedInto)?.nameAr ?? "—"}»` : null].filter(Boolean).join(" · ");

/** One line: its own name and note boxes (so typing in one does not redraw the others), its countries, and the keys of what the owner may do with it. */
const LineEditor = memo(function LineEditor({ l, all, countries, busy, onDo, move }: { l: LineRow; all: LineRow[]; countries: Country[]; busy: string | null; onDo: Do; move: (key: string, by: -1 | 1) => void }) {
  const [nm, setNm] = useState(l.nameAr);
  const [note, setNote] = useState(l.note);
  useEffect(() => setNm(l.nameAr), [l.nameAr]);
  useEffect(() => setNote(l.note), [l.note]);
  const id = (op: string) => `line:${l.key}:${op}`;
  const targets = all.filter((x) => x.key !== l.key && !x.hidden && !x.mergedInto);
  const flag = flagOf(l, all);
  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-fg">{l.nameAr}</span>
          {flag ? <span className="block text-base text-fg-muted">{flag}</span> : null}
        </span>
        <span className="flex items-center gap-1">
          <IconButton aria-label="لفوق" disabled={busy !== null} onClick={() => move(l.key, -1)}><ArrowUp className="size-5" aria-hidden /></IconButton>
          <IconButton aria-label="لتحت" disabled={busy !== null} onClick={() => move(l.key, 1)}><ArrowDown className="size-5" aria-hidden /></IconButton>
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="الاسم"><Input value={nm} maxLength={NAME_MAX} onChange={(e) => setNm(e.target.value)} /></Field>
        <Button size="sm" variant="secondary" disabled={busy !== null || nm.trim() === "" || nm === l.nameAr} loading={busy === id("rename")} onClick={() => onDo(id("rename"), { op: "rename", key: l.key, name: nm }, "انغيّر الاسم")}>غيّر الاسم</Button>
        <Button size="sm" variant="secondary" disabled={busy !== null} loading={busy === id("hide")} onClick={() => onDo(id("hide"), { op: "hide", key: l.key, hidden: !l.hidden }, l.hidden ? "رجع ظاهر" : "انخبّى")}>{l.hidden ? "أظهرو" : "خبّيه"}</Button>
        {l.mergedInto ? (
          <Button size="sm" variant="secondary" disabled={busy !== null} loading={busy === id("unmerge")} onClick={() => onDo(id("unmerge"), { op: "unmerge", key: l.key }, "انفك الدمج")}>فك الدمج</Button>
        ) : (
          <Select aria-label="ادمجو بـ" disabled={busy !== null} value="" onChange={(e) => e.target.value && onDo(id("merge"), { op: "merge", key: l.key, into: e.target.value }, "اندمج")}>
            <option value="">ادمجو بـ…</option>
            {targets.map((t) => (
              <option key={t.key} value={t.key}>{t.nameAr}</option>
            ))}
          </Select>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="ملاحظتك عن الخط (وين ومتى)"><Textarea value={note} maxLength={NOTE_MAX} rows={2} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button size="sm" variant="secondary" disabled={busy !== null || note === l.note} loading={busy === id("note")} onClick={() => onDo(id("note"), { op: "note", key: l.key, note }, "انحفظت الملاحظة")}>احفظ الملاحظة</Button>
      </div>
      {countries.length ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-base font-bold text-fg">البلدان:</span>
          {countries.map((c) => (
            <Checkbox
              key={c.key}
              label={c.nameAr}
              checked={l.countries.includes(c.key)}
              disabled={busy !== null}
              onChange={(e) => onDo(id("countries"), { op: "countries", key: l.key, countries: e.target.checked ? [...l.countries, c.key] : l.countries.filter((x) => x !== c.key) }, "انحفظت البلدان")}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
});

/**
 * «خطوط العمل» (v7 · 9-C, D280): the owner types his business lines, gives each his own words and the countries it is for, orders, hides and merges them. A line is a label and a filter on a task: it is not a place,
 * it gives and takes no permission, and no number or rule reads it. Owner only: for anybody else the panel asks, is refused and says so.
 */
export function BusinessLines() {
  const { toast } = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    const r = await safeFetch("/api/lines");
    const body = (await r.json().catch(() => null)) as (Data & { error?: string }) | null;
    if (!r.ok || !body || !Array.isArray(body.lines)) {
      setFailed(body?.error ?? "ما قدرنا نقرا الخطوط");
      return;
    }
    setFailed(null);
    setD(body);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (failed)
    return (
      <Panel className="space-y-3">
        <p className="text-base text-fg">{failed}</p>
        <Button size="sm" variant="secondary" onClick={() => void load()}>جرّب مرة تانية</Button>
      </Panel>
    );
  if (!d) return null;

  const onDo: Do = (id, op, done, after) => {
    void (async () => {
      setBusy(id);
      try {
        const r = await safeFetch("/api/lines", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(op) });
        const b = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
        toast(done, "success");
        after?.();
        await load();
      } finally {
        setBusy(null);
      }
    })();
  };
  const ordered = [...d.lines].sort((a, b) => a.sortOrder - b.sortOrder);
  const move = (key: string, by: -1 | 1) => {
    const live = ordered.map((t) => t.key);
    const i = live.indexOf(key);
    const j = i + by;
    if (i < 0 || j < 0 || j >= live.length) return;
    [live[i], live[j]] = [live[j]!, live[i]!];
    onDo(`line:${key}:order`, { op: "order", order: live }, "انحفظ الترتيب");
  };

  return (
    <div className="space-y-4" data-tour="business-lines">
      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">خطوط العمل</p>
        <p className="text-base text-fg-muted">كل مهمة بتنربط بخط أو أكتر من خطوطك (أو «عام» إذا بتخدمهم كلهم). الخط بس عنوان وفلتر: ما بيفتح ولا بيسكّر شي، وما في رقم بيقراه. وحدك بتضيف وبتسمّي وبتخبّي وبتدمج، وبتفكّ الدمج بضغطة.</p>
        {ordered.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
            {ordered.map((l) => (
              <LineEditor key={l.key} l={l} all={d.lines} countries={d.countries} busy={busy} onDo={onDo} move={move} />
            ))}
          </ul>
        ) : (
          <p className="text-base text-fg-muted">لسا ما كتبت ولا خط. اكتب أول خط تحت.</p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Field label="خط جديد"><Input value={name} maxLength={NAME_MAX} placeholder="اسم الخط" onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="ملاحظتك (اختياري)"><Input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button size="sm" disabled={busy !== null || name.trim() === "" || d.lines.length >= MAX_LINES} loading={busy === "line:new"} onClick={() => onDo("line:new", { op: "add", name, note }, "انضاف الخط", () => { setName(""); setNote(""); })}>ضيف الخط</Button>
        </div>
      </Panel>
    </div>
  );
}
