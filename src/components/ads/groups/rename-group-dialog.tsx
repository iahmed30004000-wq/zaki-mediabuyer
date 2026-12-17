"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { renameProblem, NAME_SHAPE } from "@/core/group-rename";
import { callJson } from "@/lib/call";

/**
 * «غيّر الاسم» (D365): the new name of an ad group. The site reads the page and the concept out of the name, so a name that does not read is refused here with the shape it wants, before anything is sent. The press asks once («متأكد؟») and sends ONE change
 * that waits for a person's approval on the site; Meta is written only after it, then read back.
 */
export function RenameGroupDialog({ adSetId, current, onClose }: { adSetId: string; current: string; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // the local check (the server checks again, with the campaign's other names)
  const local = renameProblem({ current, next: name, siblings: [] });

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await callJson<{ demo?: boolean; state?: string }>("/api/ads/groups/rename", { method: "POST", body: { adSetId, name } });
      if (!r.ok) return setError(r.error ?? "صار خطأ، جرّب كمان مرة");
      toast(r.data?.demo ? "بالوضع التجريبي ما انغيّر شي" : r.data?.state === "pending_approval" ? "انبعت لموافقة: الاسم بيتغيّر بميتا بعد الموافقة" : "انسجّل كاقتراح: حسابك بمستوى مستشار، ما بيتنفّذ", "success");
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="غيّر اسم المجموعة" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-base text-fg-muted">الموقع بيقرا الصفحة والمفهوم من الاسم، فلازم يضل بصيغتو: <span dir="ltr" className="font-bold text-fg">{NAME_SHAPE}</span>. التغيير بيستنى موافقة، وبعدها بيتكتب بميتا وبيتقرا من جديد للتأكد.</p>
        <Field label="الاسم الحالي">
          <p dir="ltr" className="break-all text-base text-fg-muted">{current}</p>
        </Field>
        <Field label="الاسم الجديد" error={name !== current ? local : null}>
          <Input dir="ltr" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />
        </Field>
        {error ? <p className="rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg" role="status">{error}</p> : null}
        <Button loading={busy} disabled={busy || !!local} confirm="ابعت تغيير الاسم للموافقة؟" onClick={() => void send()}>
          ابعت للموافقة
        </Button>
      </div>
    </Modal>
  );
}
