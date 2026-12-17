"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** how the ring leans (the idea of the owner's pages screen: the centre card faces you, its neighbours tilt and recede) */
const ROTATE = 42;
const DEPTH = 0.6;
const FALLOFF = 0.56;
const FADE = 0.12;
const GAP = 0.06;
/** beyond this many steps from the centre a card is hidden (its opacity is already about a half) */
const FAR = 4.5;
/** the next card sits to the LEFT (reading runs right to left) */
const DIR = -1;

export interface CoverflowItem {
  key: string;
  /** the words a screen reader says for this card */
  title: string;
  node: ReactNode;
}

/**
 * THE WHEEL «العجل الدوّار» (D357, the owner's order 17/12): the cards stand on a ring that turns left and right under the finger — the centre card faces you, the ones beside it tilt and recede. Drag, flick, the arrows of the keyboard or the dots; a tap on the centre
 * card opens it (`onOpen`), a tap on a side card brings it to the centre. The positions are painted straight to the DOM each frame (React only hears which card is centred), so a long ring stays light. With «reduce motion» it jumps instead of gliding.
 * The page never moves sideways: the ring is clipped inside its own frame, and only a vertical swipe is left to the page (`touch-action: pan-y`).
 */
/** which of the three dots is dark: the first card, the last card, or anything between */
export const dotOf = (sel: number, count: number): 0 | 1 | 2 => (sel <= 0 ? 0 : sel >= count - 1 ? 2 : 1);

export function CoverflowCore({ items, label, onOpen, renderArrow, cardWidth = "clamp(190px, 62vw, 280px)", cardRatio = 1.45 }: { items: readonly CoverflowItem[]; label: string; onOpen: (index: number) => void; /** the two arrows are the caller's buttons (the site's kit, or the mockup's): `dir` -1 is «السابق» (shown at the start side), 1 is «التالي» */ renderArrow: (a: { dir: -1 | 1; label: string; className: string; onClick: () => void }) => ReactNode; cardWidth?: string; cardRatio?: number }) {
  const count = items.length;
  const loop = count > 2;
  const frameRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pos = useRef(0);
  const target = useRef(0);
  const width = useRef(0);
  const raf = useRef<number | null>(null);
  const drag = useRef<{ id: number; x: number; pos: number; v: number; t: number; moved: number } | null>(null);
  const [sel, setSel] = useState(0);
  const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const indexAt = useCallback((x: number) => ((Math.round(x) % count) + count) % count, [count]);
  const clamp = useCallback((x: number) => (loop ? x : Math.max(0, Math.min(count - 1, x))), [count, loop]);

  const paint = useCallback(() => {
    const w = width.current;
    if (!w) return;
    const pitch = w * (1 + GAP);
    cardRefs.current.forEach((el, i) => {
      if (!el || i >= count) return;
      let off = i - pos.current;
      if (loop) {
        off = ((off % count) + count) % count;
        if (off > count / 2) off -= count;
      }
      const dist = Math.abs(off);
      // a card far from the centre is already invisible (and out of the keyboard's reach): written once as hidden, then left alone until the ring comes back to it — the work of a frame follows the few cards near the centre, not their number
      if (dist > FAR) {
        if (el.dataset.far !== "1") {
          el.dataset.far = "1";
          el.style.visibility = "hidden";
          el.setAttribute("inert", "");
        }
        return;
      }
      if (el.dataset.far === "1") {
        el.dataset.far = "0";
        el.style.visibility = "";
        el.removeAttribute("inert");
      }
      const ramp = Math.pow(dist, FALLOFF);
      const tilt = Math.min(ROTATE * ramp, 82) * Math.sign(off) * DIR;
      el.style.transform = `translateX(calc(-50% + ${off * pitch * DIR}px)) translateZ(${-DEPTH * w * ramp}px) rotateY(${-tilt}deg)`;
      const edge = loop ? Math.min(1, Math.max(0, count / 2 - dist)) : 1;
      el.style.opacity = String(Math.max(0, 1 - FADE * dist) * edge * Math.min(1, FAR - dist));
      el.style.zIndex = String(100 - Math.round(dist));
      el.style.pointerEvents = dist > 3.5 ? "none" : "";
      const on = dist < 0.5 ? "1" : "0";
      if (el.dataset.on !== on) el.dataset.on = on;
    });
  }, [count, loop]);

  const settle = useCallback(
    (to: number) => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      target.current = to;
      setSel(indexAt(to));
      if (calm()) {
        pos.current = to;
        paint();
        return;
      }
      const step = () => {
        const rem = to - pos.current;
        if (Math.abs(rem) < 0.0004) {
          pos.current = to;
          paint();
          raf.current = null;
          return;
        }
        pos.current += rem * 0.16;
        paint();
        raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [indexAt, paint],
  );

  const goTo = useCallback((i: number) => settle(clamp(loop ? i + Math.round((target.current - i) / count) * count : i)), [clamp, count, loop, settle]);
  const nudge = useCallback((by: number) => settle(clamp(Math.round(target.current) + by)), [clamp, settle]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const c = cardRefs.current[0];
      if (c) {
        width.current = c.offsetWidth;
        paint();
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    return () => ro.disconnect();
  }, [paint]);
  // the set changed under the ring (a filter): start again from the first
  useEffect(() => {
    pos.current = 0;
    target.current = 0;
    setSel(0);
    paint();
  }, [count, paint]);
  useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    },
    [],
  );

  if (count === 0) return null;
  return (
    <div role="region" aria-roledescription="carousel" aria-label={label} className="min-w-0 space-y-3">
      <div className="relative">
        <div
          ref={frameRef}
          tabIndex={0}
          className="cursor-grab touch-pan-y overflow-hidden rounded-card py-8 outline-none focus-visible:ring-[3px] focus-visible:ring-info active:cursor-grabbing"
          style={{ perspective: `calc(${cardWidth} * 3)`, ["--cf-card" as string]: cardWidth }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button,a,input,select,textarea,summary,label,[role=button]")) return;
            if (raf.current !== null) {
              cancelAnimationFrame(raf.current);
              raf.current = null;
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* a synthetic pointer */
            }
            target.current = pos.current;
            drag.current = { id: e.pointerId, x: e.clientX, pos: pos.current, v: 0, t: performance.now(), moved: 0 };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            const pitch = width.current * (1 + GAP);
            if (!pitch) return;
            const now = performance.now();
            const prev = pos.current;
            d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x));
            // the cards follow the finger; the ring runs right to left, so the card moves WITH the finger
            pos.current = clamp(d.pos + (e.clientX - d.x) / pitch);
            d.v = ((pos.current - prev) / Math.max(now - d.t, 1)) * 1000;
            d.t = now;
            const i = indexAt(pos.current);
            if (i !== sel) setSel(i);
            paint();
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            drag.current = null;
            if (d.moved < 6) {
              // a tap, not a drag: the centre card opens, a side card comes to the centre
              const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-i]");
              const i = el ? Number(el.dataset.i) : -1;
              if (i === indexAt(target.current)) {
                onOpen(i);
                settle(target.current);
                return;
              }
              if (i >= 0) {
                goTo(i);
                return;
              }
            }
            settle(clamp(Math.round(pos.current + Math.max(-2, Math.min(2, d.v * 0.18)))));
          }}
          onPointerCancel={() => {
            drag.current = null;
            settle(clamp(Math.round(pos.current)));
          }}
          onKeyDown={(e) => {
            // only when the frame itself has the focus: a key pressed on a button or a link inside a card is that control's own
            if (e.target !== e.currentTarget) return;
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              nudge(1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              nudge(-1);
            } else if (e.key === "Enter") onOpen(sel);
          }}
        >
          <div className="relative [transform-style:preserve-3d]" style={{ height: `calc(${cardWidth} * ${cardRatio})` }}>
            {items.map((it, i) => (
              <div
                key={it.key}
                data-i={i}
                ref={(n) => {
                  cardRefs.current[i] = n;
                }}
                role="group"
                aria-roledescription="slide"
                aria-label={`${it.title}، ${i + 1} من ${count}`}
                className={cn("absolute left-1/2 top-0 overflow-hidden rounded-[1.5rem] border border-border bg-surface-1 shadow-card data-[on='1']:border-accent data-[on='0']:[&_a]:pointer-events-none data-[on='0']:[&_button]:pointer-events-none")}
                style={{ width: cardWidth, height: `calc(${cardWidth} * ${cardRatio})` }}
              >
                {it.node}
              </div>
            ))}
          </div>
        </div>
        {count > 1 ? (
          <>
            {renderArrow({ dir: -1, label: "السابق", className: "absolute start-1 top-1/2 z-[200] hidden -translate-y-1/2 md:inline-flex", onClick: () => nudge(-1) })}
            {renderArrow({ dir: 1, label: "التالي", className: "absolute end-1 top-1/2 z-[200] hidden -translate-y-1/2 md:inline-flex", onClick: () => nudge(1) })}
          </>
        ) : null}
      </div>
      {count > 1 ? (
        // three dots only (the owner's order 17/12: a dot per card was not beautiful): the dark one says where the wheel stands — at the first card, in the middle, or at the last; the words are for a screen reader
        <div aria-hidden className="flex justify-center gap-2">
          {[0, 1, 2].map((d) => (
            <span key={d} className={cn("block size-2.5 rounded-full", d === dotOf(sel, count) ? "bg-fg" : "bg-fg-muted/30")} />
          ))}
        </div>
      ) : null}
      {count > 1 ? <p className="sr-only" aria-live="polite">{sel + 1} من {count}</p> : null}
    </div>
  );
}
