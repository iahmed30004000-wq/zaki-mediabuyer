"use client";

import { useState } from "react";
import { Check, Copy, FolderInput, Send, ShieldAlert, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useMission } from "@/components/mb/mission";
import { Num } from "@/components/mb/num";
import { Panel, Section } from "@/components/mb/section";
import type { CreativeStage } from "@/core/ads-model";
import type { CreativeView } from "@/lib/creatives-view";
import { cn } from "@/lib/utils";
import { callJson, safeFetch } from "@/lib/call";
import { Tap } from "@/components/ui/tap";

const POLICY = {
  green: { icon: ShieldCheck, label: "سليم", cls: "text-ok" },
  yellow: { icon: ShieldQuestion, label: "بدو موافقتك", cls: "text-warn" },
  red: { icon: ShieldAlert, label: "ممنوع — في بديل", cls: "text-danger" },
  pending: { icon: ShieldQuestion, label: "عم ينفحص", cls: "text-fg-muted" },
} as const;

/** S06 as one flow: inbox → waiting for you → ready → live → tired. The duplicates sit apart, never deleted. */
export function CreativesView({ creatives, duplicates = [], flow, products }: { creatives: CreativeView[]; duplicates?: { name: string; product: string; dupOf: string | null; reason: string | null }[]; flow: { key: CreativeStage; label: string; hint: string }[]; products: { code: string; name: string }[] }) {
  const [items, setItems] = useState(creatives);
  const [stage, setStage] = useState<CreativeStage>("review");
  const { toast } = useToast();
  const mission = useMission();
  const name = (code: string) => products.find((p) => p.code === code)?.name ?? code;
  const inStage = items.filter((c) => c.stage === stage);
  const dups = items.filter((c) => c.stage === "excluded");

  const move = (code: string, to: CreativeStage) => setItems((l) => l.map((c) => (c.code === code ? { ...c, stage: to, policy: to === "ready" ? "green" : c.policy } : c)));

  /** A real video goes through /api/creatives/:code; a demo one only moves on this screen. */
  const decide = async (c: CreativeView, action: "approve" | "exclude"): Promise<boolean> => {
    if (!c.live) return true;
    const r = await safeFetch(`/api/creatives/${c.code}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) toast(d.error ?? "صار خطأ", "error");
    return r.ok;
  };

  /** U-12: «اطلب نسخة معدّلة» / «اطلب هوكات جديدة» make a real request for Hermes (a card on المهام) — and say so only when it was made. The demo's videos are made up: nothing is asked. */
  const ask = async (c: CreativeView, kind: "new_hooks" | "new_script", note?: string) => {
    if (!c.live) return toast("تجربة: ما انبعت لأحد — هاد فيديو تجريبي", "info");
    const r = await callJson<{ created?: boolean }>("/api/videos/request", { method: "POST", body: { key: c.code, kind, ...(note ? { note } : {}) } });
    if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
    toast(r.data?.created === false ? "الطلب منبعت من قبل — لسا بانتظار الرد" : "انحفظ الطلب بالمهام", "success");
  };

  return (
    <div className="space-y-6">
      <ol data-tour="flow" className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {flow.map((f, i) => {
          const n = items.filter((c) => c.stage === f.key).length;
          const active = stage === f.key;
          return (
            <li key={f.key}>
              <Tap onClick={() => setStage(f.key)} aria-pressed={active} className={cn("relative flex w-full flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5 transition-colors sm:py-3", active ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface-1 text-fg hover:border-accent/50")}>
                <span className="font-display text-base font-bold tabular-nums sm:text-lg">{n}</span>
                <span className="text-sm font-medium sm:text-sm">{f.label}</span>
                {f.key === "review" && n > 0 && !active ? <span className="absolute -top-1 end-1 size-2.5 rounded-full bg-warn" /> : null}
              </Tap>
              {i < flow.length - 1 ? null : null}
            </li>
          );
        })}
      </ol>
      <p className="-mt-3 text-sm text-fg-muted">{flow.find((f) => f.key === stage)?.hint}</p>

      {inStage.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {inStage.map((c) => {
            const P = POLICY[c.policy];
            return (
              <Panel key={c.code} className="space-y-3">
                {/* The first frame is the real cover (7.5); until thumbnails exist, a calm placeholder of the right shape. */}
                <div className="flex gap-3">
                  {c.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumb} alt="" loading="lazy" className={cn("shrink-0 rounded-lg bg-surface-2 object-cover", c.aspect === "9:16" ? "h-24 w-[54px]" : c.aspect === "4:5" ? "h-24 w-[77px]" : "size-24")} />
                  ) : (
                    <div className={cn("flex shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm text-fg-muted", c.aspect === "9:16" ? "h-24 w-[54px]" : c.aspect === "4:5" ? "h-24 w-[77px]" : "size-24")}>{c.aspect}</div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex items-center gap-2">
                      <span dir="ltr" className="tabular-nums text-sm font-semibold text-fg">{c.code}</span>
                      <span className="text-sm text-fg-muted">{name(c.product)}</span>
                    </p>
                    <p className="text-sm text-fg-muted">{[c.hook && `خطّاف: ${c.hook}`, c.angle && `زاوية: ${c.angle}`, c.dialect, `${c.duration}ث`].filter(Boolean).join(" · ")}</p>
                    <p className={cn("inline-flex items-center gap-1 text-sm font-medium", P.cls)}>
                      <P.icon className="size-3.5" />
                      {P.label}
                    </p>
                    {c.studioMode ? <p className="text-sm text-fg-muted">طلب إطلاق من الاستوديو · {c.studioMode === "test" ? "تست" : "منتج شغّال"}</p> : null}
                  </div>
                </div>
                {c.policyNote ? <p className={cn("rounded-lg p-2 text-sm leading-5", c.policy === "red" ? "bg-danger/5 text-fg" : "bg-warn/5 text-fg")}>{c.policyNote}</p> : null}
                {c.stage === "live" || c.stage === "fatigued" ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span>Hook <Num value={c.hookRate} unit="%" term="hook" /></span>
                    <span>Hold <Num value={c.holdRate} unit="%" term="hold" /></span>
                    <span>مؤكد <Num value={c.costPerConfirmed} unit="$" term="costPerConfirmed" /></span>
                  </div>
                ) : null}
                {c.stage === "review" ? (
                  <div className="flex flex-wrap gap-2">
                    {c.policy === "yellow" ? (
                      <Button size="sm" onClick={async () => { if (!(await decide(c, "approve"))) return; move(c.code, "ready"); mission({ title: "تمّت ✓", detail: `${c.code} صار جاهز للرفع` }); }}>
                        <Check className="size-4" /> وافق
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => void ask(c, "new_script", "نسخة معدّلة بديل آمن للسياسة")}>
                        <Send className="size-4" /> اطلب نسخة معدّلة
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={async () => { if (!(await decide(c, "exclude"))) return; move(c.code, "excluded"); toast("انتقل لـ excluded — ما انحذف شي.", "info"); }}>
                      <X className="size-4" /> استبعد
                    </Button>
                  </div>
                ) : c.stage === "fatigued" ? (
                  <Button size="sm" variant="secondary" onClick={() => void ask(c, "new_hooks")}>
                    <Send className="size-4" /> اطلب هوكات جديدة
                  </Button>
                ) : null}
              </Panel>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={stage === "inbox" ? "الوارد فاضي" : "ما في شي هون"}
          hint={stage === "inbox" ? "ارمي الفيديوهات بمجلد 01_inbox للمنتج على Drive، والنظام بيفحصها ويسمّيها كل 15 دقيقة." : "لما يوصل فيديو لهالمرحلة بيبيّن هون."}
          art={stage === "inbox" ? "empty-inbox" : "empty-creatives"}
        >
          {stage === "inbox" ? (
            <span className="mt-1 inline-flex items-center gap-1 text-sm text-fg-muted">
              <FolderInput className="size-3.5" /> المنتجات / [المنتج] / 01_inbox
            </span>
          ) : null}
        </EmptyState>
      )}

      <Section title="المكرر والمستبعد" hint="بالبصمة (MD5) — بينقل لمجلد excluded ولا بينحذف أبداً" tour="dups">
        <Panel className="divide-y divide-border p-0">
          {duplicates.map((d, i) => (
            <div key={`real-${i}`} className="flex items-center gap-2 px-4 py-2.5 text-sm">
              <Copy className="size-3.5 text-fg-muted" />
              <span className="text-fg">{d.name}</span>
              <span className="text-fg-muted">{d.dupOf ? <>نسخة طبق الأصل من <span dir="ltr" className="tabular-nums">{d.dupOf}</span></> : d.reason}</span>
            </div>
          ))}
          {dups.map((d, i) => (
            <div key={i} className="flex items-center gap-2 px-4 py-2.5 text-sm">
              <Copy className="size-3.5 text-fg-muted" />
              <span className="text-fg">{name(d.product)}</span>
              <span className="text-fg-muted">{d.dupOf ? <>نسخة طبق الأصل من <span dir="ltr" className="tabular-nums">{d.dupOf}</span></> : d.policy === "red" ? "ممنوع بالسياسات — بدو نسخة معدّلة" : "انستبعد يدوياً"}</span>
            </div>
          ))}
        </Panel>
      </Section>
    </div>
  );
}
