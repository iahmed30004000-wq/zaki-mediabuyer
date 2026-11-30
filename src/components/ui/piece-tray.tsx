"use client";

import * as React from "react";
import { BookOpen, Filter, Sparkles, ShieldCheck, Handshake, Megaphone, type LucideIcon } from "lucide-react";
import { FAMILIES, familyOf, piecesOf, pieceTitle, pieceBlurb, type FamilyKey } from "@/core/pieces";
import { buzz } from "@/lib/haptic";
import { cn } from "@/lib/utils";
import { useBackClose } from "@/lib/use-back-close";
import { useSwipeDown } from "@/lib/use-swipe-down";
import { Button } from "./button";
import { Tap } from "./tap";
import { PIECE_ICONS } from "./piece-icons";
import { FAMILY_TONE, ON_TONE } from "./piece-tones";
import "./piece-motion.css";

/** The icon of each family's tab. */
export const FAMILY_ICON: Record<FamilyKey, LucideIcon> = { get: BookOpen, proc: Filter, ai: Sparkles, flow: ShieldCheck, ppl: Handshake, out: Megaphone };

/**
 * THE TRAY (docs/lego/SPEC.md, Appendix B · 2.5): it opens from the bottom like a keyboard, with six family tabs (an icon tile and the name), one line saying what the family is for, and a
 * two-column grid of small pieces (icon, verb, a few words). One tap adds a piece and the tray STAYS open; «تم» closes it. It is not a modal: the chain above stays in view and reachable —
 * the tray sets `--zk-tray-h` on the page so the builder can leave the last piece visible above it — and it respects the safe area. Swipe down on the handle, or the phone's back button, closes it.
 * `inline` draws it in the page instead of fixed to the bottom (the kit page, tests). `capabilities` leaves out a piece no system could carry out.
 */
export function PieceTray({ open, onClose, onAdd, capabilities, inline = false, initialFamily = "get", className }: { open: boolean; onClose: () => void; onAdd: (key: string) => void; capabilities?: Iterable<string>; inline?: boolean; initialFamily?: FamilyKey; className?: string }) {
  const [family, setFamily] = React.useState<FamilyKey>(initialFamily);
  const root = React.useRef<HTMLDivElement | null>(null);
  const swipe = useSwipeDown<HTMLDivElement>(onClose);
  useBackClose(open && !inline, onClose);

  // the page behind learns how tall the tray is, so the last piece of the chain stays visible above it
  React.useEffect(() => {
    if (inline || !open || !root.current || typeof document === "undefined") return;
    const el = root.current;
    const set = () => document.documentElement.style.setProperty("--zk-tray-h", `${el.getBoundingClientRect().height}px`);
    set();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      document.documentElement.style.removeProperty("--zk-tray-h");
    };
  }, [open, inline]);

  // by keyboard: focus goes to the family tab when the tray opens, Escape closes it and gives the focus back to where it was
  React.useEffect(() => {
    if (inline || !open || typeof document === "undefined") return;
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("keydown", esc);
      before?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inline]);

  if (!open) return null;
  const caps = capabilities ? new Set(capabilities) : null;
  const list = piecesOf(family).filter((p) => !caps || !p.cap || caps.has(p.cap));
  const fam = familyOf(family);
  return (
    <div
      ref={(el) => {
        root.current = el;
        swipe.ref.current = el;
      }}
      role="region"
      aria-label="كل القطع"
      className={cn(
        "zk-tray z-40 flex flex-col border-t border-border bg-surface-1 pb-[env(safe-area-inset-bottom)]",
        inline ? "relative rounded-2xl border" : "fixed inset-x-0 bottom-0 max-h-[52dvh] rounded-t-2xl",
        className,
      )}
    >
      <div {...swipe.handlers} className="touch-none">
        <span aria-hidden className="mx-auto mb-1 mt-2 block h-1.5 w-10 rounded-full bg-muted/50" />
      </div>
      <div
        role="tablist"
        aria-label="عائلات القطع"
        className="grid grid-cols-6 gap-1 px-2"
        onKeyDown={(e) => {
          // arrows move between the families (the page reads right to left: the left arrow is the next one)
          const keys = FAMILIES.map((f) => f.key);
          const at = keys.indexOf(family);
          const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
          const step = e.key === "ArrowLeft" ? (rtl ? 1 : -1) : e.key === "ArrowRight" ? (rtl ? -1 : 1) : 0;
          const to = e.key === "Home" ? 0 : e.key === "End" ? keys.length - 1 : step ? (at + step + keys.length) % keys.length : -1;
          if (to < 0) return;
          e.preventDefault();
          setFamily(keys[to]!);
          queueMicrotask(() => e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus());
        }}
      >
        {FAMILIES.map((f) => {
          const Icon = FAMILY_ICON[f.key];
          const on = f.key === family;
          return (
            <Tap key={f.key} role="tab" aria-selected={on} onClick={() => setFamily(f.key)} className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-sm font-bold", on ? "bg-surface-2 text-fg" : "text-fg-muted")}>
              <span className={cn("grid size-8 place-items-center rounded-lg", FAMILY_TONE[f.key].bg, ON_TONE[f.key], !on && "opacity-70")}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span>{f.name}</span>
            </Tap>
          );
        })}
      </div>
      <p className="px-4 pb-1 pt-2 text-sm text-fg-muted">{fam.hint}</p>
      <ul role="tabpanel" className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto overscroll-contain px-3 pb-2">
        {list.map((p) => {
          const Icon = PIECE_ICONS[p.icon]!;
          return (
            <li key={p.key}>
              <Tap
                onClick={() => {
                  buzz();
                  onAdd(p.key);
                }}
                className={cn("flex min-h-14 w-full items-center gap-2 rounded-xl p-2 text-start shadow-key active:translate-y-0.5 active:shadow-key-down", FAMILY_TONE[p.family as FamilyKey].bg, ON_TONE[p.family as FamilyKey])}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-fg/15">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-sm font-extrabold">{pieceTitle(p.key)}</span>
                  <span className="block truncate text-sm opacity-90">{pieceBlurb(p.key)}</span>
                </span>
              </Tap>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border p-2">
        <Button block size="md" onClick={onClose}>
          تم
        </Button>
      </div>
    </div>
  );
}
