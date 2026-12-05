"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" }) : "ولا مرة");

/**
 * «الربط ← مركز القيادة»: a key for Zaki Command, which only READS one summary of this site (ads' days, rounds, video bank, waiting decisions).
 * It never carries an ad key or a customer's data. The key shows once; the site keeps only its fingerprint; «وقّفه» stops it at once.
 */
export function CommandLink() {
  const { toast } = useToast();
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [url, setUrl] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [name, setName] = useState("مركز القيادة");

  const load = useCallback(async () => {
    const r = await safeFetch("/api/command/tokens");
    if (!r.ok) return setTokens([]);
    const d = (await r.json()) as { tokens: TokenRow[]; url: string };
    setTokens(d.tokens);
    setUrl(d.url);
  }, []);
  useEffect(() => {
    load().catch(() => setTokens([]));
  }, [load]);

  async function call(u: string, init: RequestInit) {
    const r = await safeFetch(u, { ...init, headers: { "content-type": "application/json" } });
    const d = (await r.json().catch(() => ({}))) as { error?: string; token?: string };
    if (!r.ok) toast(d.error ?? "صار خطأ", "error");
    return r.ok ? d : null;
  }
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done, "success")).catch(() => undefined);
  const live = (tokens ?? []).filter((t) => !t.revokedAt);

  return (
    <Panel className="space-y-4 md:col-span-2">
      <div>
        <p className="text-base font-semibold text-fg">مركز القيادة</p>
        <p className="text-sm leading-6 text-fg-muted">مركز القيادة بيقرا من هون ملخّص واحد بس: أرقام الإعلانات اليومية، جولات التشغيل، بنك الفيديوهات، وكم قرار بانتظارك. ما بيشوف أي مفتاح إعلانات ولا أي بيانات زبائن، وما بيقدر يغيّر شي. حط العنوان والتوكن بإعداداته.</p>
      </div>

      <div className="flex items-center gap-2">
        <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{url || "…/api/v1/command/snapshot"}</code>
        <Button size="sm" variant="secondary" disabled={!url} onClick={() => copy(url, "انسخ العنوان ✓")}>
          <Copy className="size-3.5" /> انسخ
        </Button>
      </div>

      <div className="space-y-2">
        {live.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <KeyRound className="size-4 text-fg-muted" />
            <span className="text-fg">{t.name}</span>
            <span dir="ltr" className="tabular-nums text-sm text-fg-muted">{t.prefix}…</span>
            <span className="ms-auto text-sm text-fg-muted">آخر استعمال: {when(t.lastUsedAt)}</span>
            <Button size="sm" variant="ghost" confirm="بتوقّف هالتوكن فوراً ومركز القيادة ما بيقدر يقرا بعدها. تكمّل؟" onClick={async () => (await call(`/api/command/tokens/${t.id}`, { method: "DELETE" })) && load()}>
              وقّفه
            </Button>
          </div>
        ))}
        {tokens && !live.length ? <p className="text-sm text-fg-muted">ما في توكن لمركز القيادة لسا.</p> : null}
      </div>

      {fresh ? (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-accent/5 p-3">
          <p className="text-sm text-fg">هاد التوكن بيظهر هلأ بس. انسخه وحطه بإعدادات مركز القيادة، وما تبعته بأي محادثة.</p>
          <div className="flex items-center gap-2">
            <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{fresh}</code>
            <Button size="sm" variant="secondary" onClick={() => copy(fresh, "انسخ ✓ — حطه بمركز القيادة هلأ")}>
              <Copy className="size-3.5" /> انسخ
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>خلص، حطيته</Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = await call("/api/command/tokens", { method: "POST", body: JSON.stringify({ name }) });
            if (d?.token) {
              setFresh(d.token);
              await load();
            }
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم التوكن" className="w-56" aria-label="اسم التوكن" />
          <Button size="sm" type="submit" disabled={!name.trim()}>
            اعمل توكن
          </Button>
        </form>
      )}
    </Panel>
  );
}
