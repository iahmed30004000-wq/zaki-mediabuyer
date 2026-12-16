"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface Row {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  live: boolean;
  scopes?: string[];
}
interface State {
  on: boolean;
  tokens: Row[];
  urls: { videos: string; bank: string };
}

const DOOR_AR: Record<string, string> = { "hub:read:videos": "قايمة الفيديوهات", "hub:read:bank": "أشرطة البنك", "hub:read:results": "نتايج التيست" };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" }) : "ولا مرة");

/**
 * «بنك الفيديوهات لأنظمة تانية» (v7 · H4, D265): a key for ONE other system (the Mashhad, say) that only READS the bank of videos (number, product, state, dates).
 * Off until the owner switches it on. The key shows once; the site keeps only its fingerprint; «وقّفه» stops it at once. Owner only.
 */
export function HubReadPanel() {
  const { toast } = useToast();
  const [s, setS] = useState<State | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [days, setDays] = useState("");
  const [doors, setDoors] = useState<string[]>(["hub:read:videos"]);
  const toggle = (door: string, on: boolean) => setDoors((d) => (on ? [...new Set([...d, door])] : d.filter((x) => x !== door)));
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/hub-read");
    if (!r.ok) return;
    setS((await r.json()) as State);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!s) return null;

  async function call(u: string, init: RequestInit) {
    setBusy(true);
    try {
      const r = await safeFetch(u, { ...init, headers: { "content-type": "application/json" } });
      const d = (await r.json().catch(() => ({}))) as { error?: string; token?: string };
      if (!r.ok) toast(d.error ?? "صار خطأ", "error");
      return r.ok ? d : null;
    } finally {
      setBusy(false);
    }
  }
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done, "success")).catch(() => undefined);
  const live = s.tokens.filter((t) => t.live);
  const daysOk = days === "" || (/^\d{1,3}$/.test(days) && Number(days) >= 1 && Number(days) <= 365);

  return (
    <Panel className="space-y-4">
      <div>
        <p className="text-base font-bold text-fg">بنك الفيديوهات لأنظمة تانية</p>
        <p className="text-base text-fg-muted">لما تشغّلو: نظام تاني بيقدر يقرا من هون بنك الفيديوهات: الرقم والمنتج والحالة والتواريخ، وبس. ما بيشوف قرارات ولا مهام ولا أي بيانات زبائن ولا مصاري، وما بيقدر يغيّر شي. كل نظام إلو مفتاح لحاله بتوقّفو متى بدك. طافي لحد ما تشغّلو.</p>
      </div>
      <Checkbox label="شغّل" checked={s.on} disabled={busy} onChange={async (e) => (await call("/api/hub-read", { method: "PUT", body: JSON.stringify({ on: e.target.checked }) })) && load()} />

      <div className="flex items-center gap-2">
        <span className="text-sm text-fg-muted">القايمة</span>
        <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{s.urls.videos}</code>
        <Button size="sm" variant="secondary" onClick={() => copy(s.urls.videos, "انسخ العنوان ✓")}>
          <Copy className="size-3.5" /> انسخ
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-fg-muted">الأشرطة</span>
        <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{s.urls.bank}</code>
        <Button size="sm" variant="secondary" onClick={() => copy(s.urls.bank, "انسخ العنوان ✓")}>
          <Copy className="size-3.5" /> انسخ
        </Button>
      </div>
      <p className="text-sm text-fg-muted">كل مفتاح بيفتح باب أو أكتر حسب اللي بتعلّمو تحت: «قايمة الفيديوهات» (العنوان الفوق) و«أشرطة البنك» (العنوان اللي بعدو: كم خانة لكل منتج وبلد وكم فيديو بكل حالة، أرقام بس).</p>

      <div className="space-y-2">
        {live.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <KeyRound className="size-4 text-fg-muted" />
            <span className="text-fg">{t.name}</span>
            <span dir="ltr" className="tabular-nums text-sm text-fg-muted">{t.prefix}…</span>
            <span className="text-sm text-fg-muted">{(t.scopes ?? []).map((x) => DOOR_AR[x] ?? x).join(" · ")}</span>
            <span className="ms-auto text-sm text-fg-muted">{t.expiresAt ? `بينتهي: ${when(t.expiresAt)} · ` : ""}آخر استعمال: {when(t.lastUsedAt)}</span>
            <Button size="sm" variant="ghost" confirm="بتوقّف هالمفتاح فوراً والنظام ما بيقدر يقرا بعدها. تكمّل؟" onClick={async () => (await call(`/api/hub-read/tokens/${t.id}`, { method: "DELETE" })) && load()}>
              وقّفه
            </Button>
          </div>
        ))}
        {!live.length ? <p className="text-sm text-fg-muted">ما في مفتاح لسا.</p> : null}
      </div>

      {fresh ? (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-accent/5 p-3">
          <p className="text-sm text-fg">هاد المفتاح بيظهر هلأ بس. انسخو وحطو بإعدادات النظام التاني، وما تبعتو بأي محادثة.</p>
          <div className="flex items-center gap-2">
            <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{fresh}</code>
            <Button size="sm" variant="secondary" onClick={() => copy(fresh, "انسخ ✓")}>
              <Copy className="size-3.5" /> انسخ
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>خلص، حطيتو</Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = await call("/api/hub-read/tokens", { method: "POST", body: JSON.stringify({ name, doors, ...(days === "" ? {} : { days: Number(days) }) }) });
            if (d?.token) {
              setFresh(d.token);
              setName("");
              await load();
            }
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم النظام (مثلاً نظام المبيعات)" className="w-56" aria-label="اسم النظام" />
          <Input value={days} onChange={(e) => setDays(e.target.value)} placeholder="ينتهي بعد كم يوم (فاضي = ما بينتهي)" inputMode="numeric" className="w-64" aria-label="ينتهي بعد كم يوم" />
          <Checkbox label="قايمة الفيديوهات" checked={doors.includes("hub:read:videos")} onChange={(e) => toggle("hub:read:videos", e.target.checked)} />
          <Checkbox label="أشرطة البنك" checked={doors.includes("hub:read:bank")} onChange={(e) => toggle("hub:read:bank", e.target.checked)} />
          {daysOk ? null : <span className="text-sm text-danger">اكتب عدد أيام من 1 لـ 365، أو خلّيه فاضي</span>}
          <Button size="sm" type="submit" disabled={busy || !name.trim() || !daysOk || doors.length === 0}>
            اعمل مفتاح
          </Button>
          {doors.length === 0 ? <span className="text-sm text-danger">علّم باب واحد على الأقل</span> : null}
        </form>
      )}
    </Panel>
  );
}
