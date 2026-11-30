"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { InboxActionKey } from "@/core/inbox";
import { callJson } from "@/lib/call";
import { fmt } from "@/lib/format";
import { Icon } from "../icon";
import { useLegoToast } from "../sheets";
import { LATER, DECIDED, askButtons, askHref, decisionRequest, fromLine, type AskView } from "./asks";

/**
 * app.js `askH`: the gold card of a decision waiting for the owner — what is asked, where it comes from, and the three buttons (the main answer, the refusal, «افتحها» to the page of the decision).
 * The buttons are the decision's own (src/lego/office/asks.ts): a press goes to the endpoint that already does it, with `callJson`; a hard one asks «متأكد؟» first; «أجّل» offers its times; the money a change moves is shown
 * on the card. Once decided it says what happened (and the page re-reads itself), in the demo it changes nothing and says so.
 */
export function AskCard({ ask, full = false, onDecided }: { ask: AskView; full?: boolean; onDecided?: () => void }) {
  const { item } = ask;
  const router = useRouter();
  const toast = useLegoToast();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const delta = item.effect?.moneyDeltaDaily ?? null;
  const from = fromLine(ask);

  async function press(key: InboxActionKey, extra?: { until?: string; option?: string }) {
    if (busy) return;
    if (item.demo) return toast("بالوضع التجريبي ما تغيّر شي");
    const req = decisionRequest(item, key, extra);
    if (!req) return toast("قرار مش معروف");
    setBusy(true);
    try {
      const r = await callJson<{ demo?: boolean }>(req.url, { method: req.method, body: req.body });
      if (!r.ok) return toast(r.error ?? "صار خطأ");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي");
      setDone(DECIDED[key] ?? "تمّ");
      toast(DECIDED[key] ?? "تمّ");
      onDecided?.();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pc f-flow" data-item={item.id}>
      <span className="pc-ic">
        <Icon n="hand-palm" />
      </span>
      <div className="pc-tx">
        <b>{item.title}</b>
        {from ? <span className="tl">{from}</span> : null}
        {full && item.why ? <span className="tl">{item.why}</span> : null}
        {delta ? (
          <span className="tl">
            <span dir="ltr">
              {delta > 0 ? "+" : "−"}
              {fmt(Math.abs(delta), "$", 0)}
            </span>{" "}
            باليوم
          </span>
        ) : null}
        {item.effect?.moneyAfter ? (
          <span className="tl">
            <span dir="ltr">{fmt(item.effect.moneyAfter, "$", 0)}</span>
          </span>
        ) : null}
        {item.effect?.text ? <span className="tl">{item.effect.text}</span> : null}
        {item.numbers?.map((n) => (
          <span key={n.label} className="tl">
            {n.label}: <span dir="ltr">{n.value}</span>
          </span>
        ))}
        {full && item.preview ? <span className="tl">{item.preview}</span> : null}
        {done ? (
          <div className="askrow">
            <b>{done}</b>
          </div>
        ) : (
          <>
            <div className="askrow">
              {askButtons(item).map((b) =>
                b.kind === "open" ? (
                  <Link key="open" className="mini" href={askHref(item)}>
                    {b.label}
                  </Link>
                ) : b.kind === "later" ? (
                  <button key="later" type="button" className="mini" disabled={busy} aria-expanded={later} onClick={() => setLater((v) => !v)}>
                    {b.label}
                  </button>
                ) : (
                  <button
                    key={`${b.key}:${b.option ?? ""}`}
                    type="button"
                    className={`mini${b.tone ? ` ${b.tone}` : ""}`}
                    disabled={busy}
                    onClick={() => {
                      const id = `${b.key}:${b.option ?? ""}`;
                      if (b.confirm && sure !== id) return setSure(id);
                      setSure(null);
                      void press(b.key, b.option ? { option: b.option } : undefined);
                    }}
                  >
                    {b.tone === "ok" ? <Icon n="check" /> : b.tone === "no" ? <Icon n="x" /> : null}
                    {b.confirm && sure === `${b.key}:${b.option ?? ""}` ? "متأكد؟" : b.label}
                  </button>
                ),
              )}
            </div>
            {later ? (
              <div className="askrow" role="group" aria-label="أجّل لـ">
                {LATER.map((c) => (
                  <button key={c.until} type="button" className="mini" disabled={busy} onClick={() => void press("later", { until: c.until })}>
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
