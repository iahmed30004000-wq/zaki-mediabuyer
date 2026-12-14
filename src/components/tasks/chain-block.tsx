import { ArrowDown } from "lucide-react";
import { Panel } from "@/components/mb/section";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import type { ChainPlace, ChainResult, ChainStep, ChainValue } from "@/core/job-chain";

/**
 * «السلسلة» at the top of a task's page (owner's drawing 14/12): the whole task as one vertical chain, phone first — head, the steps with an arrow between, the rules, then the result and where it shows with a link.
 * Everything comes from the sheet that already exists; what nobody wrote is grey «ناقص: …», never filled in. Everything else on the page stays below.
 */
export interface TaskChainData {
  name: string;
  on: boolean;
  schedule: string | null;
  countries: string | null;
  steps: ChainStep[];
  rules: { shown: string[]; more: string[] } | null;
  result: ChainResult | null;
  places: ChainPlace[];
}

const Field = ({ label, v }: { label: string; v: ChainValue }) => (
  <p className="m-0 flex flex-wrap gap-x-2 text-base">
    <span className="text-fg-muted">{label}</span>
    {v.missing !== undefined ? <span className="text-fg-muted">{v.missing}</span> : <span className="min-w-0 [overflow-wrap:anywhere] text-fg">{v.text}</span>}
  </p>
);

const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
const mark = (n: number): string => (n >= 1 && n <= CIRCLED.length ? CIRCLED[n - 1]! : `${n}.`);

export function ChainBlock({ chain }: { chain: TaskChainData }) {
  const { steps, rules, result, places } = chain;
  return (
    <Panel className="space-y-4" id="chain">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-lg font-bold text-fg">{chain.name}</h2>
          <Pill tone={chain.on ? "ok" : "neutral"}>{chain.on ? "شغّالة" : "موقوفة"}</Pill>
        </div>
        <p className="m-0 text-base text-fg-muted">
          {[chain.schedule ? `الموعد: ${chain.schedule}` : "الموعد: —", chain.countries ? `البلدان: ${chain.countries}` : "البلدان: —"].join(" · ")}
        </p>
      </div>

      {steps.length ? (
        <ol className="m-0 list-none space-y-2 p-0">
          {steps.map((s, i) => (
            <li key={s.id} className="space-y-2">
              <div className={cn("space-y-1 rounded-card border border-border bg-surface-2 p-3", s.off ? "opacity-60" : "")}>
                <p className="m-0 text-base font-bold text-fg">
                  {mark(s.n)} {s.title}
                  {s.off ? <span className="font-normal text-fg-muted"> · موقوفة</span> : null}
                </p>
                <Field label="مين:" v={s.who} />
                <Field label="استلم:" v={s.receives} />
                <Field label="شو:" v={s.what} />
                <Field label="بيسلّم لـ:" v={s.handsTo} />
              </div>
              {i < steps.length - 1 ? <ArrowDown aria-hidden className="mx-auto size-5 text-fg-muted" /> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 text-base text-fg-muted">ما في خطوات مكتوبة للمهمة لسا.</p>
      )}

      <div className="space-y-1">
        <h3 className="m-0 text-base font-bold text-fg">📋 القواعد</h3>
        {rules ? (
          <>
            <ul className="m-0 list-none space-y-1 p-0">
              {rules.shown.map((l, i) => (
                <li key={i} className="break-words text-base text-fg">
                  {l}
                </li>
              ))}
            </ul>
            {rules.more.length ? (
              <details>
                <summary className="min-h-11 cursor-pointer text-base font-medium text-accent">كمان {rules.more.length === 1 ? "سطر" : "أسطر"}</summary>
                <ul className="m-0 mt-1 list-none space-y-1 p-0">
                  {rules.more.map((l, i) => (
                    <li key={i} className="break-words text-base text-fg">
                      {l}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : (
          <p className="m-0 text-base text-fg-muted">ناقص: قواعد المهمة</p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="m-0 text-base font-bold text-fg">🏁 النتيجة</h3>
        {result ? (
          <div className="space-y-1">
            <p className="m-0 text-base text-fg">
              {result.live ? "التشغيل الحالي" : "آخر تشغيل"}: {result.at ?? "—"} · {result.word}
            </p>
            {result.summary ? <p className="m-0 break-words text-base text-fg">{result.summary}</p> : <p className="m-0 text-base text-fg-muted">{result.live ? "—" : "ناقص: ملخص التشغيل"}</p>}
            {result.proofs.length ? (
              <ul className="m-0 list-none space-y-1 p-0">
                {result.proofs.map((p, i) => (
                  <li key={i} className="break-words text-base text-fg">
                    <span className="text-fg-muted">إثبات «{p.title}»: </span>
                    {p.proof}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-base text-fg-muted">{result.live ? "—" : "ناقص: إثبات"}</p>
            )}
          </div>
        ) : (
          <p className="m-0 text-base text-fg-muted">ما اشتغلت لسا</p>
        )}
        <div className="space-y-1">
          <p className="m-0 text-base font-bold text-fg">وين بتنعرض:</p>
          {places.length ? (
            <ul className="m-0 list-none space-y-1 p-0">
              {places.map((p, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2 text-base">
                  <span className="min-w-0 [overflow-wrap:anywhere] text-fg">
                    {p.kind}: {p.name}
                  </span>
                  {p.gap ? <span className="text-fg-muted">{p.gap}</span> : null}
                  {p.link ? (
                    <a href={p.link} target={p.link.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">
                      {p.host ? `${p.host} ←` : "الرابط ←"}
                    </a>
                  ) : p.noLink ? (
                    <span className="text-fg-muted">{p.noLink}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-base text-fg-muted">ناقص: وين بتنعرض النتيجة</p>
          )}
        </div>
      </div>
    </Panel>
  );
}
