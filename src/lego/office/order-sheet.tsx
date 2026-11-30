"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { moveKey, orderOfRooms, type OfficeView } from "@/core/office";
import { callJson } from "@/lib/call";
import { Icon } from "../icon";
import { useLegoToast } from "../sheets";
import type { ActorMap } from "../types";
import { OfficeSheet } from "./layer";
import { Av } from "./station";

/**
 * «رتّب المكاتب» (the owner's order of desks, docs/lego/SPEC.md · L6) in the mockup's pick-sheet style: the desks of each room, an up key and a down key on each (no dragging on a phone), «احفظ الترتيب». The agents' order matters:
 * when a piece has nobody chosen the site picks the first agent of this order that can do it. Saved as one list with `POST /api/team/desk-order`; a desk never changes room.
 */
export function LegoOrderSheet({ open, onClose, view, A }: { open: boolean; onClose: () => void; view: OfficeView; A: ActorMap }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useLegoToast();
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
      if (!r.ok) return toast(r.error ?? "صار خطأ");
      if (r.data?.demo) return toast("بالوضع التجريبي ما تغيّر شي");
      toast("انحفظ الترتيب");
      await qc.invalidateQueries({ queryKey: ["office"] });
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <OfficeSheet open={open} title="رتّب المكاتب" onClose={onClose}>
      <p>الوكيل اللي مكتبه أول بياخد القطعة أول (لما ما حدا مختار) — الموقع نفسه بياخد اللي بيقدر عليه قبلهم.</p>
      {rooms.map((r) => (
        <div key={r.key} className="blk">
          <h3>{r.name}</h3>
          <div className="opts">
            {r.desks.map((d, i) => {
              const a = A[d.key];
              return (
                <div key={d.key} className="opt">
                  {a ? <Av k={d.key} a={a} /> : null}
                  <span>{d.name}</span>
                  <button type="button" className="mini" aria-label={`قدّم ${d.name}`} disabled={i === 0} onClick={() => move(r.key, d.key, -1)}>
                    <Icon n="arrow-up" />
                  </button>
                  <button type="button" className="mini" aria-label={`أخّر ${d.name}`} disabled={i === r.desks.length - 1} onClick={() => move(r.key, d.key, 1)}>
                    <Icon n="arrow-down" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <button type="button" className="btn full" disabled={busy} onClick={() => void save()}>
        احفظ الترتيب
      </button>
    </OfficeSheet>
  );
}
