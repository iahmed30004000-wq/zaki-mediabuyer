"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Character } from "@/components/ui/character";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { moveKey, orderOfRooms, type OfficeView } from "@/core/office";
import { callJson } from "@/lib/call";

/**
 * «رتّب المكاتب» (docs/lego/SPEC.md · L6): the owner puts the desks of each room in his order, with big up/down keys (no dragging needed on a phone). The order of the AGENTS matters: when a piece has nobody chosen
 * the site picks the first agent of this order that can do it (the site itself comes first when it can). Saved as one list; a desk never changes room.
 */
export function DeskOrderSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: OfficeView }) {
  const router = useRouter();
  const { toast } = useToast();
  const [rooms, setRooms] = useState(view.rooms);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setRooms(view.rooms);
  }, [open, view.rooms]);

  const move = (roomKey: string, key: string, by: -1 | 1) =>
    setRooms((rs) =>
      rs.map((r) => {
        if (r.key !== roomKey) return r;
        const keys = moveKey(r.desks.map((d) => d.key), key, by);
        return { ...r, desks: keys.map((k) => r.desks.find((d) => d.key === k)!) };
      }),
    );

  const save = async () => {
    setBusy(true);
    try {
      const r = await callJson<{ demo?: boolean }>("/api/team/desk-order", { method: "POST", body: { order: orderOfRooms(rooms) } });
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي", "info");
      toast("انحفظ الترتيب", "success");
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>رتّب المكاتب</SheetTitle>
          <SheetDescription>الوكيل اللي مكتبه أول بياخد القطعة أول (لما ما حدا مختار) — الموقع نفسه بياخد اللي بيقدر عليه قبلهم.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          {rooms.map((r) => (
            <section key={r.key} aria-label={r.name} className="space-y-2">
              <h3 className="text-sm font-bold text-fg-muted">{r.name}</h3>
              <ol className="m-0 list-none space-y-2 p-0">
                {r.desks.map((d, i) => (
                  <li key={d.key} className="flex items-center gap-3 rounded-xl border border-border bg-surface-1 p-2">
                    <span className="w-6 shrink-0 text-center font-display text-base font-bold tabular-nums text-fg-muted">{i + 1}</span>
                    <Character kind={d.kind} tone={d.tone} state={d.inactive ? "off" : "ready"} size={28} />
                    <span className="min-w-0 flex-1 truncate text-base font-semibold">{d.name}</span>
                    <Button variant="secondary" size="sm" aria-label={`قدّم ${d.name}`} disabled={i === 0} onClick={() => move(r.key, d.key, -1)}>
                      <ArrowUp className="size-5" aria-hidden />
                    </Button>
                    <Button variant="secondary" size="sm" aria-label={`أخّر ${d.name}`} disabled={i === r.desks.length - 1} onClick={() => move(r.key, d.key, 1)}>
                      <ArrowDown className="size-5" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </SheetBody>
        <SheetFooter className="justify-stretch">
          <Button block loading={busy} onClick={() => void save()}>
            احفظ الترتيب
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
