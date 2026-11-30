"use client";

import { useEffect, useState } from "react";
import { addDays, isKey } from "@/core/dates";
import { EVENTS, eventDef, eventWords, type EventSpec } from "@/core/triggers";
import { Icon } from "../icon";
import { LegoSheet } from "../sheets";
import type { Trig, TrigKind } from "../types";
import { DAYS, EVERY_WORDS, TRK, dateWords, mkTrig } from "./trig";

/**
 * THE SHEETS OF «إيمتى» (mockup app.js:211 `timeSheet` · :213 `daysSheet` · :270 `trig`): the chip that was tapped decides the sheet — the kind (`k`), an hour (`t0`, `t1`…), a new hour (`tadd`), «من» / «لـ» (`from`, `to`), the days, «كل قديش»,
 * the day of a one-time start (`date`), the event of «لما». Each one ends in `onCommit(trig, event)`: the screen saves the start through the same PATCH as the old «غيّر الوقت» (`startPatch`) and says what is wrong when the site refuses.
 * A kind that has its own day or hour starts from a sound default (tomorrow for «مرة وحدة», `mkTrig` for the rest) — never from nothing.
 */
const QUICK_TIMES = ["05:00", "09:00", "11:30", "14:00", "17:00", "20:00", "23:00"];

export type TrigChip = string; // 'k' | 't0'… | 'tadd' | 'from' | 'to' | 'days' | 'every' | 'date' | 'ev'

/** The start when the owner switches to another kind: the hour he already has is kept; «مرة وحدة» starts tomorrow. */
export function withKind(t: Trig, k: TrigKind, today: string): Trig {
  const time = t.times[0] ?? "09:00";
  switch (k) {
    case "daily":
      return { ...t, k, times: t.times.length ? t.times : [time], days: [0, 1, 2, 3, 4, 5, 6] };
    case "days":
      return { ...t, k, times: t.times.length ? t.times : [time], days: t.days.length === 7 || !t.days.length ? [0, 1, 2, 3, 4, 5] : t.days };
    case "every":
      return { ...mkTrig(), ...t, k, every: EVERY_WORDS.includes(t.every as (typeof EVERY_WORDS)[number]) ? t.every : "ساعتين" };
    case "once":
      return { ...t, k, times: [time], date: isKey(t.date) ? t.date : addDays(today, 1) };
    default:
      return { ...t, k };
  }
}

export function TrigSheet({ chip: chipIn, trig, ev, today, onClose, onCommit }: { chip: TrigChip | null; trig: Trig; ev: EventSpec | null; today: string; onClose: () => void; onCommit: (t: Trig, ev: EventSpec | null) => void }) {
  const [time, setTime] = useState("09:00");
  const [days, setDays] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<EventSpec | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const chip = over ?? chipIn;
  useEffect(() => {
    setOver(null);
    setPending(null);
    setText("");
    setDays(trig.days);
    if (!chip) return;
    const i = /^t(\d+)$/.exec(chip);
    setTime(chip === "tadd" ? "12:00" : i ? (trig.times[+i[1]!] ?? "09:00") : chip === "from" ? trig.from : chip === "to" ? trig.to : "09:00");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a chip is opened
  }, [chipIn]);
  if (!chip) return <LegoSheet open={false} title="" onClose={onClose}>{null}</LegoSheet>;

  const commit = (t: Trig, e: ev_t = ev) => {
    onClose();
    onCommit(t, e);
  };
  type ev_t = EventSpec | null;
  const opt = (v: string, l: string, sub?: string, on?: boolean, pick?: () => void) => (
    <button key={v} type="button" className={`opt${on ? " on" : ""}`} onClick={pick}>
      <span>
        {l}
        {sub ? <small>{sub}</small> : null}
      </span>
      {on ? <Icon n="check" /> : null}
    </button>
  );

  // «لما …»: the event, then its detail
  if (chip === "ev" || pending) {
    if (pending) {
      const d = eventDef(pending.on)!;
      return (
        <LegoSheet open title={d.detail!.label} onClose={onClose}>
          <div className="field">
            <input type="text" autoComplete="off" maxLength={80} dir="auto" placeholder={`مثلاً: ${d.detail!.example}`} value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="btn" disabled={d.detail!.required && !text.trim()} onClick={() => commit({ ...trig, k: "event", ev: eventWords({ ...pending, detail: text }).replace(/^لما /, "") }, { ...pending, detail: text.trim() })}>
              تم
            </button>
          </div>
        </LegoSheet>
      );
    }
    return (
      <LegoSheet open title="لما يصير شو؟" onClose={onClose}>
        <div className="opts">
          {EVENTS.map((e) =>
            opt(e.key, e.words, e.from, ev?.on === e.key, () => {
              if (e.detail) {
                setText(ev?.on === e.key ? (ev.detail ?? "") : "");
                setPending({ on: e.key });
              } else commit({ ...trig, k: "event", ev: e.words }, { on: e.key });
            }),
          )}
        </div>
      </LegoSheet>
    );
  }

  if (chip === "k")
    return (
      <LegoSheet open title="إيمتى بتبلّش؟" onClose={onClose}>
        <div className="opts">
          {TRK.map(([k, l, sub]) =>
            opt(k, l, sub, trig.k === k, () => {
              if (k === "event") return setOver("ev");
              commit(withKind(trig, k, today), null);
            }),
          )}
        </div>
      </LegoSheet>
    );

  if (chip === "days")
    return (
      <LegoSheet open title="أي أيام؟" onClose={onClose}>
        <div className="days">
          {DAYS.map((d, i) => (
            <button key={d} type="button" className={days.includes(i) ? "on" : ""} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))}>
              {d}
            </button>
          ))}
        </div>
        <div className="days">
          <button type="button" onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])}>
            كل الأيام
          </button>
          <button type="button" onClick={() => setDays([0, 1, 2, 3, 4, 5])}>
            من السبت للخميس
          </button>
        </div>
        <button type="button" className="btn full" disabled={!days.length} onClick={() => commit({ ...trig, days: [...days].sort((a, b) => a - b) })}>
          تم
        </button>
      </LegoSheet>
    );

  if (chip === "every")
    return (
      <LegoSheet open title="كل قديش؟" onClose={onClose}>
        <div className="opts">{EVERY_WORDS.map((v) => opt(v, v, undefined, trig.every === v, () => commit({ ...trig, every: v })))}</div>
      </LegoSheet>
    );

  if (chip === "date") {
    const pickDay = (n: number) => commit({ ...trig, date: addDays(today, n) });
    return (
      <LegoSheet open title="أي يوم؟" onClose={onClose}>
        <div className="opts">
          {[0, 1, 2].map((n) => opt(String(n), dateWords(addDays(today, n), today), undefined, trig.date === addDays(today, n), () => pickDay(n)))}
        </div>
        <div className="field">
          <input type="date" dir="ltr" aria-label="أو اختار تاريخ" min={today} value={isKey(text) ? text : isKey(trig.date) ? trig.date : ""} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn" disabled={!isKey(text)} onClick={() => commit({ ...trig, date: text })}>
            تم
          </button>
        </div>
      </LegoSheet>
    );
  }

  // an hour: t0 · t1 … · tadd · from · to
  const i = /^t(\d+)$/.exec(chip);
  const title = chip === "tadd" ? "ضيف ساعة" : chip === "from" ? "من أي ساعة؟" : chip === "to" ? "لأي ساعة؟" : "أي ساعة؟";
  const ok = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  const apply = (v: string): Trig => {
    if (chip === "tadd") return { ...trig, times: [...new Set([...trig.times, v])].sort() };
    if (chip === "from" || chip === "to") return { ...trig, [chip]: v };
    const at = +i![1]!;
    const times = [...trig.times];
    times[at] = v;
    return { ...trig, times: [...new Set(times)].sort() };
  };
  const canDel = !!i && trig.times.length > 1 && trig.k !== "once";
  return (
    <LegoSheet open title={title} onClose={onClose}>
      <input type="time" id="tm" dir="ltr" aria-label={title} value={time} onChange={(e) => setTime(e.target.value)} />
      <div className="days">
        {QUICK_TIMES.map((x) => (
          <button key={x} type="button" onClick={() => setTime(x)}>
            {x}
          </button>
        ))}
      </div>
      <button type="button" className="btn full" disabled={!ok} onClick={() => commit(apply(time))}>
        تم
      </button>
      {canDel ? (
        <button type="button" className="btn w full" onClick={() => commit({ ...trig, times: trig.times.filter((_, j) => j !== +i![1]!) })}>
          <Icon n="trash" />
          شيل هالساعة
        </button>
      ) : null}
    </LegoSheet>
  );
}
