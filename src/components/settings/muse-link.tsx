"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import type { AgentTestResult, MuseExamples } from "@/core/agent-test";

interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  actorKey: string | null;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** What Muse may call: read the tasks, write its runs, ask the owner, make tasks, take the stopped ones. Not the ad numbers (push) — that door stays Claude's; `mcp:jobs` lets it send only its own map of jobs. */
const MUSE_SCOPES = ["mcp:read", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff", "mcp:jobs"];
/** may this key send Muse's own map of jobs (`push_jobs`)? the full key and the old «push» door both can */
const canPushJobs = (scopes: string[]) => scopes.includes("mcp") || scopes.includes("mcp:push") || scopes.includes("mcp:jobs");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" }) : "ولا مرة");

/**
 * «ربط ميوز» (T4 · D139): a key for Muse made here (it shows once; the site keeps only its fingerprint — nothing to save or seal), the two calls Muse must make on every task (one at the start, one at the end),
 * and «جرّب الاتصال»: a READ of what the site knows about Muse — nothing is sent to anyone.
 */
export function MuseLink({ examples }: { examples: MuseExamples }) {
  const { toast } = useToast();
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [test, setTest] = useState<AgentTestResult | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/mcp/tokens");
    if (!r.ok) return setTokens([]);
    setTokens(((await r.json()) as { tokens: TokenRow[] }).tokens.filter((t) => t.actorKey === "muse"));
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
  async function allowJobs(id: string) {
    setBusy(true);
    try {
      if (await call(`/api/mcp/tokens/${id}`, { method: "PATCH", body: JSON.stringify({ add: ["mcp:jobs"] }) })) {
        toast("انسمح لميوز يبعت جدول شغلو", "success");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done, "success")).catch(() => undefined);
  const live = (tokens ?? []).filter((t) => !t.revokedAt);

  return (
    <Panel className="space-y-4">
      <div>
        <p className="text-base font-semibold text-fg">ميوز</p>
        <p className="text-sm leading-6 text-fg-muted">ميوز بيشتغل بالمتصفح (واتساب، تيمو، صفحات فيسبوك). الموقع ما بيقدر يناديه، فميوز هو اللي بينادي الموقع: بأول كل مهمة وبآخرها. من غير مفتاح ما في ولا تسجيل، وبتبين المهام كإنها «فاتت».</p>
      </div>

      <div className="space-y-2">
        {live.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <KeyRound className="size-4 text-fg-muted" />
            <span className="text-fg">{t.name}</span>
            <span dir="ltr" className="tabular-nums text-sm text-fg-muted">{t.prefix}…</span>
            <span className="ms-auto text-sm text-fg-muted">آخر استعمال: {when(t.lastUsedAt)}</span>
            {canPushJobs(t.scopes) ? (
              <span className="text-sm text-fg-muted">بيقدر يبعت جدول شغلو</span>
            ) : (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void allowJobs(t.id)}>
                اسمح يبعت جدول شغلو
              </Button>
            )}
            <Button size="sm" variant="ghost" confirm="توقّفه؟ ميوز ما بيقدر يسجّل بعدين." onClick={async () => (await call(`/api/mcp/tokens/${t.id}`, { method: "DELETE" })) && load()}>
              وقّفه
            </Button>
          </div>
        ))}
        {tokens && !live.length ? <p className="text-sm text-fg-muted">ما في مفتاح لميوز لسا.</p> : null}
      </div>

      {fresh ? (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-accent/5 p-3">
          <p className="text-sm text-fg">هاد المفتاح بيظهر هلأ بس. انسخه وحطه عند ميوز، وما تبعته بأي محادثة. الموقع ما بيخزّنه، بيخزّن بصمته بس.</p>
          <div className="flex items-center gap-2">
            <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{fresh}</code>
            <Button size="sm" variant="secondary" onClick={() => copy(fresh, "انسخ ✓ — حطه عند ميوز هلأ")}>
              <Copy className="size-3.5" /> انسخ
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>خلص، حطيته</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const d = await call("/api/mcp/tokens", { method: "POST", body: JSON.stringify({ name: "ميوز", kind: "mcp", scopes: MUSE_SCOPES, actorKey: "muse" }) });
              setBusy(false);
              if (d?.token) {
                setFresh(d.token);
                await load();
              }
            }}
          >
            اعمل مفتاح لميوز
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await safeFetch("/api/agents/muse/test");
              setBusy(false);
              if (!r.ok) return toast("ما قدرنا نفحص — جرّب كمان شوي", "error");
              setTest((await r.json()) as AgentTestResult);
            }}
          >
            جرّب الاتصال
          </Button>
        </div>
      )}

      {test ? (
        <div role="status" className="space-y-1 rounded-lg border border-border bg-surface-2 p-3">
          <p className="text-base font-semibold text-fg">{test.ok ? "✓ " : ""}{test.say}</p>
          {test.next ? <p className="text-sm text-fg-muted">{test.next}</p> : null}
          <p className="text-sm text-fg-muted">هالفحص قراءة بس: ما بينبعت شي لميوز ولا بيتغيّر شي.</p>
        </div>
      ) : null}

      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">كيف ميوز بيسجّل؟</summary>
        <div className="mt-2 space-y-3 text-sm leading-6 text-fg">
          <p>على كل مهمة، بأولها: <span dir="ltr">log_run</span> بـ <span dir="ltr">status: running</span>، وبآخرها نفس النداء بنفس <span dir="ltr">ref</span> و<span dir="ltr">status: ok</span> (أو <span dir="ltr">failed</span> مع سبب). الـ<span dir="ltr">ref</span> ثابت للتشغيلة، و<span dir="ltr">scheduled_for</span> موعدها، وإلا بتنكتب «فاتت».</p>
          <p className="font-semibold">إذا ميوز بيتّصل كموصّل (MCP):</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.mcp}</pre>
          <p className="font-semibold">أو نداء عادي (HTTP) — بالأول:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.start}</pre>
          <p className="font-semibold">وبالآخر:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.end}</pre>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => copy(`${examples.start}\n\n${examples.end}`, "انسخ ✓")}><Copy className="size-3.5" /> انسخ المثالين</Button>
          </div>
          <p className="text-fg-muted">بدّل «حط_المفتاح_هون» بالمفتاح اللي بيطلع فوق، و«JOB_KEY» بمفتاح المهمة من <span dir="ltr">get_jobs</span>. مهمة بلا ref بتنرفض.</p>
        </div>
      </details>
    </Panel>
  );
}
