import { Fragment } from "react";
import type { Line, SlotSpec } from "@/core/pieces";

/** The words of a sentence after its verb, as text and chips (`chip` draws one). Shared by the builder and the read-only chain. */
export function sentenceNodes(line: Line, verb: string, chip: (slot: SlotSpec, value: string | null, display: string) => React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  line.forEach((seg, i) => {
    if (seg.t === "text") {
      let text = seg.text;
      if (i === 0 && verb && text.trimStart().startsWith(verb)) text = text.trimStart().slice(verb.length);
      if (text.trim()) out.push(<Fragment key={i}>{text.trim()}</Fragment>);
    } else out.push(<Fragment key={i}>{chip(seg.slot, seg.value, seg.display)}</Fragment>);
  });
  return out;
}

/** A colour (1…6) for a person or an agent, from their key: the same key is always the same colour. */
export const toneOf = (key: string): number => ([...key].reduce((n, c) => n + c.charCodeAt(0), 0) % 6) + 1;
