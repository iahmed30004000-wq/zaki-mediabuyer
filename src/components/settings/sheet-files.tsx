"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { MAX_SHEET_FILES, SHEET_FILES, cleanSheetUrl, type SheetFileDef } from "@/core/sheet-target";
import { callJson } from "@/lib/call";

interface Row {
  /** null = a file the owner just added (the server gives it its key) */
  key: string | null;
  label: string;
  url: string;
}

const rowsOf = (files: SheetFileDef[]): Row[] => files.map((f) => ({ key: f.key, label: f.label, url: f.url ?? "" }));
const sameRows = (a: Row[], b: Row[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * «ملفات الشيت» (step 18): the owner's list of Google files, a name and a link each. He adds, renames, re-links, removes and reorders them; the task page offers this list for «ملف ونتيجة الشيت».
 * A link here is only OPENED. What the site reads and writes on a sheet (the bank table, the task pieces, the work log) is a different thing, and the switch at the top turns ALL of it off (B9, `sheets.off`). The three first files can be renamed and re-linked but not removed.
 */
export function SheetFiles({ files, demo, off = false }: { files: SheetFileDef[]; demo: boolean; off?: boolean }) {
  const { toast } = useToast();
  const [sheetsOff, setSheetsOff] = useState(off);
  const [flipping, setFlipping] = useState(false);
  async function switchOff(next: boolean) {
    if (flipping) return;
    setFlipping(true);
    const r = await callJson("/api/settings/sheets.off", { method: "POST", body: { value: next } });
    setFlipping(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    if ((r.data as { demo?: boolean } | null)?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
    setSheetsOff(next);
    toast(next ? "الشيتات انطفت: ما في قراءة ولا كتابة" : "الشيتات رجعت شغّالة", "success");
  }
  const [saved, setSaved] = useState<Row[]>(() => rowsOf(files));
  const [rows, setRows] = useState<Row[]>(() => rowsOf(files));
  const [busy, setBusy] = useState(false);
  const dirty = !sameRows(rows, saved);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: -1 | 1) =>
    setRows((r) => {
      const j = i + by;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  async function save() {
    setBusy(true);
    const r = await callJson("/api/sheets/files", { method: "PUT", body: { files: rows.map((x) => ({ key: x.key, label: x.label, url: x.url.trim() || null })) } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    const body = r.data as { demo?: boolean; files?: SheetFileDef[] } | null;
    if (body?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
    const next = rowsOf(body?.files ?? []);
    setRows(next);
    setSaved(next);
    toast("انحفظت قايمة الملفات", "success");
  }

  return (
    <div className="space-y-3">
      <Checkbox label="طفّي القراءة والكتابة على الشيتات، وخلّي الموقع ودرايف بس" checked={sheetsOff} disabled={demo || flipping} onChange={(e) => void switchOff(e.target.checked)} />
      <p className="text-sm text-fg-muted">لما تطفّيها: ما في أي قراءة ولا كتابة على أي شيت من الموقع (جدول البنك وشغلات المهام وسجل الشغل)، وكل واحدة بتقول إنو الشيتات مطفية. الروابط بتضل تنفتح. بتقدر ترجّعها بأي وقت.</p>
      <p className="text-base leading-7 text-fg-muted">هاي ملفات الشيت اللي بتختار منها وين بتكتب كل مهمة نتيجتها. الروابط هون بتنفتح بس. قراءة الشيتات وكتابتها (جدول البنك وشغلات المهام وسجل الشغل) تحكّم فيها الخانة اللي فوق. الملفات التلاتة الأولى أساسية (بتغيّر اسمها ورابطها بس).</p>
      <ul className="m-0 list-none divide-y divide-border p-0">
        {rows.map((r, i) => {
          const href = cleanSheetUrl(r.url) ?? undefined;
          const builtIn = r.key !== null && (SHEET_FILES as readonly string[]).includes(r.key);
          return (
            <li key={r.key ?? `new-${i}`} className="space-y-2 py-3">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="الاسم">
                  <Input value={r.label} maxLength={60} disabled={demo} onChange={(e) => set(i, { label: e.target.value })} />
                </Field>
                <Field label="الرابط (آمن، بيبدأ بـ https)">
                  <Input dir="ltr" inputMode="url" value={r.url} maxLength={500} disabled={demo} placeholder="https://docs.google.com/spreadsheets/…" onChange={(e) => set(i, { url: e.target.value })} />
                </Field>
                <span className="flex items-center gap-1">
                  <IconButton aria-label="لفوق" disabled={demo || i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp className="size-5" aria-hidden />
                  </IconButton>
                  <IconButton aria-label="لتحت" disabled={demo || i === rows.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown className="size-5" aria-hidden />
                  </IconButton>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex size-11 items-center justify-center rounded-lg text-accent hover:bg-surface-2" aria-label={`افتح ${r.label}`}>
                      <ExternalLink className="size-5" aria-hidden />
                    </a>
                  ) : null}
                  {builtIn ? null : (
                    <IconButton aria-label={`شيل ${r.label}`} disabled={demo} onClick={() => setRows((x) => x.filter((_, n) => n !== i))}>
                      <Trash2 className="size-5" aria-hidden />
                    </IconButton>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={demo || rows.length >= MAX_SHEET_FILES} onClick={() => setRows((r) => [...r, { key: null, label: "", url: "" }])}>
          ضيف ملف
        </Button>
        <Button size="sm" loading={busy} disabled={demo || !dirty} onClick={() => void save()}>
          احفظ القايمة
        </Button>
      </div>
    </div>
  );
}
