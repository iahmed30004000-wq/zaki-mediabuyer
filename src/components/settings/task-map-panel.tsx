"use client";

import { useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Preview {
  remove: { key: string; name: string }[];
  create: { key: string; name: string; owner: string; scheduleText: string }[];
  kept: { key: string; name: string }[];
  same: string[];
  newCards: string[];
  errors: string[];
}

interface Row {
  name: string;
  owner: string;
  schedule: string;
  key: string;
  card: string | null;
  linked: boolean;
}

const OWNER: Record<string, string> = { claude: "Claude", muse: "ميوز" };

const List = ({ title, items }: { title: string; items: string[] }) =>
  items.length ? (
    <details className="rounded-xl border border-border p-3">
      <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">
        {title} ({items.length})
      </summary>
      <ul className="m-0 list-none space-y-1 p-0 pt-2 text-sm text-fg-muted">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </details>
  ) : null;

/** «خريطة المهام المعتمدة»: paste it, look at what it will do, then apply. Deleting is said by name and number before the button can be pressed. */
export function TaskMapPanel() {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [table, setTable] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(apply: boolean) {
    let map: unknown;
    try {
      map = JSON.parse(text);
    } catch {
      return toast("الخريطة مش نص صحيح — الصقها متل ما هي", "error");
    }
    setBusy(true);
    try {
      const r = await safeFetch("/api/jobs/map-sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ map, apply, ...(apply ? { expectRemove: preview!.remove.length } : {}) }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; preview?: Preview; result?: { deleted: number; created: number; cardsMade: number; cardsFailed: { key: string; why: string }[]; table: Row[] } };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      if (d.preview) {
        setPreview(d.preview);
        setTable(null);
      }
      if (d.result) {
        setPreview(null);
        setTable(d.result.table);
        toast(`انمسحت ${d.result.deleted} وانعملت ${d.result.created}${d.result.cardsFailed.length ? ` — ${d.result.cardsFailed.length} كرت ما انعمل: ${d.result.cardsFailed[0]!.why}` : ""}`, d.result.cardsFailed.length ? "error" : "success");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-3">
      <Field label="خريطة المهام المعتمدة" hint="الصقها وعاين. المعاينة ما بتغيّر شي.">
        <Textarea
          dir="ltr"
          rows={6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
        />
      </Field>
      <Button size="sm" variant="secondary" loading={busy} disabled={!text.trim()} onClick={() => void send(false)}>
        عاين
      </Button>
      {preview ? (
        <div className="space-y-2">
          {preview.errors.map((e) => (
            <p key={e} className="text-base text-danger">
              {e}
            </p>
          ))}
          <List title="رح تنمسح للأبد" items={preview.remove.map((r) => r.name)} />
          <List title="رح تنعمل" items={preview.create.map((c) => `${c.name} · ${OWNER[c.owner] ?? c.owner} · ${c.scheduleText}`)} />
          <List title="بتضل متل ما هي" items={preview.kept.map((k) => k.name)} />
          {preview.same.length ? <p className="text-sm text-fg-muted">{preview.same.length} مهمة مطابقة للخريطة، ما بتتغيّر.</p> : null}
          <p className="text-sm text-fg-muted">كروت جديدة بالـWorkspace: {preview.newCards.length}</p>
          {!preview.errors.length ? (
            <Button size="sm" variant="danger" loading={busy} confirm={`متأكد؟ بتنمسح ${preview.remove.length} مهمة للأبد`} onClick={() => void send(true)}>
              نفّذ: امسح {preview.remove.length} واعمل {preview.create.length}
            </Button>
          ) : null}
        </div>
      ) : null}
      {table ? (
        <ul className="m-0 list-none space-y-1 p-0 text-sm text-fg" aria-label="النتيجة">
          {table.map((r) => (
            <li key={r.key}>
              {r.name} · {OWNER[r.owner] ?? r.owner} · {r.schedule} · {r.linked ? "مربوطة بكرت" : "بلا كرت"}
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
