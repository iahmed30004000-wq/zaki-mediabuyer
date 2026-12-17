"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Coverflow } from "@/components/ui/coverflow";

export interface WheelCard {
  id: string;
  /** what a screen reader says for the card */
  title: string;
  /** the card, drawn by the server (its decision buttons are the card's own) */
  node: ReactNode;
  /** the task page a tap on the centre card opens (null: the card has none) */
  href: string | null;
}

/**
 * «عجل دوّار» for the results (D361, the owner's wheel): the same result cards on a ring that turns under the finger. The decision buttons inside a card keep working (a press on a button is not a drag); a card taller than its slot scrolls inside itself.
 * A tap on the centre card opens its task; one on a side card brings it to the centre.
 */
export function ResultCardWheel({ cards }: { cards: readonly WheelCard[] }) {
  const router = useRouter();
  return (
    <Coverflow
      label="عجل النتائج"
      items={cards.map((c) => ({ key: c.id, title: c.title, node: <div className="h-full overflow-y-auto p-1">{c.node}</div> }))}
      onOpen={(i) => {
        const href = cards[i]?.href;
        if (href) router.push(href);
      }}
      cardWidth="clamp(260px, 84vw, 380px)"
      cardRatio={1.25}
    />
  );
}
