"use client";

import { Copy } from "lucide-react";
import { AgentKeyPanel, type AgentKeyCard } from "@/components/settings/agent-key-panel";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { HermesSetup } from "@/core/agent-test";

/** No scopes here on purpose: the site gives Hermes its own scope (`mcp:hermes`, nine tools) whatever a request says. */
const HERMES: AgentKeyCard = {
  agent: "hermes",
  tokenName: "hermes",
  title: "هيرمز",
  intro: "هيرمز بيشتغل على سيرفرك. بدل ما Claude يكتب بنافذته على لابتوبك، الموقع بيحط الشغل بالطابور وهيرمز بيسحبه بمفتاحه: يخلّصه على السيرفر، يرفع النتيجة على درايف، وبيرجّع رابطها. مفتاحه بيفتح تسع أدوات بس (طلبات الفيديو، التسليمات، التسجيل، الإشعار) — ولا شي عن ميتا ولا الفلوس ولا الموافقات ولا القواعد.",
  noKey: "ما في مفتاح لهيرمز لسا.",
  confirmStop: "توقّفه؟ هيرمز ما بيقدر يسحب شغل من الموقع بعدين.",
  makeLabel: "اعمل مفتاح لهيرمز",
  freshText: "هاد المفتاح بيظهر هلأ بس. انسخه وحطه بملف إعداد هيرمز (الخطوة 1 تحت)، وما تبعته بأي محادثة. الموقع ما بيخزّنه، بيخزّن بصمته بس.",
  copiedToast: "انسخ ✓ — حطه بإعداد هيرمز هلأ",
  testNote: "هالفحص قراءة بس: ما بينبعت شي لهيرمز ولا بيتغيّر شي.",
};

/**
 * «ربط هيرمز» (D241): a key for Hermes (the server agent), and the two things Hermes needs — the block for its config file and the text its cron runs every two minutes. The card is `AgentKeyPanel`; the setup is
 * pure text from `hermesSetup` (a placeholder where the key goes, never the key).
 */
export function HermesLink({ setup }: { setup: HermesSetup }) {
  const { toast } = useToast();
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done, "success")).catch(() => undefined);
  return (
    <AgentKeyPanel card={HERMES}>
      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="min-h-11 cursor-pointer text-base font-semibold text-fg">كيف أربط هيرمز؟</summary>
        <div className="mt-2 space-y-3 text-sm leading-6 text-fg">
          <p className="font-semibold">1. بملف إعداد هيرمز على السيرفر (<span dir="ltr">~/.hermes/config.yaml</span>) ضيف هالكتلة وبدّل المفتاح بمفتاحك:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-surface-2 p-2 text-start text-sm tabular-nums">{setup.config}</pre>
          <Button size="sm" variant="secondary" onClick={() => copy(setup.config, "انسخ ✓")}><Copy className="size-3.5" /> انسخ الكتلة</Button>
          <p className="font-semibold">2. اعمل لهيرمز مهمة مجدولة كل دقيقتين (<span dir="ltr">{setup.every}</span>) بمجدوله الداخلي، ونصها هاد بالإنجليزي متل ما هو:</p>
          <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 p-2 text-start text-sm">{setup.instructions}</pre>
          <Button size="sm" variant="secondary" onClick={() => copy(setup.instructions, "انسخ ✓")}><Copy className="size-3.5" /> انسخ نص المهمة</Button>
          <p className="text-fg-muted">3. دوس «جرّب الاتصال» فوق: لما هيرمز ينادي الموقع أول مرة بيصير «مربوط». كل نداء منو مسجّل باسم «هيرمز».</p>
        </div>
      </details>
    </AgentKeyPanel>
  );
}
