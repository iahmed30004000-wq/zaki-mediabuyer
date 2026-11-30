"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { STAGES, STAGE_AR } from "@/core/workspace-w2";
import { safeFetch } from "@/lib/call";

interface Setup {
  connected: boolean;
  linked: boolean | null;
  actors: { key: string; name: string; wsUserId: string | null }[];
  people: { id: string; name: string }[];
  boards: { id: string; name: string }[];
  boardId: string | null;
  columns: { id: string; name: string }[];
  map: { boardId: string | null; columns: Record<string, string> };
}

/** «الأشخاص والأعمدة»: the owner matches each person to their Workspace person, and each stage here to a column of one board. Once, by hand. */
export function WorkspaceSetup() {
  const { toast } = useToast();
  const [s, setS] = useState<Setup | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [columns, setColumns] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (board?: string) => {
    const r = await safeFetch(`/api/workspace/setup${board ? `?board=${encodeURIComponent(board)}` : ""}`);
    const d = (await r.json().catch(() => ({}))) as Setup & { error?: string };
    if (!r.ok) return setFailed(d.error ?? "صار خطأ");
    setS(d);
    setPeople(Object.fromEntries(d.actors.map((a) => [a.key, a.wsUserId ?? ""])));
    setColumns(d.map.boardId === d.boardId ? d.map.columns : {});
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await safeFetch("/api/workspace/setup", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error ?? "صار خطأ", "error");
      toast("انحفظ", "success");
      await load(s?.boardId ?? undefined);
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-base text-fg-muted">{failed}</p>;
  if (!s) return <p className="text-base text-fg-muted">عم نقرا…</p>;
  if (!s.connected) return <p className="text-base text-fg-muted">الورك سبيس مش مربوط: الصق العنوان والتوكن فوق أول.</p>;
  if (!s.linked) return <p className="text-base text-fg-muted">{s.linked === false ? "المفتاح لسا القديم. اعمل مفتاح جديد من «توكنات الأنظمة» بالورك سبيس (نظام الميديا باير)، الصقه فوق، وبعدين الغِ القديم." : "الورك سبيس ما ردّ هلق — جرّب بعد شوي."}</p>;
  const chosen = Object.fromEntries(STAGES.flatMap((k) => (columns[k] ? [[k, columns[k]!]] : [])));
  return (
    <div className="space-y-3">
      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">الأشخاص</p>
        <div className="grid gap-3 md:grid-cols-2">
          {s.actors.map((a) => (
            <Field key={a.key} label={a.name}>
              <Select value={people[a.key] ?? ""} onChange={(e) => setPeople((m) => ({ ...m, [a.key]: e.target.value }))}>
                <option value="">مش مربوط</option>
                {s.people.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
        <Button size="sm" loading={busy} onClick={() => void save({ people: Object.fromEntries(Object.entries(people).map(([k, v]) => [k, v || null])) })}>
          احفظ الأشخاص
        </Button>
      </Panel>
      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">المراحل والأعمدة</p>
        <Field label="اللوح">
          <Select value={s.boardId ?? ""} onChange={(e) => void load(e.target.value)}>
            <option value="">اختار لوح</option>
            {s.boards.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
        {s.boardId ? (
          <>
            <p className="text-sm text-fg-muted">بتطلع الأعمدة اللي فيها كروت. العمود الفاضي حط فيه كرت مؤقتاً وارجع اختار اللوح.</p>
            <div className="grid gap-3 md:grid-cols-2">
              {STAGES.map((k) => (
                <Field key={k} label={STAGE_AR[k]}>
                  <Select value={columns[k] ?? ""} onChange={(e) => setColumns((m) => ({ ...m, [k]: e.target.value }))}>
                    <option value="">بلا عمود</option>
                    {s.columns.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
            <Button size="sm" loading={busy} disabled={!Object.keys(chosen).length} onClick={() => void save({ map: { boardId: s.boardId, columns: chosen } })}>
              احفظ الأعمدة
            </Button>
          </>
        ) : null}
      </Panel>
    </div>
  );
}
