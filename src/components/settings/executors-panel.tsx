"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Row {
  key: string;
  name: string;
  reach: string;
  how: string;
  receives: string;
  concurrency: number;
  pushUrl: string | null;
  lastSeenAt: string | null;
  tokens: number;
  holding: number;
}

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** «المنفّذين» (A16): who carries work out, what each reaches, how many at once, when it was last heard from, and a test for each. */
export function ExecutorsPanel() {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [said, setSaid] = useState<Record<string, { ok: boolean; message: string }>>({});
  const load = useCallback(async () => {
    const r = await safeFetch("/api/executors");
    if (r.ok) setRows(((await r.json()) as { executors: Row[] }).executors);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function call(method: "PUT" | "POST", body: Record<string, unknown>, key: string) {
    setBusy(key);
    try {
      const r = await safeFetch("/api/executors", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; ok?: boolean; message?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      if (method === "POST") setSaid((s) => ({ ...s, [key]: { ok: !!d.ok, message: d.message ?? "" } }));
      else {
        toast("انحفظ", "success");
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  if (!rows) return <p className="text-base text-fg-muted">عم نقرا…</p>;
  return (
    <div className="space-y-3">
      {rows.map((e) => (
        <Panel key={e.key} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 text-base font-bold text-fg">{e.name}</p>
            {e.holding ? <Pill tone="info">{`ماسك ${e.holding}`}</Pill> : null}
            {e.key === "site" ? null : <Pill tone={e.tokens ? "ok" : "neutral"}>{e.tokens ? `${e.tokens} توكن` : "بلا توكن"}</Pill>}
          </div>
          <p className="text-sm text-fg-muted">{e.reach}</p>
          <p className="text-sm text-fg-muted">
            {e.how}
            {e.key === "site" ? "" : ` · آخر مرة انسمع: ${e.lastSeenAt ? when(e.lastSeenAt) : "ولا مرة"}`}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="كم مهمة بنفس الوقت">
              <Select value={String(e.concurrency)} disabled={busy === e.key || e.key === "site"} onChange={(x) => void call("PUT", { key: e.key, concurrency: Number(x.target.value) }, e.key)}>
                {[1, 2, 3, 5, 10, 20].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <Button size="sm" variant="secondary" loading={busy === e.key} onClick={() => void call("POST", { key: e.key }, e.key)}>
              اختبر الربط
            </Button>
          </div>
          {e.key === "n8n" ? (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="رابط الويب هوك بـn8n" hint={e.pushUrl ? `المحفوظ: ${new URL(e.pushUrl).host}` : "بيبلّش بـ https"}>
                <Input dir="ltr" value={url} onChange={(x) => setUrl(x.target.value)} />
              </Field>
              <Button size="sm" disabled={!url.trim()} loading={busy === e.key} onClick={() => void call("PUT", { key: "n8n", pushUrl: url.trim() }, "n8n").then(() => setUrl(""))}>
                احفظ الرابط
              </Button>
            </div>
          ) : null}
          {said[e.key] ? <p role="status" className={said[e.key]!.ok ? "text-base text-ok" : "text-base text-danger"}>{said[e.key]!.message}</p> : null}
        </Panel>
      ))}
      <p className="text-sm text-fg-muted">توكن أي منفّذ بينعمل من «توكنات الوكلاء» تحت. خطوات ربط هيرميز وn8n بدليل المنفّذين.</p>
    </div>
  );
}
