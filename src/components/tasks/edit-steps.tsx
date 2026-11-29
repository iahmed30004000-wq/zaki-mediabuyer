"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { VersionsSheet } from "@/components/tasks/versions-sheet";
import { draftGraph, graphToSteps, settleLayout, validateSteps, type DraftStep } from "@/core/job-draft";
import type { Executor, WfGraph } from "@/core/workflow";
import { graphDiff, isChanged } from "@/core/workflow-edit";
import { callJson } from "@/lib/call";
import { PieceBuilder } from "./piece-builder";
import { pieceContext, starterCatalog } from "@/core/pieces";
import type { PieceCatalog } from "@/server/lego";

interface Saved {
  ok?: boolean;
  demo?: boolean;
}

/**
 * «تعديل الخطوات» (docs/rebuild-v6/02-screens.md §3.8): the same blocks as «ركّبها», filled from the drawing the job has. A block that came from a node and was not touched stays that node (its id,
 * who does it, its badge, its switch); the save sends the new drawing with the version this page was loaded with, so a save made meanwhile is not written over («حدا عدّلها قبلك»).
 * Every save is a new version; the old ones are in «النسخ السابقة» in the «⋯», and one opened from there is only a draft until it is saved.
 */
export function EditSteps({ jobKey, jobName, version, graph, executor, demo, catalog = starterCatalog(), triggerLabel = "", jobDoerName }: { jobKey: string; jobName: string; version: number; graph: WfGraph; executor: Executor; demo: boolean; catalog?: PieceCatalog; triggerLabel?: string; jobDoerName?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  // the steps carry their own node id and their own switch, so a step that moves is still the node it came from
  const read = (g: WfGraph): DraftStep[] | null => {
    const r = graphToSteps(g);
    return r.ok ? r.steps.map((st, i) => ({ ...st, nodeId: r.ids[i]!, off: r.off[i] })) : null;
  };
  const first = useMemo(() => read(graph) ?? [], [graph]);
  const [base, setBase] = useState<WfGraph>(graph);
  const [steps, setSteps] = useState<DraftStep[]>(first);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState(false);

  const next = useMemo(() => settleLayout(graph, draftGraph(steps, { executor, triggerLabel: "", keep: { base, ids: steps.map((st) => st.nodeId ?? null) } })), [steps, base, graph, executor]);
  const dirty = useMemo(() => isChanged(graphDiff(graph, next)), [graph, next]);

  const change = (f: () => void) => {
    setError(null);
    f();
  };

  const save = async () => {
    const check = validateSteps(steps, pieceContext(catalog));
    if (!check.ok) return setError(check.message);
    if (!steps.length) return setError("ضيف خطوة وحدة على الأقل");
    setSaving(true);
    try {
      const r = await callJson<Saved>(`/api/workflow/${encodeURIComponent(jobKey)}`, { method: "PATCH", body: { graph: next, baseVersion: version } });
      if (!r.ok) return setError(r.status === 409 ? "حدا عدّلها قبلك — حدّث الصفحة" : (r.error ?? "صار خطأ"));
      if (r.data?.demo) return toast("بالوضع التجريبي ما انحفظ شي", "info");
      toast("تمّت ✓ — انحفظت نسخة جديدة من الخطوات", "success");
      router.push(`/tasks/${encodeURIComponent(jobKey)}`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-extrabold text-fg">تعديل الخطوات</h2>
          <p className="truncate text-base text-fg-muted">{jobName}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton aria-label="المزيد" title="المزيد">
              <Ellipsis className="size-5" aria-hidden />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setVersions(true)}>النسخ السابقة</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/tasks/${encodeURIComponent(jobKey)}/edit?view=board`}>لوحة الرسم (متقدّم)</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <section data-tour="steps" className="space-y-3 rounded-2xl border border-border bg-surface-1 p-4">
        <PieceBuilder
          steps={steps}
          onChange={(next) => {
            setError(null);
            setSteps(next);
          }}
          catalog={catalog}
          trigger={triggerLabel ? { label: triggerLabel, onTap: () => router.push(`/tasks/${encodeURIComponent(jobKey)}#when`) } : undefined}
          jobDoerName={jobDoerName}
          dockClass="bottom-44 md:bottom-28"
        />
      </section>

      <div data-tour="save" className="sticky bottom-20 z-10 space-y-2 rounded-2xl border border-border bg-surface-1/95 p-3 backdrop-blur md:bottom-4">
        {error ? (
          <p role="alert" className="text-base font-semibold text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-base text-fg-muted">{dirty ? "فيه تعديلات ما انحفظت. كل حفظ بيعمل نسخة جديدة، والقديمة بتضل." : "ما تغيّر شي لسا."}</p>
          <Button size="lg" loading={saving} disabled={!dirty} onClick={save}>
            احفظ
          </Button>
        </div>
      </div>

      <VersionsSheet
        open={versions}
        onClose={() => setVersions(false)}
        workflowKey={jobKey}
        canEdit
        demo={demo}
        onLoad={(g) => {
          const read2 = read(g);
          if (!read2) return toast("النسخة هاي مش خط واحد — فما بتنفتح كقطع", "error");
          setBase(g);
          setSteps(read2);
          setError(null);
          setVersions(false);
          toast("فتحتها كمسودة — اضغط «احفظ» لتعمل منها نسخة جديدة", "info");
        }}
      />
    </div>
  );
}
