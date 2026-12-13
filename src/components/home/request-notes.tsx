"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Num } from "@/components/mb/num";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";

async function press(action: "close_all" | "keep" | "told", until?: string) {
  return callJson<{ closed?: number; refused?: number; left?: number; kept?: number }>("/api/approvals/old", { method: "POST", body: { action, ...(until ? { until } : {}) } });
}

/** «طلبات قديمة: N» — requests made before a request had an end, already past it. The deploy closes none of them: the owner closes them all, or keeps them. */
export function OldRequestsCard({ count, drawnAt }: { count: number; drawnAt: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<null | "close_all" | "keep">(null);
  const run = async (a: "close_all" | "keep") => {
    setBusy(a);
    try {
      const r = await press(a, drawnAt);
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      if (a === "keep") toast("خليناها متل ما هي", "success");
      else if (r.data?.left) toast(`سكّرنا ${r.data.closed ?? 0}، وضل ${r.data.left}: دوس كمان مرة`, "info");
      else toast(`سكّرنا ${r.data?.closed ?? 0}${r.data?.refused ? ` · ${r.data.refused} مش إلك` : ""}`, "success");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };
  return (
    <Panel className="space-y-3 border-warn/40">
      <h2 className="text-base font-bold text-fg">
        طلبات قديمة: <Num value={count} term="oldRequests" />
      </h2>
      <p className="text-base text-fg-muted">طلبات قرار انفتحت من قبل ما يصير إلها نهاية، وانتهى يومها. لا شي بينسكّر لحاله. «سكّرها كلها» بيقفل بس اللي قدّام (حتى {drawnLabel(drawnAt)}) من غير ما يوافق على شي.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" loading={busy === "close_all"} disabled={busy !== null} confirm="متأكد؟" onClick={() => run("close_all")}>
          سكّرها كلها
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "keep"} disabled={busy !== null} onClick={() => run("keep")}>
          خلّيها
        </Button>
      </div>
    </Panel>
  );
}

const drawnLabel = (iso: string) => new Date(iso).toLocaleString("ar-JO", { timeZone: "Asia/Amman", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

/** Once, the morning after: what ended without a decision (nothing was done or sent for it). */
export function EndedNote({ count, names }: { count: number; names: string[] }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <Panel className="space-y-2">
      <p className="text-base text-fg">
        انتهت بلا قرار: <Num value={count} term="endedNoDecisionWeek" /> — {names.join(" · ")}. ما انعمل ولا انبعت شي.
      </p>
      <Button
        size="sm"
        variant="ghost"
        onClick={async () => {
          setHidden(true);
          await press("told");
          router.refresh();
        }}
      >
        تمام
      </Button>
    </Panel>
  );
}
