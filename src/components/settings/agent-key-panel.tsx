"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";
import type { AgentTestResult } from "@/core/agent-test";

interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  actorKey: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" }) : "ولا مرة");

/** What differs between the agents' key cards (D241): their key, their name in the words of the card, the scopes of the key (none = the site decides), and the sentences. */
export interface AgentKeyCard {
  /** the agent of the team directory the key is tied to */
  agent: string;
  /** the name the key is made under */
  tokenName: string;
  /** the scopes the card asks for; omitted = the site gives the agent's own scope */
  scopes?: readonly string[];
  title: string;
  intro: string;
  /** «ما في مفتاح لميوز لسا.» */
  noKey: string;
  confirmStop: string;
  makeLabel: string;
  freshText: string;
  copiedToast: string;
  testNote: string;
}

/**
 * One key card for an agent (T4 · D139, generalised in D241): its keys (each shows once at the moment it is made; the site keeps only its fingerprint — nothing to save or seal), «اعمل مفتاح»,
 * «جرّب الاتصال» (a READ of what the site knows about the agent: nothing is sent to anyone) and, under it, whatever the agent needs to be set up (`children`).
 */
export function AgentKeyPanel({ card, children }: { card: AgentKeyCard; children?: ReactNode }) {
  const { toast } = useToast();
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [test, setTest] = useState<AgentTestResult | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await safeFetch("/api/mcp/tokens");
    if (!r.ok) return setTokens([]);
    setTokens(((await r.json()) as { tokens: TokenRow[] }).tokens.filter((t) => t.actorKey === card.agent));
  }, [card.agent]);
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
    <Panel className="space-y-4">
      <div>
        <p className="text-base font-semibold text-fg">{card.title}</p>
        <p className="text-sm leading-6 text-fg-muted">{card.intro}</p>
      </div>

      <div className="space-y-2">
        {live.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <KeyRound className="size-4 text-fg-muted" />
            <span className="text-fg">{t.name}</span>
            <span dir="ltr" className="tabular-nums text-sm text-fg-muted">{t.prefix}…</span>
            <span className="ms-auto text-sm text-fg-muted">آخر استعمال: {when(t.lastUsedAt)}</span>
            <Button size="sm" variant="ghost" confirm={card.confirmStop} onClick={async () => (await call(`/api/mcp/tokens/${t.id}`, { method: "DELETE" })) && load()}>
              وقّفه
            </Button>
          </div>
        ))}
        {tokens && !live.length ? <p className="text-sm text-fg-muted">{card.noKey}</p> : null}
      </div>

      {fresh ? (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-accent/5 p-3">
          <p className="text-sm text-fg">{card.freshText}</p>
          <div className="flex items-center gap-2">
            <code dir="ltr" className="flex-1 break-all rounded bg-surface-2 px-2 py-1 tabular-nums text-sm text-fg">{fresh}</code>
            <Button size="sm" variant="secondary" onClick={() => copy(fresh, card.copiedToast)}>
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
              const d = await call("/api/mcp/tokens", { method: "POST", body: JSON.stringify({ name: card.tokenName, kind: "mcp", ...(card.scopes ? { scopes: card.scopes } : {}), actorKey: card.agent }) });
              setBusy(false);
              if (d?.token) {
                setFresh(d.token);
                await load();
              }
            }}
          >
            {card.makeLabel}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await safeFetch(`/api/agents/${card.agent}/test`);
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
          <p className="text-sm text-fg-muted">{card.testNote}</p>
        </div>
      ) : null}

      {children}
    </Panel>
  );
}
