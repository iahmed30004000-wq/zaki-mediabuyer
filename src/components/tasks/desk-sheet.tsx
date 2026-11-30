"use client";

import { useState } from "react";
import Link from "next/link";
import { ImagePlus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Character } from "@/components/ui/character";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { DeskReach, DeskView } from "@/core/office";
import { DeskCharPicker } from "./char-picker";
import { DeskLogoPicker } from "./logo-picker";

const REACH_AR: Record<DeskReach["state"], { label: string; cls: string }> = {
  ok: { label: "بيوصل", cls: "bg-ok/15 text-ok" },
  limited: { label: "بحدود", cls: "bg-warn/15 text-warn" },
  cut: { label: "مقطوع", cls: "bg-danger/15 text-danger" },
};

const ago = (iso: string | null): string => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? "هلق" : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`;
};

/**
 * THE SHEET OF A DESK (docs/lego/SPEC.md · L5): what he is doing now, his tasks, where he reaches, and — for a link that is cut — what fixes it (what he said himself, and where the owner reconnects). Everything is what the
 * site saw; a section with nothing to say says so in a line, never an example. A bottom sheet: swipe down or the back button closes it.
 */
export function DeskSheet({ desk, onClose, canEdit }: { desk: DeskView | null; onClose: () => void; canEdit: boolean }) {
  const Icon = desk?.work?.icon ? (PIECE_ICONS[desk.work.icon] ?? null) : null;
  const [picking, setPicking] = useState(false);
  const [logoing, setLogoing] = useState(false);
  return (
    <Sheet open={desk !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {desk ? (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <Character kind={desk.kind} tone={desk.tone} state={desk.inactive ? "off" : desk.state} size={48} title={desk.name} />
                <div className="min-w-0">
                  <SheetTitle>{desk.name}</SheetTitle>
                  <SheetDescription>{desk.line}</SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <SheetBody className="space-y-5">
              <section aria-label="شو عم يعمل" className="space-y-1.5">
                <h3 className="text-sm font-bold text-fg-muted">شو عم يعمل هلق</h3>
                {desk.work ? (
                  <p className="flex items-start gap-2 text-base text-fg">
                    {Icon ? <Icon className="mt-1 size-5 shrink-0 text-fg-muted" aria-hidden /> : null}
                    <span className="min-w-0">
                      {desk.work.sentence}
                      <Link href={`/tasks/${encodeURIComponent(desk.work.jobKey)}`} className="block text-sm font-semibold text-info hover:underline">
                        من مهمة «{desk.work.jobName}»
                      </Link>
                      {desk.work.blocked ? (
                        <b className="mt-1 block rounded-lg border border-danger px-2.5 py-1.5 text-sm text-danger">
                          وصلته مقطوعة عن {desk.work.blocked.name}{desk.work.blocked.note ? ` — ${desk.work.blocked.note}` : ""}. القطعة ما رح تمشي لحد ما يرجع الوصل، أو تعطيها لحدا تاني.
                        </b>
                      ) : null}
                    </span>
                  </p>
                ) : (
                  <p className="text-base text-fg-muted">{desk.inactive ? "المكتب موقوف." : "ما في شي عم يشتغل عليه هلق."}</p>
                )}
              </section>

              <section aria-label="مهامه" className="space-y-1.5">
                <h3 className="text-sm font-bold text-fg-muted">مهامه</h3>
                {desk.carries.length ? (
                  <ul className="m-0 list-none space-y-1 p-0">
                    {desk.carries.map((j) => (
                      <li key={j.key}>
                        <Link href={`/tasks/${encodeURIComponent(j.key)}`} className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
                          {j.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-fg-muted">{desk.tasks > 0 ? `${desk.tasks === 1 ? "مهمة وحدة" : `${desk.tasks} مهام`} على لوح الفريق.` : "ما عنده مهام."}</p>
                )}
              </section>

              <section aria-label="وين بيوصل" className="space-y-1.5">
                <h3 className="text-sm font-bold text-fg-muted">وين بيوصل</h3>
                {desk.reach.length ? (
                  <ul className="m-0 list-none space-y-2 p-0">
                    {desk.reach.map((r) => (
                      <li key={r.system} className="rounded-xl border border-border bg-surface-1 p-3">
                        <p className="flex items-center justify-between gap-2 text-base font-semibold text-fg">
                          <span className="min-w-0 truncate">{r.name}</span>
                          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${REACH_AR[r.state].cls}`}>{REACH_AR[r.state].label}</span>
                        </p>
                        {r.note ? <p className="text-sm text-fg-muted">{r.note}</p> : null}
                        {r.checkedAt ? <p className="text-sm text-fg-muted">انفحص {ago(r.checkedAt)}</p> : null}
                        {r.state === "cut" ? (
                          <p className="mt-1 text-sm text-fg">
                            شو بيصلّحه: {r.note ? "شو قال هو فوق" : "اطلب منه يعيد الوصل"}
                            {canEdit ? (
                              <>
                                {" "}
                                أو اربطه من{" "}
                                <Link href="/settings/connections" className="font-semibold text-info hover:underline">
                                  الإعدادات ← الربط
                                </Link>
                              </>
                            ) : null}
                            .
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-fg-muted">{desk.kind === "agent" ? "لسا ما قال وين بيوصل." : "—"}</p>
                )}
              </section>

              {desk.kind === "agent" ? <p className="text-sm text-fg-muted">آخر مرة حكى {desk.lastSeenAt ? ago(desk.lastSeenAt) : "—"}</p> : null}
              {desk.kind === "agent" && canEdit ? (
                <Button variant="secondary" block onClick={() => setPicking(true)}>
                  <UserRound className="size-4" aria-hidden />
                  اختار شخصية
                </Button>
              ) : null}
              {picking && desk.kind === "agent" && canEdit ? <DeskCharPicker deskKey={desk.key} onClose={() => setPicking(false)} /> : null}
              {desk.kind === "agent" && canEdit ? (
                <Button variant="secondary" block onClick={() => setLogoing(true)}>
                  <ImagePlus className="size-4" aria-hidden />
                  حط شعار {desk.name}
                </Button>
              ) : null}
              {logoing && desk.kind === "agent" && canEdit ? <DeskLogoPicker deskKey={desk.key} onClose={() => setLogoing(false)} /> : null}
              <Button variant="secondary" block onClick={onClose}>
                سكّر
              </Button>
            </SheetBody>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
