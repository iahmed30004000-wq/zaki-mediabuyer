"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { searchDesks, type OfficeView } from "@/core/office";
import type { InboxItem } from "@/core/inbox";
import type { WorldSnapshot } from "@/core/world";
import { Icon } from "../icon";
import { mapOffice } from "../adapter-office";
import { GoalStrip } from "../rules";
import type { Actor, LegoGoals } from "../types";
import { AskCard } from "./ask-card";
import { QUEUE_SHOWN, asksOfDesk, buildAsks, fromLine } from "./asks";
import { ammanHM } from "./art";
import { OfficeClock } from "./clock";
import { LegoDeskSheet } from "./desk-sheet";
import { OfficeSheet } from "./layer";
import { LegoNewDeskSheet } from "./new-desk-sheet";
import { LegoOrderSheet } from "./order-sheet";
import { QueueFigure, Station, StationArt } from "./station";
import { LegoLogoPicker } from "../sheets";

const hm = (iso: string): string => {
  const t = ammanHM(new Date(iso));
  return `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
};

/** The few lines under the map (mockup `mlog`): what the world snapshot says right now — a desk that found a door shut, a desk working in a room. Never invented, never a timer. */
export function mapLines(world: WorldSnapshot): { time: string; text: string }[] {
  const sys = new Map(world.systems.map((s) => [s.key, s.name]));
  const time = hm(world.at);
  const lines: { time: string; text: string }[] = [];
  for (const d of world.desks) {
    if (d.off || !d.at || !d.blocked) continue;
    lines.push({ time, text: `${d.name} لقى باب ${sys.get(d.at) ?? d.at} مسكّر` });
  }
  for (const d of world.desks) {
    if (d.off || !d.at || d.blocked) continue;
    lines.push({ time, text: `${d.name} ${d.line}${sys.get(d.at) ? ` — ${sys.get(d.at)}` : ""}` });
  }
  return lines.slice(0, 3);
}

const counterWord = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * THE OFFICE SCREEN (mockup scene2.js `officeV2`), in the mockup's order: the header with the clock, the three counters, the map («وين كل واحد هلق», the 3D world of the site), «مكتبك» with the decisions waiting at the
 * door, the goals, the agents room and the team room (a station per desk; a tap opens its sheet). Everything comes from the site: the office the site saw (`useOffice`: every 5 s, nothing
 * while the tab is hidden), the world snapshot and the owner's open decisions. The owner also sees «ترتيب» and «مكتب جديد».
 * The screen draws what it is given: the route's client part (src/app/(app)/office) keeps `view` and `world` fresh (`useOffice`, `useWorld`) and hands the 3D world of the site in `renderMap` — src/lego never imports the site's components.
 */
export function LegoOfficeScreen({ view, world, isError = false, renderMap, items, decisionCount, goals, canEdit }: { view: OfficeView; world: WorldSnapshot | null; isError?: boolean; renderMap: (h: { onRoom?: (key: string) => void; onDesk: (key: string) => void }) => ReactNode; items: InboxItem[]; decisionCount: number; goals: LegoGoals; canEdit: boolean }) {
  const liveWorld = world;
  const asked = useMemo(() => buildAsks(items, view.rooms.flatMap((r) => r.desks)), [items, view.rooms]);
  const data = useMemo(() => mapOffice({ office: view, world: liveWorld, approvals: [], decisions: items }), [view, liveWorld, items]);

  const [openKey, setOpenKey] = useState<string | null>(null);
  const [askId, setAskId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [logoFor, setLogoFor] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const all = view.rooms.flatMap((r) => r.desks);
  const matches = q.trim() ? new Set(searchDesks(view, q).map((d) => d.key)) : null;
  const shown = (keys: string[]) => (matches ? keys.filter((k) => matches.has(k)) : keys);
  const total = Math.max(decisionCount, items.length);
  const bossKey = data.order.boss;
  const bossActor: Actor = (bossKey ? data.A[bossKey] : undefined) ?? { n: "أنت", k: "person", c: "#FFC533", boss: 1 };
  const bossState = asked.length ? "wait" : "idle";
  const asking = asked.find((a) => a.id === askId) ?? null;
  const openDesk = openKey ? (all.find((d) => d.key === openKey) ?? null) : null;
  const logoOf = (k: string) => liveWorld?.desks.find((d) => d.key === k)?.logoUrl ?? null;
  const lines = liveWorld ? mapLines(liveWorld) : [];

  const station = (k: string) => {
    const a = data.A[k];
    const st = data.desks[k];
    if (!a || !st) return null;
    return <Station key={k} k={k} a={a} s={st.s} line={st.l} icon={data.icon[k] ?? null} plug={!!data.plug[k]} onTap={() => setOpenKey(k)} />;
  };

  /** one line per desk: the name and what he is doing; the card itself opens in place (a tap on it opens the sheet) */
  const row = (k: string) => {
    const a = data.A[k];
    const st = data.desks[k];
    if (!a || !st) return null;
    return (
      <li key={k}>
        <details className={`o2-row s-${st.s}`}>
          <summary>
            <i className="dot" aria-hidden="true" />
            <b>{a.n}</b>
            <span>{st.l}</span>
          </summary>
          <div className="o2-card">{station(k)}</div>
        </details>
      </li>
    );
  };

  return (
    <div className="pg office2" data-tour="office">
      <header className="o2h">
        <div>
          <h1>الشركة</h1>
          <p>مين شغّال هلق، ومين ناطر، ومين مقطوع</p>
        </div>
        <OfficeClock at={view.at} />
      </header>

      {isError ? (
        <p role="status" className="note bad">
          ما قدرنا نحدّث المكتب — هاد آخر شي شفناه. بنجرّب كمان شوي.
        </p>
      ) : null}

      <div className="o2c">
        <span className="cnt s-work">
          <b>{data.counters.work}</b>
          {counterWord(data.counters.work, "شغّال", "شغّالين")}
        </span>
        <span className="cnt s-wait">
          <b>{data.counters.wait}</b>
          {counterWord(data.counters.wait, "ناطر", "ناطرين")}
        </span>
        <span className="cnt s-bad">
          <b>{data.counters.bad}</b>
          {counterWord(data.counters.bad, "مقطوع", "مقطوعين")}
        </span>
      </div>

      <section className="room2 boss" data-tour="pending">
        <h2>مكتبك</h2>
        <div className="boss-in">
          {bossKey ? (
            <button type="button" className={`st2 big s-${bossState}`} onClick={() => setOpenKey(bossKey)}>
              <StationArt k={bossKey} a={bossActor} s={bossState} icon={null} />
              <span className="st2-n">{bossActor.n}</span>
              <span className="st2-s">{asked.length ? (total === 1 ? "قرار واحد ناطرك" : `${total} قرارات ناطرينك`) : "ما في شي ناطرك"}</span>
            </button>
          ) : (
            <div className={`st2 big s-${bossState}`}>
              <StationArt k="owner" a={bossActor} s={bossState} icon={null} />
              <span className="st2-n">{bossActor.n}</span>
              <span className="st2-s">{asked.length ? (total === 1 ? "قرار واحد ناطرك" : `${total} قرارات ناطرينك`) : "ما في شي ناطرك"}</span>
            </div>
          )}
          {asked.length ? (
            <div className="queue2">
              <p>واقفين على بابك</p>
              <div className="qrow">
                {asked.slice(0, QUEUE_SHOWN).map((a, i) => {
                  const who = a.who ? data.A[a.who] : undefined;
                  const fig: Actor = who ?? { n: a.item.from?.label ?? "", k: "bot", c: "#8A9BBD" };
                  return <QueueFigure key={a.id} k={a.who ?? "_ask"} a={fig} who={fig.n} index={i} label={`${fromLine(a)}: ${a.item.title}`} onTap={() => setAskId(a.id)} />;
                })}
              </div>
              {total > QUEUE_SHOWN ? (
                <p>
                  <Link className="lnk" href="/inbox">
                    كل القرارات ({total})
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {liveWorld?.systems.length ? (
        <section className="room2 mapw" id="mapw" data-tour="world">
          <h2>وين كل واحد هلق</h2>
          {renderMap({
            ...(canEdit ? { onRoom: (k: string) => setLogoFor(k) } : {}),
            onDesk: (k) => {
              if (all.some((d) => d.key === k)) setOpenKey(k);
            },
          })}
          <ul className="mlog" id="mlog" aria-live="polite">
            {lines.length ? (
              lines.map((l, i) => (
                <li key={`${l.text}:${i}`} className={i ? "" : "new"}>
                  <time>{l.time}</time>
                  {l.text}
                </li>
              ))
            ) : (
              <li>الكل بمكانه هلق</li>
            )}
          </ul>
        </section>
      ) : null}

      {goals.goals.length ? <GoalStrip goals={goals} /> : null}

      {view.big ? (
        <div className="field">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على مكتب…" aria-label="دوّر على مكتب" autoComplete="off" />
        </div>
      ) : null}

      {/* D212: the agents and the team are folded, ONE line per person (name · what he is doing); the full card opens in its place and a tap on it opens the desk's sheet. While searching they are open. */}
      <details className="room2 o2-fold r-agents" open={!!matches || undefined}>
        <summary>
          <h2>الوكلاء</h2>
          <small>{data.order.bots.length}</small>
        </summary>
        {canEdit && view.total > 1 ? (
          <div className="blk-h">
            <button type="button" className="mini" onClick={() => setOrdering(true)}>
              <Icon n="list-numbers" />
              ترتيب
            </button>
          </div>
        ) : null}
        {shown(data.order.bots).length ? (
          <ul className="o2-list">{shown(data.order.bots).map(row)}</ul>
        ) : (
          <div className="note">{matches ? "ما لقيت مكتب بهالاسم." : "ما في وكلاء بدليل الفريق لسا."}</div>
        )}
      </details>

      <details className="room2 o2-fold r-team" open={!!matches || view.total === 0 || undefined}>
        <summary>
          <h2>الفريق</h2>
          <small>{data.order.people.length}</small>
        </summary>
        {view.total === 0 ? <div className="note">المكتب فاضي — ما في حدا بدليل الفريق لسا. ضيف أول مكتب: وكيل بيفكّر، أو منفّذ، أو موظف.</div> : null}
        <ul className="o2-list">{shown(data.order.people).map(row)}</ul>
        {canEdit && !matches ? (
          <div className="grid2">
            <button type="button" className="st2 add" onClick={() => setAdding(true)}>
              <Icon n="plus" />
              <span>مكتب جديد</span>
            </button>
          </div>
        ) : null}
        {matches && !shown(data.order.people).length && !shown(data.order.bots).length ? <div className="note">ما لقيت مكتب بهالاسم.</div> : null}
      </details>

      {/* the credits of the pictures and the models (mockup scene2.js:81 `.credit`), at the end of the page; the world no longer carries its own line */}
      {liveWorld?.systems.length ? (
        <p className="credit" dir="rtl">
          رسومات الناس: <bdi>Humaaans</bdi>، <bdi>Pablo Stanley</bdi> · شخصيات <bdi>3D</bdi>: <bdi>Quaternius</bdi> و<bdi>RobotExpressive (CC0)</bdi>
        </p>
      ) : null}

      <LegoDeskSheet
        desk={openDesk}
        actor={openKey ? (data.A[openKey] ?? null) : null}
        st={openKey ? (data.desks[openKey] ?? null) : null}
        asks={openDesk ? asksOfDesk(asked, openDesk) : []}
        logoUrl={openKey ? (logoOf(openKey) ?? null) : null}
        canEdit={canEdit}
        onClose={() => setOpenKey(null)}
        onChanged={() => setOpenKey(null)}
      />
      <OfficeSheet open={!!asking} title="بانتظار قرارك" onClose={() => setAskId(null)}>
        <div className="chain">{asking ? <AskCard ask={asking} full onDecided={() => setAskId(null)} /> : null}</div>
      </OfficeSheet>
      {canEdit ? <LegoNewDeskSheet open={adding} onClose={() => setAdding(false)} takenKeys={all.map((d) => d.key)} /> : null}
      {canEdit ? <LegoOrderSheet open={ordering} onClose={() => setOrdering(false)} view={view} A={data.A} /> : null}
      {logoFor ? <LegoLogoPicker kind="system" keyOf={logoFor} current={liveWorld?.systems.find((s) => s.key === logoFor)?.logoUrl ?? null} onClose={() => setLogoFor(null)} /> : null}
    </div>
  );
}
