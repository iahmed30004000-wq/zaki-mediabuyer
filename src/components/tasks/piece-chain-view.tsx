"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Character, type CharacterKind } from "@/components/ui/character";
import { Piece, PieceChain, WordChip, type PieceFamily, type PieceState } from "@/components/ui/piece";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { FREE_PIECE, isPieceKey, pieceContext, pieceDef, pieceVerb, sentenceSegments, starterCatalog } from "@/core/pieces";
import { bestActor, cutFor } from "@/core/doer";
import { stepOrder, type WfGraph, type WfNode } from "@/core/workflow";
import { TYPE_AR } from "@/core/workflow-edit";
import { callJson } from "@/lib/call";
import { metricLabel } from "@/lib/glossary";
import { SET_KEYS } from "@/core/numbers";
import type { PieceCatalog } from "@/server/lego";
import { sentenceNodes, toneOf } from "./piece-words";

/** The owner's word for each number of the site (a chain says «احسب الطلبات الداخلة», never the key). */
const METRIC_WORDS: Record<string, string> = Object.fromEntries(SET_KEYS.map((k) => [k, metricLabel(k)]));

/**
 * THE CHAIN OF A TASK, AS IT IS (docs/lego/SPEC.md · L2): a start piece and the pieces in the order they run, each with its words (not editable here), its doer, and — for a run that is going or
 * the last one — a live state: running, done, stopped, waiting for the owner. A tap on a piece (the owner's) opens its switch; «عدّل الخطوات» is the builder. A drawing that is not a plain line is
 * listed in the order it was drawn, as free-text pieces, read only — as it always was.
 */
export function PieceChainView({ graph, jobKey, catalog = starterCatalog(), states = {}, owner = false, triggerLabel, onTrigger, numbers = {}, results = {} }: { results?: Record<string, string>; numbers?: Record<string, string | number | null>; graph: WfGraph; jobKey: string; catalog?: PieceCatalog; states?: Record<string, PieceState>; owner?: boolean; triggerLabel?: string; onTrigger?: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const ctx = pieceContext(catalog, METRIC_WORDS);
  const nodes = stepOrder(graph).filter((n) => n.type !== "trigger");
  const trigger = graph.nodes.find((n) => n.type === "trigger");
  const [open, setOpen] = useState<WfNode | null>(null);
  const [busy, setBusy] = useState(false);

  const systemName = (key: string) => catalog.systems.find((x) => x.key === key)?.name ?? key;
  // who carries a node out: the one it names, or — for a piece nobody was chosen for — the one the site would pick; and the system he cannot reach (the red ring)
  const doerOf = (n: WfNode): { name: string; kind: CharacterKind; key: string; auto: boolean; cutFrom: string | null } | null => {
    const named = n.assignee ? { key: n.assignee, kind: (n.executor === "person" ? "person" : n.assignee === "site" ? "site" : "agent") as "person" | "site" | "agent" } : null;
    const piece = n.piece && isPieceKey(n.piece) ? n.piece : null;
    const pick = piece ? bestActor({ key: piece, slots: n.slots }, { actors: catalog.actors.map((a) => ({ key: a.key, kind: a.kind, active: true, thinks: a.thinks, deskOrder: a.deskOrder })), reach: catalog.reach }, named) : null;
    const d = pick?.doer ?? named;
    if (!d) return null;
    const found = catalog.actors.find((a) => a.key === d.key);
    return { key: d.key, name: d.key === "site" ? "الموقع" : d.key === "owner" ? "المالك" : (found?.name ?? d.key), kind: d.key === "owner" ? "owner" : d.kind === "person" ? "person" : "agent", auto: !named, cutFrom: cutFor(d, { slots: n.slots }, catalog.reach) };
  };

  return (
    <>
      <PieceChain socket="surface-1" className="gap-5">
        <Piece family="start" icon={PIECE_ICONS.Sun!} verb="إيمتى" joint={nodes.length ? "bottom" : "none"} onTap={onTrigger} label={`إيمتى: ${triggerLabel ?? trigger?.label ?? ""}`}>
          <WordChip onClick={onTrigger}>{triggerLabel ?? trigger?.label ?? "…"}</WordChip>
        </Piece>
        {nodes.map((n, i) => {
          const def = (n.piece && isPieceKey(n.piece) ? pieceDef(n.piece) : undefined) ?? FREE_PIECE;
          const legacy = def.key === "free";
          const family: PieceFamily = legacy ? "legacy" : (def.family as PieceFamily);
          const state: PieceState = n.disabled ? "off" : (states[n.id] ?? "resting");
          const who = legacy && !n.assignee ? null : doerOf(n);
          let verb: string;
          let children: React.ReactNode;
          let tail: React.ReactNode;
          if (legacy) {
            verb = TYPE_AR[n.type] ?? "خطوة";
            children = <WordChip>{n.label}</WordChip>;
          } else {
            verb = pieceVerb(def.key);
            const { main, tail: tl } = sentenceSegments({ key: def.key, slots: n.slots, otherwise: n.otherwise }, ctx);
            const chip = (_s: unknown, _v: string | null, display: string) => <WordChip>{display}</WordChip>;
            children = sentenceNodes(main, verb, chip);
            if (tl) tail = sentenceNodes(tl, "", chip);
          }
          return (
            <Piece
              key={n.id}
              family={family}
              icon={PIECE_ICONS[def.icon] ?? PIECE_ICONS.Type!}
              verb={verb}
              state={state}
              result={results[n.id]}
              joint={i < nodes.length - 1 ? "both" : "top"}
              tail={tail}
              badge={numbers[n.id] != null ? String(numbers[n.id]) : undefined}
              onTap={owner ? () => setOpen(n) : undefined}
              doer={who ? <Character kind={who.kind} tone={toneOf(who.key)} state={who.cutFrom ? "cut" : state === "running" ? "working" : state === "waiting" ? "waiting" : "ready"} size={32} /> : undefined}
              doerCut={!!who?.cutFrom}
              doerLabel={who ? `${who.auto ? "الأنسب: " : ""}${who.name}${who.cutFrom ? ` — مقطوع عن ${systemName(who.cutFrom)}` : ""}` : undefined}
              label={`${i + 1}. ${n.label}`}
            >
              {children}
            </Piece>
          );
        })}
      </PieceChain>

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent>
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle className="text-base leading-7">{open.label}</SheetTitle>
                <SheetDescription className="sr-only">تحكّم بالقطعة</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-3">
                <label className="flex min-h-12 items-center justify-between gap-3 text-base font-semibold">
                  <span>{open.disabled ? "مطفية — اضغط لتشغّلها" : "شغّالة — اضغط لتطفّيها"}</span>
                  <Switch
                    checked={!open.disabled}
                    disabled={busy}
                    label={open.disabled ? "شغّل القطعة" : "طفّي القطعة"}
                    onCheckedChange={async (on) => {
                      setBusy(true);
                      try {
                        const r = await callJson<{ demo?: boolean }>(`/api/jobs/${encodeURIComponent(jobKey)}/steps/${encodeURIComponent(open.id)}`, { method: "POST", body: { enabled: on } });
                        if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
                        if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
                        toast(on ? "اشتغلت القطعة" : "انطفت القطعة", "success");
                        setOpen(null);
                        router.refresh();
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                </label>
                <Link href={`/tasks/${encodeURIComponent(jobKey)}/edit`} className="inline-flex min-h-12 items-center text-base font-semibold text-info hover:underline">
                  عدّل الخطوات
                </Link>
              </SheetBody>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
