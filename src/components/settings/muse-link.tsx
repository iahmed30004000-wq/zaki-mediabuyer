"use client";

import { Copy } from "lucide-react";
import { AgentKeyPanel, type AgentKeyCard } from "@/components/settings/agent-key-panel";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { MuseExamples } from "@/core/agent-test";

/** What Muse may call: read the tasks, write its runs, ask the owner, make tasks, take the stopped ones. Not the ad numbers (push) — that door stays Claude's. */
const MUSE_SCOPES = ["mcp:read", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff"];

const MUSE: AgentKeyCard = {
  agent: "muse",
  tokenName: "ميوز",
  scopes: MUSE_SCOPES,
  title: "ميوز",
  intro: "ميوز بيشتغل بالمتصفح (واتساب، تيمو، صفحات فيسبوك). الموقع ما بيقدر يناديه، فميوز هو اللي بينادي الموقع: بأول كل مهمة وبآخرها. من غير مفتاح ما في ولا تسجيل، وبتبين المهام كإنها «فاتت».",
  noKey: "ما في مفتاح لميوز لسا.",
  confirmStop: "توقّفه؟ ميوز ما بيقدر يسجّل بعدين.",
  makeLabel: "اعمل مفتاح لميوز",
  freshText: "هاد المفتاح بيظهر هلأ بس. انسخه وحطه عند ميوز، وما تبعته بأي محادثة. الموقع ما بيخزّنه، بيخزّن بصمته بس.",
  copiedToast: "انسخ ✓ — حطه عند ميوز هلأ",
  testNote: "هالفحص قراءة بس: ما بينبعت شي لميوز ولا بيتغيّر شي.",
};

/**
 * «ربط ميوز» (T4 · D139): a key for Muse made here, the two calls Muse must make on every task (one at the start, one at the end), and «جرّب الاتصال». The card itself is `AgentKeyPanel` (D241:
 * the same card now serves Hermes too); this file holds only what is Muse's.
 */
export function MuseLink({ examples }: { examples: MuseExamples }) {
  const { toast } = useToast();
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done, "success")).catch(() => undefined);
  return (
    <AgentKeyPanel card={MUSE}>
      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">كيف ميوز بيسجّل؟</summary>
        <div className="mt-2 space-y-3 text-sm leading-6 text-fg">
          <p>على كل مهمة، بأولها: <span dir="ltr">log_run</span> بـ <span dir="ltr">status: running</span>، وبآخرها نفس النداء بنفس <span dir="ltr">ref</span> و<span dir="ltr">status: ok</span> (أو <span dir="ltr">failed</span> مع سبب). الـ<span dir="ltr">ref</span> ثابت للتشغيلة، و<span dir="ltr">scheduled_for</span> موعدها، وإلا بتنكتب «فاتت».</p>
          <p className="font-semibold">إذا ميوز بيتّصل كموصّل (MCP):</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.mcp}</pre>
          <p className="font-semibold">أو نداء عادي (HTTP) — بالأول:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.start}</pre>
          <p className="font-semibold">وبالآخر:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{examples.end}</pre>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => copy(`${examples.start}\n\n${examples.end}`, "انسخ ✓")}><Copy className="size-3.5" /> انسخ المثالين</Button>
          </div>
          <p className="text-fg-muted">بدّل «حط_المفتاح_هون» بالمفتاح اللي بيطلع فوق، و«JOB_KEY» بمفتاح المهمة من <span dir="ltr">get_jobs</span>. مهمة بلا ref بتنرفض.</p>
        </div>
      </details>
    </AgentKeyPanel>
  );
}
