import { DataTable, type Column } from "@/components/ui/data-table";
import { Pill, type PillTone } from "@/components/ui/pill";
import { countsOf, type DecisionRow } from "@/core/run-decisions";

const TONE: Record<string, PillTone> = { pause: "danger", reduce: "warn", scale: "ok", create: "ok", request: "info", alarm: "warn", shown: "neutral" };

/**
 * «شو عملت الجولة» (D341): what the rules decided while this run was going — each row says what was done, to which group or ad (its product and video number), by which rule and why. A stop is red, a scale green, a note grey; the words are always beside the colour.
 * It only shows what the rules wrote down: nothing here changes anything.
 */
export function RunDecisions({ rows, cut }: { rows: readonly DecisionRow[]; cut: boolean }) {
  const cols: Column<DecisionRow>[] = [
    { key: "a", header: "شو صار", cell: (r) => <Pill tone={TONE[r.action] ?? "neutral"}>{r.actionWord}</Pill> },
    {
      key: "t",
      header: "على مين",
      cell: (r) => (
        <span className="block min-w-0">
          <span className="text-sm text-fg-muted">{r.levelWord}{r.product ? ` · ${r.product}` : ""}{r.video ? ` · ${r.video}` : ""}</span>
          <span dir="ltr" className="block truncate text-start text-base font-semibold text-fg">{r.name}</span>
        </span>
      ),
    },
    { key: "r", header: "أي قاعدة", cell: (r) => r.ruleTitle },
    { key: "w", header: "ليش", cell: (r) => <span className="text-base text-fg">{r.why}{!r.proposed && r.action !== "shown" ? " — تنبيه بس، ما انبعت شي" : ""}</span> },
  ];
  const counts = countsOf(rows);
  return (
    <section aria-label="شو عملت الجولة" data-tour="run-decisions" className="space-y-3">
      <h2 className="text-lg font-extrabold text-fg">شو عملت الجولة</h2>
      {rows.length ? (
        <>
          <p className="text-base text-fg-muted">{counts.map((c) => `${c.word} ${c.n}`).join(" · ")}</p>
          <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} label="قرارات الجولة" />
          {cut ? <p className="text-base text-fg-muted">القرارات أكتر من اللي انعرض: أول {rows.length}.</p> : null}
        </>
      ) : (
        <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">ما في قرار مسجّل من القواعد بوقت هالتشغيل (إذا هي جولة قواعد، يعني ما لقت شي تعمل فيه أو القواعد مطفية).</p>
      )}
    </section>
  );
}
