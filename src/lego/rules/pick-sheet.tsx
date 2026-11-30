"use client";

import { useState, type ReactNode } from "react";
import { SET_KEYS } from "@/core/numbers";
import { formatCond, parseCond } from "@/core/pieces";
import { parseWindow } from "@/core/sentence-rules";
import { metricLabel } from "@/lib/glossary";
import { Icon } from "../icon";
import { LegoSheet } from "../sheets";

/**
 * THE PICK SHEET of the mockup (app.js:99 `pickSheet`): a title, an optional note, the options as `.opt` rows (the chosen one is dark with a check) and, when the owner may type his own, the «أو اكتب غيرها» field with «تم».
 * Choosing closes it and then calls `onPick` (the mockup's `opt`). Two more sheets in the same look carry the words that are not a list: a time window and a number test (the old screen's two special lists).
 */
export interface PickOpt {
  v: string;
  l: string;
  sub?: string;
  ic?: string;
  dis?: boolean;
  red?: boolean;
}
export interface PickSpec {
  title: string;
  note?: string;
  opts: PickOpt[];
  cur?: string | null;
  /** the owner may type his own word: true, or a function that turns what he typed into the value (null = not accepted) */
  custom?: boolean | ((typed: string) => string | null);
  customHint?: string;
  inputMode?: "numeric" | "text";
  onPick: (v: string) => void;
}

export function PickBody({ spec, done }: { spec: PickSpec; done: (v: string) => void }) {
  const [typed, setTyped] = useState("");
  const take = () => {
    const raw = typed.trim();
    if (!raw) return;
    const v = typeof spec.custom === "function" ? spec.custom(raw) : raw;
    if (v) done(v);
  };
  return (
    <>
      {spec.note ? <p>{spec.note}</p> : null}
      {spec.opts.length ? (
        <div className="opts">
          {spec.opts.map((x) => (
            <button key={x.v} type="button" className={`opt${x.v === spec.cur ? " on" : ""}${x.dis ? " dis" : ""}${x.red ? " red" : ""}`} onClick={() => !x.dis && done(x.v)}>
              {x.ic ? (
                <span className="oi">
                  <Icon n={x.ic} />
                </span>
              ) : null}
              <span>
                {x.l}
                {x.sub ? <small>{x.sub}</small> : null}
              </span>
              {x.v === spec.cur ? <Icon n="check" /> : null}
            </button>
          ))}
        </div>
      ) : null}
      {spec.custom ? (
        <div className="field">
          <input
            id="cus"
            type="text"
            inputMode={spec.inputMode ?? "text"}
            placeholder={spec.customHint ?? "أو اكتب غيرها"}
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && take()}
          />
          <button type="button" className="btn" onClick={take}>
            تم
          </button>
        </div>
      ) : null}
    </>
  );
}

/** `pickSheet(o)` as a component: open while `spec` is set. */
export function LegoPickSheet({ spec, onClose }: { spec: PickSpec | null; onClose: () => void }) {
  if (!spec) return null;
  return (
    <LegoSheet open title={spec.title} onClose={onClose}>
      <PickBody
        spec={spec}
        done={(v) => {
          onClose();
          spec.onPick(v);
        }}
      />
    </LegoSheet>
  );
}

// ───────────────────────────── a time window («بين 14:00 و23:00») ─────────────────────────────

/** «من ساعة لساعة» — the old screen's two time fields, as the mockup's `.field` rows. An overnight window (22:00-06:00) is fine. */
export function WindowSheet({ title, cur, onDone, onClose }: { title: string; cur: string | null; onDone: (v: string) => void; onClose: () => void }) {
  const [from, to] = (cur && parseWindow(cur) ? cur : "10:00-22:00").split("-").map((x) => x.trim());
  const [a, setA] = useState(from ?? "10:00");
  const [b, setB] = useState(to ?? "22:00");
  const value = `${a}-${b}`;
  const ok = /^\d{2}:\d{2}$/.test(a) && /^\d{2}:\d{2}$/.test(b) && !!parseWindow(value);
  return (
    <LegoSheet open title={title} onClose={onClose}>
      <p>من ساعة لساعة. إذا الثانية أصغر من الأولى بيعدّيها لبكرا (مثلاً 22:00 لـ 06:00).</p>
      <div className="opts">
        <label>
          <p>من الساعة</p>
          <div className="field">
            <input type="time" dir="ltr" value={a} onChange={(e) => setA(e.target.value)} />
          </div>
        </label>
        <label>
          <p>لحد الساعة</p>
          <div className="field">
            <input type="time" dir="ltr" value={b} onChange={(e) => setB(e.target.value)} />
          </div>
        </label>
      </div>
      <button type="button" className="btn go full" disabled={!ok} onClick={() => ok && (onClose(), onDone(value))}>
        <Icon n="check" />
        تم
      </button>
    </LegoSheet>
  );
}

// ───────────────────────────── a number test («تكلفة الطلب أكتر من 5») ─────────────────────────────

/** The condition of a «حد رقمي» rule: one of the site's numbers, «أكتر من» or «أقل من», and a value — or the owner's own words. */
export function CondSheet({ title, cur, onDone, onClose }: { title: string; cur: string | null; onDone: (v: string) => void; onClose: () => void }) {
  const parsed = cur ? parseCond(cur) : null;
  const m = parsed?.kind === "metric" ? parsed : null;
  const [mode, setMode] = useState<"num" | "words">(parsed?.kind === "words" ? "words" : "num");
  const [metric, setMetric] = useState(m?.key ?? "costPerOrder");
  const [op, setOp] = useState<">" | "<">(m?.op ?? ">");
  const [value, setValue] = useState(m && "num" in m.value ? String(m.value.num) : "");
  const [words, setWords] = useState(parsed?.kind === "words" ? parsed.text : "");
  const draft =
    mode === "num"
      ? value === ""
        ? ""
        : formatCond({
            source: "set",
            key: metric,
            op,
            value: Number(value) || 0,
          })
      : words.trim();
  const ok = !!draft && !!parseCond(draft);
  const row = (on: boolean, label: ReactNode, click: () => void, key?: string) => (
    <button key={key} type="button" className={`opt${on ? " on" : ""}`} onClick={click}>
      <span>{label}</span>
      {on ? <Icon n="check" /> : null}
    </button>
  );
  return (
    <LegoSheet open title={title} onClose={onClose}>
      <div className="opts grid">
        {row(mode === "num", "رقم", () => setMode("num"))}
        {row(mode === "words", "بكلامي", () => setMode("words"))}
      </div>
      {mode === "num" ? (
        <>
          <div className="opts">{(SET_KEYS as readonly string[]).map((k) => row(metric === k, metricLabel(k), () => setMetric(k), k))}</div>
          <div className="opts grid">
            {row(op === ">", "أكتر من", () => setOp(">"))}
            {row(op === "<", "أقل من", () => setOp("<"))}
          </div>
          <div className="field">
            <input type="text" inputMode="decimal" dir="ltr" placeholder="القيمة" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, "").slice(0, 9))} />
          </div>
        </>
      ) : (
        <div className="field">
          <input type="text" maxLength={200} placeholder="اكتب الشرط بكلامك" autoComplete="off" value={words} onChange={(e) => setWords(e.target.value)} />
        </div>
      )}
      <button type="button" className="btn go full" disabled={!ok} onClick={() => ok && (onClose(), onDone(draft))}>
        <Icon n="check" />
        تم
      </button>
    </LegoSheet>
  );
}
