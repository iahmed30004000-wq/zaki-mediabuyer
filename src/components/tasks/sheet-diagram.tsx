import { diagramOf } from "@/core/job-sheet-diagram";
import type { WfGraph } from "@/core/workflow";
import { cn } from "@/lib/utils";

const EDGE: Record<string, string> = { trigger: "stroke-info", approval: "stroke-warn", step: "stroke-border", condition: "stroke-border", wait: "stroke-border", notify: "stroke-border" };

/**
 * رسمة المهمة: الخطوات تحت بعض بترتيب الشغل، كل وحدة بمربع برقمها، وخط من كل خطوة للي بعدها. خط بيقفز (متل «لا») بيطلع على جنب. عمود واحد بعرض الجوال: ما بتحتاج تكبّر ولا تسحب. الرقم هو نفس رقم الخطوة بالجدول.
 */
export function SheetDiagram({ graph, className }: { graph: WfGraph; className?: string }) {
  const d = diagramOf(graph);
  if (!d.boxes.length) return null;
  return (
    <svg viewBox={`0 0 ${d.width} ${d.height}`} role="img" aria-label={`رسمة المهمة: ${d.boxes.length} خطوة بترتيبها`} className={cn("mx-auto block h-auto w-full max-w-md", className)} focusable="false">
      <defs>
        <marker id="sheet-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-fg-muted" />
        </marker>
      </defs>
      {d.lines.map((l) => (
        <g key={l.key}>
          <path d={l.d} className="fill-none stroke-fg-muted" strokeWidth={1.5} markerEnd="url(#sheet-arrow)" />
          {l.label ? (
            <text x={l.lx} y={l.ly} className="fill-fg-muted text-sm font-semibold" textAnchor={l.anchor}>
              {l.label}
            </text>
          ) : null}
        </g>
      ))}
      {d.boxes.map((b) => (
        <g key={b.id} className={cn(b.off && "opacity-50")}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className={cn("fill-surface-1", EDGE[b.type] ?? "stroke-border")} strokeWidth={b.type === "trigger" || b.type === "approval" ? 2 : 1.5} strokeDasharray={b.off ? "5 4" : undefined} />
          <circle cx={b.x + b.w - 22} cy={b.y + b.h / 2} r={13} className="fill-surface-2" />
          <text x={b.x + b.w - 22} y={b.y + b.h / 2 + 5} className="fill-fg text-sm font-bold" textAnchor="middle">
            {b.n}
          </text>
          {b.lines.map((t, i) => (
            <text key={i} x={b.x + (b.w - 44) / 2} y={b.y + (b.lines.length === 1 ? b.h / 2 + 5 : b.h / 2 - 4 + i * 20)} className="fill-fg text-sm font-semibold" textAnchor="middle" direction="rtl">
              {t}
            </text>
          ))}
        </g>
      ))}
    </svg>
  );
}
