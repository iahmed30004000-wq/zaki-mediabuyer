"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { DeskReach, DeskView } from "@/core/office";
import { callJson } from "@/lib/call";
import { Icon } from "../icon";
import { LegoCharPicker, LegoLogoPicker, useLegoToast } from "../sheets";
import type { Actor, DeskSt } from "../types";
import { AskCard } from "./ask-card";
import type { AskView } from "./asks";
import { Av } from "./station";
import { OfficeSheet } from "./layer";

const ago = (iso: string | null): string => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? "هلق" : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`;
};
const tks = (n: number): string => (n === 1 ? "مهمة وحدة" : n === 2 ? "مهمتين" : n <= 10 ? `${n} مهام` : `${n} مهمة`);
const LK: Record<DeskReach["state"], "ok" | "warn" | "bad"> = { ok: "ok", limited: "warn", cut: "bad" };

/**
 * app.js `deskSheet`: the sheet of a desk — who he is, what he is doing now (and the task it is from), where he reaches (a dot per system: green · gold · red, with the note under each one that is not fine), the tasks he carries,
 * and the decisions of his that wait under him. For the owner: the logo and the character (the pickers), switching the desk off or on (`apower`). Everything is what the site saw; a section with nothing to say says so in a line.
 */
export function LegoDeskSheet({ desk, actor, st, asks, logoUrl, canEdit, onClose, onChanged }: { desk: DeskView | null; actor: Actor | null; st: DeskSt | null; asks: AskView[]; logoUrl: string | null; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useLegoToast();
  const [picking, setPicking] = useState(false);
  const [logoing, setLogoing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!desk || !actor || !st) return null;
  const isAgent = desk.kind === "agent";
  const mood = st.s === "bad" ? "bad" : st.s === "work" ? "work" : "";

  const power = async () => {
    setBusy(true);
    try {
      const r = await callJson(`/api/team/actors/${encodeURIComponent(desk.key)}`, { method: "PATCH", body: { active: desk.inactive } });
      if (!r.ok) return toast(r.error ?? "صار خطأ");
      toast(desk.inactive ? `شغّلنا مكتب ${desk.name}` : `وقّفنا مكتب ${desk.name}`);
      await qc.invalidateQueries({ queryKey: ["office"] });
      onChanged();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <OfficeSheet open title="" onClose={onClose}>
        <div className="who-h">
          <Av k={desk.key} a={actor} mood={mood} />
          <div>
            <h2>{actor.n}</h2>
            <p>{actor.off ?? actor.r ?? ""}</p>
          </div>
        </div>
        <div className={`note${st.s === "bad" ? " bad" : ""}`}>
          <b>هلق:</b> {st.l}
          {desk.work ? (
            <>
              <br />
              <Link className="lnk" href={`/tasks/${encodeURIComponent(desk.work.jobKey)}`}>
                {desk.work.jobName}
              </Link>
            </>
          ) : null}
        </div>
        {desk.work?.blocked ? (
          <div className="note bad">
            وصلته مقطوعة عن {desk.work.blocked.name}
            {desk.work.blocked.note ? ` — ${desk.work.blocked.note}` : ""}. القطعة ما رح تمشي لحد ما يرجع الوصل، أو تعطيها لحدا تاني.
          </div>
        ) : null}

        {isAgent && canEdit ? (
          <>
            <div className="logo-row">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" />
              ) : null}
              <button type="button" className="mini" onClick={() => setLogoing(true)}>
                <Icon n="image" />
                {logoUrl ? "غيّر الشعار" : `حط شعار ${actor.n}`}
              </button>
            </div>
            <div className="logo-row">
              <button type="button" className="mini" onClick={() => setPicking(true)}>
                <Icon n="user-focus" />
                {actor.img ? "غيّر الشخصية" : "اختار شخصية"}
              </button>
            </div>
          </>
        ) : null}

        {isAgent ? (
          <>
            <div className="blk">
              <h3>وين بيوصل</h3>
              {desk.reach.length ? (
                <div className="lks">
                  {desk.reach.map((r) => (
                    <span key={r.system} className={`lk ${LK[r.state]}`}>
                      {r.name}
                    </span>
                  ))}
                  {canEdit ? (
                    <Link className="lk add" href="/settings/connections">
                      <Icon n="plus" />
                      وصّله بنظام
                    </Link>
                  ) : null}
                </div>
              ) : (
                <p>لسا ما قال وين بيوصل.</p>
              )}
            </div>
            {desk.reach
              .filter((r) => r.state !== "ok")
              .map((r) => (
                <div key={r.system} className={`note${r.state === "cut" ? " bad" : ""}`}>
                  <b>{r.name}:</b> {r.note ?? (r.state === "cut" ? "مقطوع" : "بحدود")}
                  {r.checkedAt ? ` — انفحص ${ago(r.checkedAt)}` : ""}
                  {r.state === "cut" ? (
                    <>
                      <br />
                      شو بيصلّحه: {r.note ? "شو قال هو فوق" : "اطلب منه يعيد الوصل"}
                      {canEdit ? (
                        <>
                          {" "}
                          أو اربطه من{" "}
                          <Link className="lnk" href="/settings/connections">
                            الإعدادات ← الربط
                          </Link>
                        </>
                      ) : null}
                      .
                    </>
                  ) : null}
                </div>
              ))}
            <p>آخر مرة حكى {desk.lastSeenAt ? ago(desk.lastSeenAt) : "—"}</p>
          </>
        ) : null}

        {desk.carries.length ? (
          <div className="blk">
            <h3>{desk.kind === "owner" ? "مهام بتمر عليك" : `مهام ${actor.n}`}</h3>
            <div className="opts">
              {desk.carries.map((j) => (
                <Link key={j.key} className="opt" href={`/tasks/${encodeURIComponent(j.key)}`}>
                  <span className="oi">
                    <Icon n="stack" />
                  </span>
                  <span>{j.name}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <p>{desk.tasks > 0 ? `${tks(desk.tasks)} على لوح الفريق.` : "ما عنده مهام."}</p>
        )}

        {asks.length ? (
          <div className="blk">
            <h3>بانتظار قرارك</h3>
            <div className="chain">
              {asks.map((a) => (
                <AskCard key={a.id} ask={a} full onDecided={onChanged} />
              ))}
            </div>
          </div>
        ) : null}

        {canEdit && desk.kind !== "owner" ? (
          <button type="button" className="btn w full" disabled={busy} onClick={() => void power()}>
            <Icon n="power" />
            {desk.inactive ? "شغّله" : "وقّفه"}
          </button>
        ) : null}
      </OfficeSheet>
      {picking && isAgent && canEdit ? <LegoCharPicker deskKey={desk.key} current={actor.img ?? null} onClose={() => setPicking(false)} /> : null}
      {logoing && isAgent && canEdit ? <LegoLogoPicker kind="desk" keyOf={desk.key} current={logoUrl} onClose={() => setLogoing(false)} /> : null}
    </>
  );
}
