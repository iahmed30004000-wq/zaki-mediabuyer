"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";

/** «مش إلنا» beside a campaign in «صرف بلا منتج» (D359): the owner says it is somebody else's, so its spend leaves his numbers. Asks first; nothing in Meta changes; the owner puts it back from the same place in the settings. */
export function NotOursButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await callJson("/api/campaigns/" + encodeURIComponent(id) + "/hidden", { method: "POST", body: { hidden: true } });
      if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      toast("شلنا الحملة من أرقامك", "success");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" variant="ghost" disabled={busy} confirm={`«${name}» مش إلك؟ صرفها بيطلع من أرقامك (ما بيتغيّر شي بميتا).`} onClick={() => void go()}>
      مش إلنا
    </Button>
  );
}
