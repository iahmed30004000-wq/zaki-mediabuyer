"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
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
import { EFFECTS, EFFECT_AR, BUTTONS_PER_TYPE, WORDS_MAX, type Effect } from "@/core/result-buttons";

interface Base { key: string; nameAr: string; hidden: boolean; mergedInto: string | null; status: string }
interface TypeRow extends Base { sortOrder: number; needs: string; numbersOnly: boolean }
interface SourceRow extends Base { kind: string; topicKey: string | null }
interface TallyRow { sourceKey: string; name: string | null; cards: number; pressed: number }
interface Tally { rows: TallyRow[]; withoutSource: number; truncated: boolean }
interface ButtonRowT { key: string; typeKey: string; words: string; effect: string; hidden: boolean }
interface Data { types: TypeRow[]; sources: SourceRow[]; buttons: ButtonRowT[]; tally: Tally | null; ownerTopic: string; customerTopics: string[]; topics: { key: string; name: string }[] }

const NEEDS: { value: string; label: string }[] = [
  { value: "", label: "كل اللي بيفتح النتائج" },
  { value: "money.view", label: "اللي بيشوف المصاري" },
  { value: "ops.people", label: "اللي بيشوف أرقام كل موظف" },
];

const flagOf = (r: Base, all: Base[]) =>
  [r.status === "new" ? "جديد: لسا ما قبلتو" : null, r.hidden ? "مخفي" : null, r.mergedInto ? `مدموج بـ«${all.find((x) => x.key === r.mergedInto)?.nameAr ?? "—"}»` : null].filter(Boolean).join(" · ");

/** One row: its own name box (so typing in one does not redraw the others), and the keys of what the owner may do with it. */
const RowEditor = memo(function RowEditor({ kind, r, targets, flag, busy, extra, onDo }: { kind: "type" | "source"; r: Base; targets: Base[]; flag: string; busy: string | null; extra?: React.ReactNode; onDo: (kind: "type" | "source", key: string, op: Record<string, unknown>, done: string) => void }) {
  const [nm, setNm] = useState(r.nameAr);
  useEffect(() => setNm(r.nameAr), [r.nameAr]);
  const id = `${kind}:${r.key}`;
  const loading = (op: string) => busy === `${id}:${op}`;
  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-fg">{r.nameAr}</span>
          {flag ? <span className="block text-base text-fg-muted">{flag}</span> : null}
        </span>
        {extra}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="الاسم"><Input value={nm} maxLength={40} onChange={(e) => setNm(e.target.value)} /></Field>
        <Button size="sm" variant="secondary" disabled={busy !== null || nm.trim() === "" || nm === r.nameAr} loading={loading("rename")} onClick={() => onDo(kind, r.key, { op: "rename", name: nm }, "انغيّر الاسم")}>غيّر الاسم</Button>
        {r.status === "new" ? <Button size="sm" disabled={busy !== null} loading={loading("accept")} onClick={() => onDo(kind, r.key, { op: "accept" }, "انقبل")}>اقبلو</Button> : null}
        <Button size="sm" variant="secondary" disabled={busy !== null} loading={loading("hide")} onClick={() => onDo(kind, r.key, { op: "hide", hidden: !r.hidden }, r.hidden ? "رجع ظاهر" : "انخبّى")}>{r.hidden ? "أظهرو" : "خبّيه"}</Button>
        {r.mergedInto ? (
          <Button size="sm" variant="secondary" disabled={busy !== null} loading={loading("unmerge")} onClick={() => onDo(kind, r.key, { op: "unmerge" }, "انفك الدمج")}>فك الدمج</Button>
        ) : (
          <Select aria-label="ادمجو بـ" disabled={busy !== null} value="" onChange={(e) => e.target.value && onDo(kind, r.key, { op: "merge", into: e.target.value }, "اندمج")}>
            <option value="">ادمجو بـ…</option>
            {targets.map((t) => (
              <option key={t.key} value={t.key}>{t.nameAr}</option>
            ))}
          </Select>
        )}
      </div>
    </li>
  );
});

const targetsOf = (rows: Base[], self: string) => rows.filter((r) => r.key !== self && !r.hidden && !r.mergedInto && r.status === "accepted");

/** One button: its words (a name box of its own), the effect's fixed name beside it, and what the person may do with it. */
const ButtonEditor = memo(function ButtonEditor({ b, busy, onBtn }: { b: ButtonRowT; busy: string | null; onBtn: (id: string, op: Record<string, unknown>, done: string) => void }) {
  const [w, setW] = useState(b.words);
  useEffect(() => setW(b.words), [b.words]);
  return (
    <li className="space-y-2 px-4 py-3">
      <p className="text-base text-fg">
        <span className="font-extrabold">{b.words}</span>
        <span className="text-fg-muted"> · بيعمل: {EFFECT_AR[b.effect as Effect] ?? "—"}{b.hidden ? " · مخفي" : ""}</span>
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="كلمات الزر"><Input value={w} maxLength={WORDS_MAX} onChange={(e) => setW(e.target.value)} /></Field>
        <Button size="sm" variant="secondary" disabled={busy !== null || w.trim() === "" || w === b.words} loading={busy === `btn:${b.key}:rename`} onClick={() => onBtn(`btn:${b.key}:rename`, { op: "rename", key: b.key, words: w }, "انغيّرت الكلمات")}>غيّر الكلمات</Button>
        <Select aria-label="شو بيعمل الزر" disabled={busy !== null} value={b.effect} onChange={(e) => onBtn(`btn:${b.key}:effect`, { op: "effect", key: b.key, effect: e.target.value }, "انحفظ")}>
          {EFFECTS.map((x) => (
            <option key={x} value={x}>{EFFECT_AR[x]}</option>
          ))}
        </Select>
        <Button size="sm" variant="secondary" disabled={busy !== null} loading={busy === `btn:${b.key}:hide`} onClick={() => onBtn(`btn:${b.key}:hide`, { op: "hide", key: b.key, hidden: !b.hidden }, b.hidden ? "رجع ظاهر" : "انخبّى")}>{b.hidden ? "أظهرو" : "خبّيه"}</Button>
      </div>
    </li>
  );
});

/** A new button for one type: words and what it does. */
function AddButton({ typeKey, busy, onBtn }: { typeKey: string; busy: string | null; onBtn: (id: string, op: Record<string, unknown>, done: string, after?: () => void) => void }) {
  const [w, setW] = useState("");
  const [eff, setEff] = useState<Effect>("close_card");
  return (
    <div className="flex flex-wrap items-end gap-2 px-4 py-3">
      <Field label="زر جديد"><Input value={w} maxLength={WORDS_MAX} placeholder="كلمات الزر" onChange={(e) => setW(e.target.value)} /></Field>
      <Select aria-label="شو بيعمل الزر الجديد" value={eff} disabled={busy !== null} onChange={(e) => setEff(e.target.value as Effect)}>
        {EFFECTS.map((x) => (
          <option key={x} value={x}>{EFFECT_AR[x]}</option>
        ))}
      </Select>
      <Button size="sm" disabled={busy !== null || w.trim() === ""} loading={busy === `btn:new:${typeKey}`} onClick={() => onBtn(`btn:new:${typeKey}`, { op: "add", typeKey, words: w, effect: eff }, "انضاف الزر", () => setW(""))}>ضيف الزر</Button>
    </div>
  );
}
/**
 * «أنواع النتائج ومصادرها» (v7 · 9-A3, D274): the owner renames, hides, merges, accepts and reorders the kinds of result and the places a task found them, and says which Telegram topics are his requests and which hold customers.
 * Merging points one at another and is undone with «فك الدمج»; hiding takes the chip off and leaves the cards. Owner only: for anybody else the panel asks, is refused and says so.
 */
export function ResultsRegistry() {
  const { toast } = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [owner, setOwner] = useState("");
  const first = useRef(true);
  const load = useCallback(async (withTally: boolean) => {
    const r = await safeFetch(withTally ? "/api/results/registry" : "/api/results/registry?tally=skip");
    const body = (await r.json().catch(() => null)) as (Data & { error?: string }) | null;
    if (!r.ok || !body || !Array.isArray(body.types)) {
      setFailed(body?.error ?? "ما قدرنا نقرا الأنواع والمصادر");
      return;
    }
    setFailed(null);
    // the numbers come once (they do not change with a rename or a hide); an unsaved pick of the owner's topic is not lost to another edit
    setD((old) => ({ ...body, tally: body.tally ?? old?.tally ?? null }));
    if (first.current) setOwner(body.ownerTopic);
    first.current = false;
  }, []);
  useEffect(() => {
    void load(true);
  }, [load]);

  if (failed)
    return (
      <Panel className="space-y-3">
        <p className="text-base text-fg">{failed}</p>
        <Button size="sm" variant="secondary" onClick={() => void load(true)}>جرّب مرة تانية</Button>
      </Panel>
    );
  if (!d) return null;

  async function send(id: string, url: string, body: unknown, done: string, after?: () => void) {
    setBusy(id);
    try {
      const r = await safeFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(b.error ?? "صار خطأ", "error");
      toast(done, "success");
      after?.();
      await load(false);
    } finally {
      setBusy(null);
    }
  }
  const onBtn = (id: string, op: Record<string, unknown>, done: string, after?: () => void) => void send(id, "/api/results/buttons", op, done, after);
  const onDo = (kind: "type" | "source", key: string, op: Record<string, unknown>, done: string) => void send(`${kind}:${key}:${String(op.op)}`, "/api/results/registry", { kind, key, do: op }, done);
  const ordered = [...d.types].sort((a, b) => a.sortOrder - b.sortOrder);
  const move = (key: string, by: -1 | 1) => {
    const live = ordered.map((t) => t.key);
    const i = live.indexOf(key);
    const j = i + by;
    if (i < 0 || j < 0 || j >= live.length) return;
    [live[i], live[j]] = [live[j]!, live[i]!];
    void send(`order:${key}`, "/api/results/registry", { kind: "type", order: live }, "انحفظ الترتيب");
  };
  const tally = d.tally;
  // the buttons are grouped once (not filtered again for every type)
  const byType = new Map<string, ButtonRowT[]>();
  for (const b of d.buttons) (byType.get(b.typeKey) ?? byType.set(b.typeKey, []).get(b.typeKey)!).push(b);
  // a source with no row in the window brought nothing (a measured zero); when the window was cut short nothing is claimed
  const cardsOf = (key: string) => (!tally || tally.truncated ? null : (tally.rows.find((t) => t.sourceKey === key)?.cards ?? 0));
  const pressedOf = (key: string) => (!tally || tally.truncated ? null : (tally.rows.find((t) => t.sourceKey === key)?.pressed ?? 0));

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">أنواع النتائج</p>
        <p className="text-base text-fg-muted">كل بطاقة بتنزل تحت نوع. اللي بيجي من وكيل لحاله بيطلع «جديد» وما بيشوفو غيرك لحد ما تقبلو. الدمج ما بيغيّر ولا بطاقة، وبتفكّو بضغطة.</p>
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
          {ordered.map((t) => (
            <RowEditor
              key={t.key}
              kind="type"
              r={t}
              targets={targetsOf(d.types, t.key)}
              flag={flagOf(t, d.types)}
              busy={busy}
              onDo={onDo}
              extra={
                <span className="flex items-center gap-1">
                  <IconButton aria-label="لفوق" disabled={busy !== null} onClick={() => move(t.key, -1)}><ArrowUp className="size-5" aria-hidden /></IconButton>
                  <IconButton aria-label="لتحت" disabled={busy !== null} onClick={() => move(t.key, 1)}><ArrowDown className="size-5" aria-hidden /></IconButton>
                </span>
              }
            />
          ))}
        </ul>
        {ordered.map((t) => (
          <div key={`n${t.key}`} className="flex flex-wrap items-center gap-3 text-base text-fg-muted">
            <span className="min-w-24 font-bold text-fg">{t.nameAr}:</span>
            <Select aria-label={`مين بيشوف ${t.nameAr}`} disabled={busy !== null} value={t.needs} onChange={(e) => onDo("type", t.key, { op: "needs", needs: e.target.value }, "انحفظ")}>
              {NEEDS.some((n) => n.value === t.needs) ? null : <option value={t.needs}>{t.needs}</option>}
              {NEEDS.map((n) => (
                <option key={n.value} value={n.value}>{n.label}</option>
              ))}
            </Select>
            <Checkbox checked={t.numbersOnly} disabled={busy !== null} onChange={(e) => onDo("type", t.key, { op: "numbers", on: e.target.checked }, "انحفظ")} label="أرقام وأكواد موظفين بس" />
          </div>
        ))}
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">أزرار القرار</p>
        <p className="text-base text-fg-muted">كل نوع إلو أزرار (حتى {BUTTONS_PER_TYPE}). الكلمات إلك، بس شو بيعمل الزر واحد من خمسة أشياء ثابتة بتنكتب جنب الزر. ولا زر بيصرف ولا بينشر ولا بيغيّر شي على ميتا: أقصاه بيفتح اقتراح بيمرّ على الموافقة.</p>
        {ordered.filter((t) => t.status === "accepted" && !t.hidden && !t.mergedInto).map((t) => {
          const mine = byType.get(t.key) ?? [];
          return (
            <div key={`bt${t.key}`} className="space-y-1">
              <p className="text-base font-bold text-fg">{t.nameAr}</p>
              <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
                {mine.map((b) => (
                  <ButtonEditor key={b.key} b={b} busy={busy} onBtn={onBtn} />
                ))}
                {mine.filter((b) => !b.hidden).length < BUTTONS_PER_TYPE ? <li><AddButton typeKey={t.key} busy={busy} onBtn={onBtn} /></li> : null}
              </ul>
            </div>
          );
        })}
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">مصادر النتائج</p>
        <p className="text-base text-fg-muted">وين لقت المهمة الشي (موقع، بحث، توبيك). الأرقام بآخر 30 يوم، من البطاقات اللي بتشوفها إنت.{tally?.truncated ? " فيه بيانات أكتر من اللي بتنقرا مرة وحدة، فما منعرض أرقام ناقصة." : ""}</p>
        {d.sources.length === 0 ? <p className="text-base text-fg-muted">لسا ما في مصدر.</p> : null}
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
          {d.sources.map((s) => (
            <RowEditor
              key={s.key}
              kind="source"
              r={s}
              targets={targetsOf(d.sources, s.key)}
              flag={flagOf(s, d.sources)}
              busy={busy}
              onDo={onDo}
              extra={
                <span className="flex items-center gap-3 text-base text-fg-muted">
                  <span>{SOURCE_KIND_AR[s.kind as SourceKind] ?? s.kind}</span>
                  <Num value={cardsOf(s.key)} term="sourceCards" source="log" label="بطاقات" />
                  <Num value={pressedOf(s.key)} term="sourcePresses" source="log" label="قرارات" />
                </span>
              }
            />
          ))}
        </ul>
        <p className="text-base text-fg-muted">بطاقات إجت بلا مصدر: <Num value={tally && !tally.truncated ? tally.withoutSource : null} term="sourceCards" source="log" /></p>
      </Panel>

      <Panel className="space-y-3">
        <p className="text-base font-bold text-fg">توبيكات تيليجرام</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="توبيك طلباتك" hint="المهام اللي نتيجتها بهالتوبيك بتنعلّم «طلبك إنت» مرة وحدة. فاضي = ما بيتعلّم شي">
            <Select value={owner} disabled={busy !== null} onChange={(e) => setOwner(e.target.value)}>
              <option value="">—</option>
              {d.topics.map((t) => (
                <option key={t.key} value={t.key}>{t.name}</option>
              ))}
            </Select>
          </Field>
          <Button size="sm" disabled={busy !== null || owner === d.ownerTopic} loading={busy === "owner"} onClick={() => void send("owner", "/api/settings/results.ownerTopic", { value: owner }, "انحفظ")}>احفظ</Button>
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
