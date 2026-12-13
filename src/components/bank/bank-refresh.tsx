"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { safeFetch } from "@/lib/call";

/** «حدّث الآن»: asks the site to build the bank table once more (the sheets are only read). At most one try every ten minutes. */
export function BankRefresh() {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await safeFetch("/api/bank/refresh", { method: "POST" });
          const b = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string | null };
          if (!r.ok || !b.ok) return toast(b.error ?? "ما انبنى الجدول", "error");
          toast("انبنى الجدول", "success");
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      حدّث الآن
    </Button>
  );
}
