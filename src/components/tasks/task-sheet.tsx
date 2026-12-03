import { Num } from "@/components/mb/num";
import { DataTable, type Column } from "@/components/ui/data-table";
import { FactsTable } from "@/components/ui/facts-table";
import { Pill } from "@/components/ui/pill";
import { SectionTitle } from "@/components/ui/section-title";
import { resultWords, sheetGaps, sheetSteps, sumExpectedMin, whoWords, type SheetStep } from "@/core/job-sheet";
import type { SheetActual } from "@/core/job-sheet-actual";
import type { TopicBook } from "@/core/telegram-topics";
import type { WfGraph } from "@/core/workflow";
import type { TermKey } from "@/lib/glossary";
import { PlacesPick, type PlacesPickProps } from "./places-pick";
import { SheetDiagram } from "./sheet-diagram";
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
 * ورقة المهمة: خطوة خطوة، مين بيبلّشها ولمين بتسلّم ووين بتكتب نتيجتها وكم بتاخد؛ وقواعد المهمة بنصها الكامل؛ والرسمة. اللي ما انكتب بيظهر «—»، والمدة المتوقعة مكتوبة بإيد (الموقع بيجمعها بس)، والفعلي من سجل التشغيل.
 */
export function TaskSheet({
  graph,
  rules,
  expectedMin,
  actual,
  names,
  book,
  edit,
  place,
}: {
  graph: WfGraph;
  rules: string | null;
  expectedMin: number | null;
  actual: SheetActual;
  names: Record<string, string>;
  /** the Telegram register (so a topic nobody wrote says «ناقص»); null: no register, nothing is said about topics */
  book: TopicBook | null;
  /** the owner's editor (null for anybody else) */
  edit: SheetEditProps | null;
  /** T10 · D174: where the task works, in words (the country and the store, the pages), and the owner's picker */
  place?: { words: string | null; pages: string[]; pick: PlacesPickProps | null };
}) {
  const steps = sheetSteps(graph);
  const total = sumExpectedMin(graph);
  const gaps = sheetGaps(graph, book);
  const gapOf = new Map(gaps.map((g) => [g.step, g.text]));
  const withRules = steps.filter((s) => s.rules);
  const columns: Column<SheetStep>[] = [
    {
      key: "step",
      header: "الخطوة",
      cell: (s) => (
        <span className="inline-flex flex-wrap items-center gap-x-2">
          <span>
            <span className="tabular-nums">{s.n}</span> · {s.title}
          </span>
          {s.off ? <Pill>مطفية</Pill> : null}
        </span>
      ),
    },
    { key: "by", header: "مين بيبلّشها", cell: (s) => whoWords(s.startedBy, names) },
    { key: "to", header: "لمين بتسلّم", cell: (s) => whoWords(s.handoffTo, names) },
    {
      key: "result",
      header: "وين بتكتب النتيجة",
      cell: (s) => (
        <span className="block">
          {resultWords(s.resultTo)}
          {gapOf.get(s.id) ? <span className="block text-sm font-semibold text-warn">{gapOf.get(s.id)}</span> : null}
        </span>
      ),
    },
    { key: "exp", header: "المدة المتوقعة", cell: (s) => <Mins value={s.type === "trigger" ? null : s.expectedMin} term="sheetExpected" /> },
    { key: "act", header: "الفعلي", cell: (s) => <Mins value={s.type === "trigger" ? null : actual.steps[s.id]?.min} term="sheetActualStep" /> },
  ];
  const empty = steps.every((s) => !s.startedBy && !s.handoffTo && !s.resultTo && s.expectedMin === null);

  return (
    <section data-tour="sheet" aria-label="ورقة المهمة" className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle hint="خطوة خطوة: مين بيبلّش، لمين بتسلّم، ووين بتكتب النتيجة، وكم بتاخد.">ورقة المهمة</SectionTitle>
          {place?.words ? <Pill tone="info">{place.words}</Pill> : null}
        </div>
        {edit ? <SheetEdit {...edit} /> : null}
      </div>

      <DataTable columns={columns} rows={steps} rowKey={(s) => s.id} label="ورقة المهمة خطوة خطوة" />
      {empty ? <p className="text-base leading-7 text-fg-muted">الورقة لسا فاضية: Claude بيعبّيها من مهامه، أو المالك من «عدّل الورقة».</p> : null}

      <FactsTable
        showEmpty
        facts={[
          { label: "البلد والمتجر", value: place?.words ?? null },
          { label: "الصفحات", value: place?.pages.length ? place.pages.join("، ") : null },
          { label: "المدة المتوقعة للمهمة", value: <Mins value={expectedMin} term="sheetExpected" /> },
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

      <div className="space-y-2">
        <h3 className="font-display text-base font-extrabold text-fg">الرسمة</h3>
        <SheetDiagram graph={graph} />
      </div>
    </section>
  );
}
