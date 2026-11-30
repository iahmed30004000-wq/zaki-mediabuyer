"use client";

import { useState } from "react";
import { PieceBuilder } from "@/components/tasks/piece-builder";
import { pieceStep, type DraftStep } from "@/core/job-draft";
import { defaultSlots, pieceContext, starterCatalog } from "@/core/pieces";
import type { PieceCatalog } from "@/server/lego";

/** The piece builder over an INVENTED team and an invented report of who reaches what (L6): the doers the site would pick, and the red ring where a doer cannot reach. Examples — nothing here is real. */
const catalog: PieceCatalog = {
  ...starterCatalog(),
  actors: [
    { key: "a1", name: "وكيل أ", kind: "agent", thinks: true, deskOrder: 1 },
    { key: "a2", name: "وكيل ب", kind: "agent", thinks: true, deskOrder: 2 },
    { key: "p1", name: "موظفة 1", kind: "person", thinks: false, deskOrder: null },
  ],
  reach: [
    { actorKey: "a1", system: "sheets", state: "cut" },
    { actorKey: "a1", system: "orders", state: "ok" },
    { actorKey: "a2", system: "sheets", state: "ok" },
  ],
};
const ctx = pieceContext(catalog);
const P = (key: string, slots?: Record<string, string>, extra: Partial<DraftStep> = {}): DraftStep => ({ ...pieceStep(key, { slots: slots ?? defaultSlots(key, ctx).slots, otherwise: defaultSlots(key, ctx).otherwise }, ctx), ...extra });

export function BuilderSample() {
  const [steps, setSteps] = useState<DraftStep[]>([
    P("read", { what: "الطلبات", sys: "orders" }),
    P("read", { what: "ورقة الحجوزات", sys: "sheets" }, { doer: { key: "a1", kind: "agent" } }),
    P("dedupe", { against: "السجل" }),
    P("write", { kind: "تقرير قصير" }),
    P("approve", { text: "النشر" }, { otherwise: "وقّف" }),
    P("hand", { actor: "p1", dur: "2h" }, { otherwise: "بلّغني" }),
  ]);
  return <PieceBuilder steps={steps} onChange={setSteps} catalog={catalog} trigger={{ label: "كل يوم 09:30" }} jobDoerName="وكيل أ" />;
}
