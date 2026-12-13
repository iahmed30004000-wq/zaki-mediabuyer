"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Num } from "@/components/mb/num";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import { SOURCE_KIND_AR, type SourceKind } from "@/core/result-types";

interface TypeRow { key: string; nameAr: string; sortOrder: number; hidden: boolean; mergedInto: string | null; needs: string; numbersOnly: boolean; status: string }
interface SourceRow { key: string; nameAr: string; kind: string; topicKey: string | null; hidden: boolean; mergedInto: string | null; status: string }
interface TallyRow { sourceKey: string; name: string | null; cards: number; pressed: number }
interface Data { types: TypeRow[]; sources: SourceRow[]; tally: { rows: TallyRow[]; withoutSource: number }; ownerTopic: string; customerTopics: string[]; topics: { key: string; name: string }[] }

const NEEDS: { value: string; label: string }[] = [
  { value: "", label: "كل اللي بيفتح النتائج" },
  { value: "money.view", label: "اللي بيشوف المصاري" },
  { value: "ops.people", label: "اللي بيشوف أرقام كل موظف" },
];

/**
 * «أنواع النتائج ومصادرها» (v7 · 9-A3, D274): the owner renames, hides, merges, accepts and reorders the kinds of result and the places a task found them, and says which Telegram topics are his requests and which hold customers.
 * Merging points one at another and is undone with «فك الدمج»; hiding takes the chip off and leaves the cards. Owner only: for anybody else the panel asks, is refused and shows nothing.
 */
export function ResultsRegistry() {
  const { toast } = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [owner, setOwner] = useState("");
  const load = useCallback(async () => {
    const r = await safeFetch("/api/results/registry");
    if (!r.ok) return;
    const data = (await r.json()) as Data;
    setD(data);
    setOwner(data.ownerTopic);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!d) return null;

  async function send(id: string, url: string, body: unknown, done: string) {
    setBusy(id);
    try {
      const r = await safeFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast(done, "success");
      await load();
    } finally {
      setBusy(null);
    }
  }
  const row = (kind: "type" | "source", key: string, op: Record<string, unknown>, done = "انحفظ") => send(`${kind}:${key}:${String(op.op)}`, "/api/results/registry", { kind, key, do: op }, done);
  const move = (key: string, by: -1 | 1) => {
    const live = [...d.types].sort((a, b) => a.sortOrder - b.sortOrder).map((t) => t.key);
    const i = live.indexOf(key);
    const j = i + by;
    if (i < 0 || j < 0 || j >= live.length) return;
    [live[i], live[j]] = [live[j]!, live[i]!];
    void send(`order:${key}`, "/api/results/registry", { kind: "type", order: live }, "انحفظ الترتيب");
  };
  const flag = (r: { hidden: boolean; mergedInto: string | null; status: string }, all: { key: string; nameAr: string }[]) =>
    [r.status === "new" ? "جديد: لسا ما قبلتو" : null, r.hidden ? "مخفي" : null, r.mergedInto ? `مدموج بـ«${all.find((x) => x.key === r.mergedInto)?.nameAr ?? "—"}»` : null].filter(Boolean).join(" · ");
  const tallyOf = (key: string) => d.tally.rows.find((t) => t.sourceKey === key);
  const targets = <T extends { key: string; hidden: boolean; mergedInto: string | null; status: string }>(rows: T[], self: string) => rows.filter((r) => r.key !== self && !r.hidden && !r.mergedInto && r.status === "accepted");
  const ordered = [...d.types].sort((a, b) => a.sortOrder - b.sortOrder);

  const renderRow = ({ kind, r, all, extra }: { kind: "type" | "source"; r: { key: string; nameAr: string; hidden: boolean; mergedInto: string | null; status: string }; all: { key: string; nameAr: string; hidden: boolean; mergedInto: string | null; status: string }[]; extra?: React.ReactNode }) => {
    const id = `${kind}:${r.key}`;
    const nm = names[id] ?? r.nameAr;
    return (
      <li key={r.key} className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-extrabold text-fg">{r.nameAr}</span>
            {flag(r, all) ? <span className="block text-base text-fg-muted">{flag(r, all)}</span> : null}
          </span>
          {extra}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="الاسم"><Input value={nm} maxLength={40} onChange={(e) => setNames((n) => ({ ...n, [id]: e.target.value }))} /></Field>
          <Button size="sm" variant="secondary" disabled={nm.trim() === "" || nm === r.nameAr} loading={busy === `${id}:rename`} onClick={() => void row(kind, r.key, { op: "rename", name: nm }, "انغيّر الاسم")}>غيّر الاسم</Button>
          {r.status === "new" ? <Button size="sm" loading={busy === `${id}:accept`} onClick={() => void row(kind, r.key, { op: "accept" }, "انقبل")}>اقبلو</Button> : null}
          <Button size="sm" variant="secondary" loading={busy === `${id}:hide`} onClick={() => void row(kind, r.key, { op: "hide", hidden: !r.hidden }, r.hidden ? "رجع ظاهر" : "انخبّى")}>{r.hidden ? "أظهرو" : "خبّيه"}</Button>
          {r.mergedInto ? (
            <Button size="sm" variant="secondary" loading={busy === `${id}:unmerge`} onClick={() => void row(kind, r.key, { op: "unmerge" }, "انفك الدمج")}>فك الدمج</Button>
          ) : (
            <Select aria-label="ادمجو بـ" value="" onChange={(e) => e.target.value && void row(kind, r.key, { op: "merge", into: e.target.value }, "اندمج")}>
              <option value="">ادمجو بـ…</option>
              {targets(all, r.key).map((t) => (
                <option key={t.key} value={t.key}>{t.nameAr}</option>
              ))}
            </Select>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">أنواع النتائج</p>
        <p className="text-base text-fg-muted">كل بطاقة بتنزل تحت نوع. اللي بيجي من وكيل لحاله بيطلع «جديد» وما بيشوفو غيرك لحد ما تقبلو. الدمج ما بيغيّر ولا بطاقة، وبتفكّو بضغطة.</p>
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
          {ordered.map((t) =>
            renderRow({
              kind: "type",
              r: t,
              all: d.types,
              extra: (
                <span className="flex items-center gap-1">
                  <IconButton aria-label="لفوق" disabled={busy !== null} onClick={() => move(t.key, -1)}><ArrowUp className="size-5" aria-hidden /></IconButton>
                  <IconButton aria-label="لتحت" disabled={busy !== null} onClick={() => move(t.key, 1)}><ArrowDown className="size-5" aria-hidden /></IconButton>
                </span>
              ),
            }),
          )}
        </ul>
        {ordered.map((t) => (
          <div key={`n${t.key}`} className="flex flex-wrap items-center gap-3 text-base text-fg-muted">
            <span className="min-w-24 font-bold text-fg">{t.nameAr}:</span>
            <Select aria-label={`مين بيشوف ${t.nameAr}`} value={t.needs} onChange={(e) => void row("type", t.key, { op: "needs", needs: e.target.value }, "انحفظ")}>
              {NEEDS.map((n) => (
                <option key={n.value} value={n.value}>{n.label}</option>
              ))}
            </Select>
            <Checkbox checked={t.numbersOnly} onChange={(e) => void row("type", t.key, { op: "numbers", on: e.target.checked }, "انحفظ")} label="أرقام وأكواد موظفين بس" />
          </div>
        ))}
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">مصادر النتائج</p>
        <p className="text-base text-fg-muted">وين لقت المهمة الشي (موقع، بحث، توبيك). الأرقام بآخر 30 يوم، من البطاقات اللي بتشوفها إنت.</p>
        {d.sources.length === 0 ? <p className="text-base text-fg-muted">لسا ما في مصدر.</p> : null}
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
          {d.sources.map((s) => {
            const t = tallyOf(s.key);
            return renderRow({
              kind: "source",
              r: s,
              all: d.sources,
              extra: (
                <span className="flex items-center gap-3 text-base text-fg-muted">
                  <span>{SOURCE_KIND_AR[s.kind as SourceKind] ?? s.kind}</span>
                  <Num value={t?.cards ?? null} term="sourceCards" source="log" label="بطاقات" />
                  <Num value={t?.pressed ?? null} term="sourcePresses" source="log" label="قرارات" />
                </span>
              ),
            });
          })}
        </ul>
        <p className="text-base text-fg-muted">بطاقات إجت بلا مصدر: <Num value={d.tally.withoutSource} term="sourceCards" source="log" /></p>
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">توبيكات تيليجرام</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="توبيك طلباتك" hint="المهام اللي نتيجتها بهالتوبيك بتنعلّم «طلبك إنت» مرة وحدة. فاضي = ما بيتعلّم شي">
            <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">—</option>
              {d.topics.map((t) => (
                <option key={t.key} value={t.key}>{t.name}</option>
              ))}
            </Select>
          </Field>
          <Button size="sm" disabled={owner === d.ownerTopic} loading={busy === "owner"} onClick={() => void send("owner", "/api/settings/results.ownerTopic", { value: owner }, "انحفظ")}>احفظ</Button>
        </div>
        <p className="text-base font-bold text-fg">توبيكات فيها بيانات زباين</p>
        <p className="text-base text-fg-muted">اللي بتعلّمو هون ما بيصير مصدر ولا بينقرا.</p>
        <ul className="space-y-1">
          {d.topics.map((t) => (
            <li key={t.key}>
              <Checkbox
                checked={d.customerTopics.includes(t.key)}
                disabled={busy !== null}
                onChange={(e) => void send(`cust:${t.key}`, "/api/settings/results.customerTopics", { value: e.target.checked ? [...d.customerTopics, t.key] : d.customerTopics.filter((k) => k !== t.key) }, "انحفظ")}
                label={t.name}
              />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
