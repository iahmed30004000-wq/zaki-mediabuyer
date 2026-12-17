"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { GroupBuildSummary } from "@/server/group-build";
import { callJson } from "@/lib/call";
import { useSaved } from "@/lib/use-saved";

interface Answer {
  ok: boolean;
  summary?: GroupBuildSummary;
  problems?: string[];
  datasets?: { metaId: string; name: string }[];
  changeSetId?: string;
  demo?: boolean;
}

/**
 * «ابنِ مجموعة بديلة» (D363): for a stopped group. The person writes the ad's words once (the site remembers them on this device), sees what the new group would be made of — the same product, page and budget, the next videos of the bank, the ads' own settings off —
 * and presses once to send it to the owner's approval. Nothing reaches Meta from here: the change is built paused, waits for a yes on the site, is read back, and only then switched on.
 */
export function BuildGroupDialog({ adSetId, title, onClose }: { adSetId: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [savedMessage, setSavedMessage] = useSaved("group.build.message");
  const [savedTitle, setSavedTitle] = useSaved("group.build.title");
  const [message, setMessage] = useState<string | null>(null);
  const [head, setHead] = useState<string | null>(null);
  const [dataset, setDataset] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const text = message ?? savedMessage ?? "";
  const headline = head ?? savedTitle ?? "اطلب هلأ — الدفع عند الاستلام";

  async function ask(confirm: boolean) {
    setBusy(true);
    try {
      const r = await callJson<Answer>("/api/ads/groups/build", { method: "POST", body: { adSetId, message: text, title: headline, ...(dataset ? { datasetMetaId: dataset } : {}), confirm } });
      if (!r.ok) {
        // a refusal of the server (the words of a missing thing) is shown in the dialog, not lost in a toast
        setAnswer({ ok: false, problems: [r.error ?? "صار خطأ، جرّب كمان مرة"] });
        return;
      }
      if (!confirm) return setAnswer(r.data?.demo ? { ok: false, problems: ["بالوضع التجريبي ما في معاينة حقيقية"] } : r.data);
      setSavedMessage(text);
      setSavedTitle(headline);
      toast(r.data?.demo ? "بالوضع التجريبي ما انبنى شي" : "انبعتت لموافقة المالك: بتنبني موقّفة وبتتفعّل بعد ما تنقرا", "success");
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const s = answer?.ok ? answer.summary : undefined;
  return (
    <Modal open title={`مجموعة بديلة لـ ${title}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-base text-fg-muted">بتنبني مجموعة جديدة بنفس المنتج والصفحة والميزانية، بفيديوهات جديدة من البنك. كل شي بينبني موقّف، وما بينفتح إلا بعد موافقة المالك ونقرا الإعدادات.</p>
        <Field label="نص الإعلان">
          <Textarea value={text} rows={3} onChange={(e) => { setMessage(e.target.value); setAnswer(null); }} />
        </Field>
        <Field label="العنوان">
          <Input value={headline} onChange={(e) => { setHead(e.target.value); setAnswer(null); }} />
        </Field>
        {answer?.datasets?.length ? (
          <Field label="مصدر التتبّع (Dataset)">
            <Select value={dataset} onChange={(e) => { setDataset(e.target.value); setAnswer(null); }}>
              <option value="">اختار</option>
              {answer.datasets.map((d) => (
                <option key={d.metaId} value={d.metaId}>{d.name}</option>
              ))}
            </Select>
          </Field>
        ) : null}
        {answer && !answer.ok ? (
          <ul className="space-y-1 rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg" role="status">
            {(answer.problems ?? []).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
        {s ? (
          <div className="space-y-2 rounded-card border border-border p-3 text-base" role="status">
            <p className="font-bold text-fg">{s.name}</p>
            <p className="text-fg-muted">{s.market} · {s.product} · صفحة {s.pageCode} · {s.budgetUsd === null ? "ميزانية الحملة" : `${s.budgetUsd}$ باليوم`}</p>
            <p className="text-fg-muted">الفيديوهات ({s.videos.length} من {s.requested}): {s.videos.map((v) => v.label).join("، ")}</p>
            {s.videos.length < s.requested ? <p className="text-warn">ما لقينا غير {s.videos.length} فيديو جاهز بالبنك.</p> : null}
            {s.passedTotal ? <p className="text-fg-muted">انتخطينا: {s.passed.map((p) => `${p.label} (${p.why})`).join("، ")}{s.passedTotal > s.passed.length ? ` وغيرها ${s.passedTotal - s.passed.length}` : ""}</p> : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" loading={busy && !s} disabled={busy || !text.trim() || !headline.trim()} onClick={() => void ask(false)}>
            شوف شو رح ينبني
          </Button>
          {s ? (
            <Button disabled={busy} loading={busy} confirm="ابعتها لموافقة المالك؟ ما بتنبني ولا بتنفتح قبل ما يوافق." onClick={() => void ask(true)}>
              ابعتها للموافقة
            </Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
