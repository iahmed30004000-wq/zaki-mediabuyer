"use client";

import { useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Preview {
  add: { key: string; name: string; steps: number; missing: number }[];
  kept: { key: string; name: string }[];
  unknown: string[];
}

/** «خطوات المهام»: paste the drafted list, look at what it will write, then write it. Only tasks with no step get steps. */
export function StepsImportPanel() {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(apply: boolean) {
    let map: unknown;
    try {
      map = JSON.parse(text);
    } catch {
      return toast("القائمة مش نص صحيح — الصقها متل ما هي", "error");
    }
    setBusy(true);
    try {
      const r = await safeFetch("/api/jobs/steps-import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ map, apply, ...(apply ? { expectAdd: preview!.add.length } : {}) }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; preview?: Preview; result?: { written: number; kept: number; failed: { key: string; why: string }[] } };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      if (d.preview) setPreview(d.preview);
      if (d.result) {
        setPreview(null);
        toast(`انكتبت خطوات ${d.result.written} مهمة، و${d.result.kept} تركتها متل ما هي${d.result.failed.length ? ` — ${d.result.failed.length} ما انحفظت: ${d.result.failed[0]!.why}` : ""}`, d.result.failed.length ? "error" : "success");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-3">
      <Field label="قائمة الخطوات" hint="الصقها وعاين. المعاينة ما بتغيّر شي، والمهمة اللي إلها خطوات ما بتنلمس.">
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
          <p className="text-base text-fg">
            رح تنكتب خطوات {preview.add.length} مهمة · متروكة {preview.kept.length}
            {preview.unknown.length ? ` · مش موجودة: ${preview.unknown.join("، ")}` : ""}
          </p>
          <ul className="m-0 list-none space-y-1 p-0 text-sm text-fg-muted">
            {preview.add.map((a) => (
              <li key={a.key}>
                {a.name}: {a.steps} خطوة{a.missing ? ` · ${a.missing} ناقص` : ""}
              </li>
            ))}
          </ul>
          {preview.add.length ? (
            <Button size="sm" loading={busy} onClick={() => void send(true)}>
              اكتب خطوات {preview.add.length} مهمة
            </Button>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
