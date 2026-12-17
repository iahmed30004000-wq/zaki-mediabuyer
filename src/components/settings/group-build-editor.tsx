"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { MAX_BUILD_VIDEOS, MIN_BUILD_VIDEOS, type GroupBuildRules } from "@/core/group-build";
import { callJson } from "@/lib/call";

/** «المجموعة البديلة» (D363): how many bank videos the button «ابنِ مجموعة بديلة» puts in the new group. 5 to start; the owner's number. */
export function GroupBuildEditor({ initial, canEdit }: { initial: GroupBuildRules; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [videos, setVideos] = useState(String(initial.videos));
  const [busy, setBusy] = useState(false);
  async function save() {
    const n = Number(videos);
    if (!Number.isInteger(n)) return toast("اكتب عدد صحيح", "error");
    setBusy(true);
    try {
      const r = await callJson<{ demo?: boolean }>("/api/settings/group.build", { method: "POST", body: { value: { videos: n } } });
      toast(!r.ok ? (r.error ?? "ما انحفظ") : r.data?.demo ? "بالوضع التجريبي ما تغيّر شي" : "انحفظ ✓", !r.ok ? "error" : r.data?.demo ? "info" : "success");
      if (r.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-base text-fg-muted">زر «ابنِ مجموعة بديلة» على المجموعة الموقوفة بيبني مجموعة جديدة بنفس المنتج والصفحة والميزانية، وبياخد فيديوهات جديدة من البنك. هون بتحدد كم فيديو.</p>
      {!canEdit ? <p className="text-sm text-warn">التعديل للمالك بس.</p> : null}
      <Field label="عدد الفيديوهات بالمجموعة البديلة" hint={`من ${MIN_BUILD_VIDEOS} لـ ${MAX_BUILD_VIDEOS}`}>
        <Input dir="ltr" inputMode="numeric" value={videos} disabled={!canEdit || busy} onChange={(e) => setVideos(e.target.value)} className="w-28" />
      </Field>
      <Button loading={busy} disabled={!canEdit} onClick={() => void save()}>احفظ</Button>
    </div>
  );
}
