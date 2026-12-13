import { Num } from "@/components/mb/num";
import { FactsTable } from "@/components/ui/facts-table";
import { Pill } from "@/components/ui/pill";
import { SectionTitle } from "@/components/ui/section-title";
import { sheetSteps, sumExpectedMin } from "@/core/job-sheet";
import type { SheetActual } from "@/core/job-sheet-actual";
import type { WfGraph } from "@/core/workflow";
import type { TermKey } from "@/lib/glossary";
import { PlacesPick, type PlacesPickProps } from "./places-pick";
import { SheetEdit, type SheetEditProps } from "./sheet-edit";

/** A number of minutes with its source badge and its «ليش؟»; nothing written is «—» (never zero). */
function Mins({ value, term }: { value: number | null | undefined; term: TermKey }) {
  if (value === null || value === undefined) return <span className="text-fg-muted">—</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <Num value={value} term={term} digits={Number.isInteger(value) ? 0 : 1} />
      <span className="text-sm text-fg-muted">دقيقة</span>
    </span>
  );
}

/**
 * ورقة المهمة (D210: جوّا «وين وكيف»): البلد والمتجر والصفحات والمدة وقواعد المهمة بنصها الكامل. ورقة كل خطوة (مين بيبلّشها ولمين بتسلّم ووين بتكتب نتيجتها وكم بتاخد) بتنفتح مكانها تحت الخطوة بصفحة المهمة، والرسمة هي نفسها قطع الخطوات. اللي ما انكتب بيظهر «—»، والمدة المتوقعة مكتوبة بإيد (الموقع بيجمعها بس)، والفعلي من سجل التشغيل.
 */
export function TaskSheet({
  graph,
  rules,
  expectedMin,
  measured,
  actual,
  edit,
  place,
}: {
  graph: WfGraph;
  rules: string | null;
  expectedMin: number | null;
  /** v7 · step 2: the measured length stored on the task (the mean of its last good runs), used when nothing was typed */
  measured?: { min: number; runs: number } | null;
  actual: SheetActual;
  /** the owner's editor (null for anybody else) */
  edit: SheetEditProps | null;
  /** T10 · D174: where the task works, in words (the country and the store, the pages), and the owner's picker */
  place?: { words: string | null; pages: string[]; pick: PlacesPickProps | null };
}) {
  const steps = sheetSteps(graph);
  const total = sumExpectedMin(graph);
  const withRules = steps.filter((s) => s.rules);
  const empty = steps.every((s) => !s.startedBy && !s.handoffTo && !s.resultTo && s.expectedMin === null);

  return (
    <section aria-label="ورقة المهمة" className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle hint="خطوة خطوة: مين بيبلّش، لمين بتسلّم، ووين بتكتب النتيجة، وكم بتاخد.">ورقة المهمة</SectionTitle>
          {place?.words ? <Pill tone="info">{place.words}</Pill> : null}
        </div>
        {edit ? <SheetEdit {...edit} /> : null}
      </div>

      {empty ? <p className="text-base leading-7 text-fg-muted">الورقة لسا فاضية (افتح أي خطوة فوق بتشوفها): Claude بيعبّيها من مهامه، أو المالك من «عدّل الورقة».</p> : null}

      <FactsTable
        showEmpty
        facts={[
          { label: "البلد والمتجر", value: place?.words ?? null },
          { label: "الصفحات", value: place?.pages.length ? place.pages.join("، ") : null },
          {
            label: "المدة المتوقعة للمهمة",
            value:
              expectedMin !== null ? (
                <Mins value={expectedMin} term="sheetExpected" />
              ) : measured ? (
                <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
                  <Mins value={measured.min} term="sheetExpected" />
                  <span className="text-sm font-normal text-fg-muted">مقاسة من {measured.runs} تشغيلات</span>
                </span>
              ) : null,
          },
          {
            label: "مجموع مدة الخطوات",
            value: total.sum === null ? null : (
              <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
                <Mins value={total.sum} term="sheetExpectedSum" />
                {total.partial ? <span className="text-sm font-normal text-fg-muted">على الأقل — {total.counted} من {total.of} خطوات قالت مدتها</span> : null}
              </span>
            ),
          },
          {
            label: "الفعلي (متوسط آخر التشغيلات)",
            value: actual.job ? (
              <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
                <Mins value={actual.job.min} term="sheetActual" />
                <span className="text-sm font-normal text-fg-muted">من {actual.job.n} تشغيلات خلصت تمام</span>
              </span>
            ) : null,
          },
        ]}
      />

      <div className="space-y-2">
        <h3 className="font-display text-base font-extrabold text-fg">قواعد المهمة</h3>
        {rules ? <p className="whitespace-pre-wrap rounded-card border border-border bg-surface-1 p-4 text-base leading-7 text-fg">{rules}</p> : <p className="text-base text-fg-muted">—</p>}
        {withRules.length ? (
          <ol className="space-y-2">
            {withRules.map((s) => (
              <li key={s.id} className="rounded-card border border-border bg-surface-1 p-4">
                <p className="text-sm font-bold text-fg-muted">
                  قاعدة الخطوة <span className="tabular-nums">{s.n}</span> · {s.title}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-base leading-7 text-fg">{s.rules}</p>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {place?.pick ? <PlacesPick {...place.pick} /> : null}

    </section>
  );
}
