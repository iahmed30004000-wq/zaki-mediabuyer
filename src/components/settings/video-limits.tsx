"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import { limitSentences, VERDICT_AR, verdictOf, type Lifetime, type VideoLimits } from "@/core/video-bank";

interface Snap {
  builtAt: string;
  days: { from: string; to: string };
  lives: Lifetime[];
  proposal: { limits: VideoLimits; basedOn: { videos: number; withSales: number } };
}

const FIELDS: { key: keyof VideoLimits; label: string; hint?: string }[] = [
  { key: "successMinSales", label: "«ناجح»: عدد المبيعات على الأقل" },
  { key: "successMaxCost", label: "«ناجح»: تكلفة المبيعة أقل من أو تساوي", hint: "$" },
  { key: "failDays", label: "«فاشل»: أيام ورا بعض بيصرف وما إلو مبيعة" },
  { key: "failMinCost", label: "«فاشل»: تكلفة المبيعة أكتر من أو تساوي", hint: "$" },
  { key: "wrongedSharePct", label: "«مظلوم»: انوقف وهو صارف أقل من (% من صرف مجموعتو)", hint: "%" },
];

const show = (v: number | null) => (v === null ? "—" : String(v));

/**
 * «تصنيف الفيديو»: the owner's three definitions as limits the site PROPOSES from his own history. Until he approves, no video is judged.
 * The roll-up is built on demand («احسب هلق»), then the numbers can be edited and approved; the list shows each video's whole-run numbers and, once approved, its verdict.
 */
export function VideoLimits({ approved, snapshot, canEdit }: { approved: VideoLimits | null; snapshot: Snap | null; canEdit: boolean }) {
  const { toast } = useToast();
  const [snap, setSnap] = useState<Snap | null>(snapshot);
  const [inForce, setInForce] = useState<VideoLimits | null>(approved);
  const [draft, setDraft] = useState<Record<string, string>>(Object.fromEntries(FIELDS.map((f) => [f.key, show((approved ?? snapshot?.proposal.limits)?.[f.key] ?? null).replace("—", "")])));
  const [busy, setBusy] = useState<string | null>(null);

  async function rollup() {
    setBusy("rollup");
    try {
      const r = await callJson<{ snapshot?: Snap }>("/api/videos/limits", { method: "POST", body: { action: "rollup" } });
      if (!r.ok || !r.data?.snapshot) return toast(r.error ?? "ما زبط", "error");
      const s = r.data.snapshot;
      setSnap(s);
      if (!inForce) setDraft(Object.fromEntries(FIELDS.map((f) => [f.key, show(s.proposal.limits[f.key]).replace("—", "")])));
      toast("انحسب", "success");
    } finally {
      setBusy(null);
    }
  }

  async function approve() {
    const limits = Object.fromEntries(FIELDS.map((f) => [f.key, draft[f.key]?.trim() ? Number(draft[f.key]) : null]));
    if (Object.values(limits).some((v) => v !== null && !Number.isFinite(v))) return toast("اكتب أرقام صحيحة", "error");
    setBusy("approve");
    try {
      const r = await callJson<{ limits?: VideoLimits }>("/api/videos/limits", { method: "POST", body: { action: "approve", limits } });
      if (!r.ok || !r.data?.limits) return toast(r.error ?? "ما زبط", "error");
      setInForce(r.data.limits);
      toast("انحفظت وصارت سارية", "success");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-muted">«مظلوم» والمنع من البديلة لسا مش شغّالين، بتنحفظ الأرقام بس. {inForce ? "هالحدود سارية: الفيديوهات بتتصنّف عليها." : "حدود مقترحة، مستنية موافقتك. قبل موافقتك ما بينحكم على ولا فيديو."}</p>
      {inForce ? (
        <ul className="space-y-1 text-base">
          {limitSentences(inForce).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <div className="space-y-3 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="md" variant="secondary" loading={busy === "rollup"} onClick={() => void rollup()}>
              احسب هلق
            </Button>
            {snap ? (
              <span className="text-sm text-fg-muted">
                من {snap.proposal.basedOn.videos} فيديو ({snap.proposal.basedOn.withSales} بمبيعات) · {snap.days.from} لـ {snap.days.to}
              </span>
            ) : (
              <span className="text-sm text-fg-muted">لسا ما انحسب شي.</span>
            )}
          </div>
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <div className="flex items-center gap-2">
                <Input dir="ltr" inputMode="decimal" value={draft[f.key] ?? ""} placeholder="—" onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value.replace(/[^\d.]/g, "") }))} className="w-28 text-end tabular-nums" />
                <span className="text-sm text-fg-muted">{f.hint ?? ""}</span>
              </div>
            </Field>
          ))}
          <Button size="md" loading={busy === "approve"} onClick={() => void approve()}>
            وافق وفعّل
          </Button>
        </div>
      ) : null}
      {snap?.lives.length ? (
        <ul className="divide-y divide-border">
          {snap.lives.slice(0, 40).map((l) => {
            const v = verdictOf(l, inForce);
            return (
              <li key={l.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="font-medium tabular-nums" dir="ltr">
                  {l.code}
                </span>
                {v ? <Pill tone={v === "success" ? "ok" : v === "failed" ? "danger" : "neutral"}>{VERDICT_AR[v]}</Pill> : <Pill tone="neutral">بلا حكم</Pill>}
                <span className="text-fg-muted">استُعمل {l.uses} · مبيعات {l.sales} · تكلفة المبيعة {l.costPerSale === null ? "—" : `${l.costPerSale}$`}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
