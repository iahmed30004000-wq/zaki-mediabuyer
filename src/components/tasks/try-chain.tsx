"use client";

import { useState } from "react";
import { CircleCheck, FlaskConical, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { callJson } from "@/lib/call";
import { cn } from "@/lib/utils";
import type { DryStep } from "@/core/piece-run";

const HOW: Record<DryStep["how"], string> = { site: "الموقع بينفّذها", handoff: "بتنسلّم", approval: "بانتظار قرارك", trigger: "البداية" };
const LINK: Record<string, string> = { ok: "الوصلة شغّالة", limited: "الوصلة بحدود", cut: "الوصلة مقطوعة", unknown: "ما حدا بلّغ عن الوصلة" };


/** The answer of a dry run, as a list: ready or not, then each piece with who, from where, the rules and what is missing. */
export function DryList({ out }: { out: { steps: DryStep[]; ready: boolean } }) {
  return (
    <>
                <p className={cn("flex items-center gap-2 text-base font-bold", out.ready ? "text-ok" : "text-warn")}>
                  {out.ready ? <CircleCheck className="size-5" aria-hidden /> : <TriangleAlert className="size-5" aria-hidden />}
                  {out.ready ? "كل شي جاهز" : "في شي ناقص"}
                </p>
                <ol className="m-0 list-none space-y-2 p-0">
                  {out.steps.map((s, i) => (
                    <li key={s.id} className="space-y-1 rounded-xl border border-border bg-surface-1 p-3">
                      <p className="text-base font-semibold leading-7">
                        {i + 1}. {s.line}
                      </p>
                      {s.how !== "trigger" ? (
                        <p className="text-sm text-fg-muted">
                          {s.who ? `${s.who} — ` : ""}
                          {HOW[s.how]}
                          {s.from ? ` · من ${s.from}` : ""}
                          {s.link ? ` · ${LINK[s.link]}` : ""}
                        </p>
                      ) : s.from ? (
                        <p className="text-sm text-fg-muted">المصدر: {s.from}</p>
                      ) : null}
                      {s.how === "approval" ? (
                        <p className="text-sm text-fg-muted">رح يطلع لك قرار بزرّين (موافق / رفض) وبتستنى جوابك. وإذا رفضت: {s.ifNo ?? "وقّف"}</p>
                      ) : null}
                      {s.rules.map((r) => (
                        <p key={r} className="text-sm text-fg-muted">
                          قاعدة: {r}
                        </p>
                      ))}
                      {s.missing.map((m) => (
                        <p key={m} className="text-sm font-semibold text-warn">
                          ناقص: {m}
                        </p>
                      ))}
                    </li>
                  ))}
                </ol>
    </>
  );
}

/** «جرّبها»: a dry run that touches nothing — for each piece who would do it, from where, which rules apply and what is missing. */
export function TryChain({ jobKey }: { jobKey: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ steps: DryStep[]; ready: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async () => {
    setOpen(true);
    setBusy(true);
    setProblem(null);
    try {
      const r = await callJson<{ steps: DryStep[]; ready: boolean }>(`/api/workflow/${encodeURIComponent(jobKey)}/try`, { method: "POST" });
      if (!r.ok || !r.data) return setProblem(r.error ?? "ما قدرنا نجرّبها");
      setOut(r.data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => void run()}>
        <FlaskConical className="size-5" aria-hidden /> جرّبها
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>جرّبها (بلا ما نلمس شي)</SheetTitle>
            <SheetDescription>لكل قطعة: مين بينفّذها، من وين، شو القواعد، وشو ناقص. ما بنبعت ولا بنغيّر شي.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-3">
            {busy ? <p className="text-base text-fg-muted">عم نجرّب…</p> : null}
            {problem ? (
              <p role="alert" className="rounded-xl border border-danger p-3 text-base font-semibold text-danger">
                {problem}
              </p>
            ) : null}
            {out ? <DryList out={out} /> : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
