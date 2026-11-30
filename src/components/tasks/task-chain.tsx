"use client";

import { useState } from "react";
import type { PieceState } from "@/components/ui/piece";
import type { WfGraph } from "@/core/workflow";
import type { PieceCatalog } from "@/server/lego";
import { PieceChainView } from "./piece-chain-view";
import { eventOfNode } from "@/core/triggers";
import { ChangeTimeSheet } from "./task-menu";

/** The chain on a task's page, with the start piece wired to «غيّر الوقت» for the owner. */
export function TaskChain({ graph, jobKey, catalog, states, owner, triggerLabel, numbers, results, onceAt }: { onceAt?: string | null; results?: Record<string, string>; numbers?: Record<string, string | number | null>; graph: WfGraph; jobKey: string; catalog: PieceCatalog; states: Record<string, PieceState>; owner: boolean; triggerLabel: string }) {
  const [time, setTime] = useState(false);
  return (
    <>
      <PieceChainView graph={graph} jobKey={jobKey} catalog={catalog} states={states} owner={owner} triggerLabel={triggerLabel} numbers={numbers} results={results} onTrigger={owner ? () => setTime(true) : undefined} />
      {owner ? <ChangeTimeSheet jobKey={jobKey} open={time} onClose={() => setTime(false)} current={eventOfNode(graph.nodes.find((n) => n.type === "trigger"))} onceAt={onceAt ?? null} /> : null}
    </>
  );
}
