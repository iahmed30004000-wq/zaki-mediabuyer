"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SET_KEYS } from "@/core/numbers";
import { DURATIONS, EVERYONE, NO_ONE, formatCond, parseCond, splitList, type PieceDef, type SlotSpec } from "@/core/pieces";
import { metricLabel } from "@/lib/glossary";
import type { PieceCatalog } from "@/server/lego";
import { Icon } from "../icon";
import { LegoSheet } from "../sheets";
import type { ActorMap } from "../types";
import { Av } from "./av";
import { sysIcon } from "./icons";

/**
 * THE SHEET THAT OPENS WHEN A WHITE WORD IS TAPPED (mockup app.js:99 `pickSheet` · :204 `editSlot`): a title, the choices as `.opt` rows (the current one ticked), and — where the owner may type his own — «أو اكتب غيرها» with «تم».
 * It carries the site's own twelve kinds of word (src/components/tasks/slot-sheet.tsx, which it replaces on this screen): a system · an object of it · a choice · a number · a duration · a clock time · a day · a person or an agent ·
 * a number of the site · a condition · plain words. What each list is comes from the same catalog (`PieceCatalog`) and the same specs (`SlotSpec`); the sheet only draws and reports (`onSet`).
 */
export type SlotTarget = { spec: SlotSpec; value: string | null; /** the value lives on the step (`otherwise`), not in its slots */ otherwise?: boolean };

function Opt({ on, onClick, children, sub, lead }: { on?: boolean; onClick: () => void; children: ReactNode; sub?: string; lead?: ReactNode }) {
  return (
    <button type="button" className={`opt${on ? " on" : ""}`} onClick={onClick}>
      {lead}
      <span>
        {children}
        {sub ? <small>{sub}</small> : null}
      </span>
      {on ? <Icon n="check" /> : null}
    </button>
  );
}
const OptIcon = ({ n }: { n: string }) => (
  <span className="oi">
    <Icon n={n} />
  </span>
);

const NUMS = ["1", "3", "5", "10", "20", "50"];
const QUICK_TIMES = ["05:00", "09:00", "11:30", "14:00", "17:00", "20:00", "23:00"];

export function SlotSheet({
  target,
  def,
  slots,
  catalog,
  A,
  onClose,
  onSet,
  alt,
  extraOptions,
}: {
  target: SlotTarget | null;
  def: PieceDef | null;
  slots: Record<string, string>;
  catalog: PieceCatalog;
  A: ActorMap;
  onClose: () => void;
  onSet: (value: string) => void;
  alt?: { label: string; onPick: () => void };
  extraOptions?: { value: string; label: string }[];
}) {
  const [draft, setDraft] = useState("");
  // a list with a «أو اكتب غيرها» box starts the box empty (the current choice is the ticked row); the other kinds start from the current value
  useEffect(() => setDraft(target && (target.spec.type === "what" || (target.spec.type === "pick" && !target.spec.multi)) ? "" : (target?.value ?? "")), [target]);
  const spec = target?.spec ?? null;
  if (!target || !spec || !def) return <LegoSheet open={false} title="" onClose={onClose}>{null}</LegoSheet>;

  const current = target.value ?? "";
  const done = (v: string) => {
    onSet(v);
    onClose();
  };
  const typed = catalog.slotValues.filter((v) => v.piece === def.key && v.slot === spec.key && !(spec.options ?? []).includes(v.value)).map((v) => v.value);
  const systemKey = spec.of ? slots[spec.of] : undefined;
  const custom = (label: string, max: number, validate?: (v: string) => boolean) => (
    <div className="field">
      <input type="text" placeholder={label} autoComplete="off" maxLength={max} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && draft.trim() && (validate?.(draft) ?? true) && done(draft.trim())} />
      <button type="button" className="btn" disabled={!draft.trim() || (validate ? !validate(draft) : false)} onClick={() => done(draft.trim())}>
        تم
      </button>
    </div>
  );

  let body: ReactNode = null;
  if (extraOptions) {
    body = (
      <div className="opts">
        {extraOptions.map((o) => (
          <Opt key={o.value} on={current === o.value} onClick={() => done(o.value)}>
            {o.label}
          </Opt>
        ))}
      </div>
    );
  } else
    switch (spec.type) {
      case "sys": {
        const list = catalog.systems.filter((s) => s.active && (!def.cap || s.capabilities.includes(def.cap)));
        body = list.length ? (
          <div className="opts">
            {list.map((s) => (
              <Opt key={s.key} on={current === s.key} onClick={() => done(s.key)} lead={<OptIcon n={sysIcon(s.key)} />}>
                {s.name}
              </Opt>
            ))}
          </div>
        ) : (
          <p>ما في نظام بيعمل هالشي. ضيف واحد من «الإعدادات ← الربط».</p>
        );
        break;
      }
      case "what": {
        const own = catalog.objects.filter((o) => (!def.cap || o.capability === def.cap) && (!systemKey || o.system === systemKey)).map((o) => o.label);
        const options = [...new Set([...own, ...typed, ...(current && !own.includes(current) ? [current] : [])])];
        body = (
          <>
            {options.length ? (
              <div className="opts">
                {options.map((o) => (
                  <Opt key={o} on={current === o} onClick={() => done(o)}>
                    {o}
                  </Opt>
                ))}
              </div>
            ) : null}
            {custom(options.length ? "أو اكتب غيرها" : "اكتب شو بدك", 120)}
          </>
        );
        break;
      }
      case "pick": {
        const multi = !!spec.multi;
        const picked = multi ? splitList(draft) : [current];
        const options = [...(spec.options ?? []), ...(spec.closed ? [] : typed), ...(current && !(spec.options ?? []).includes(current) && !typed.includes(current) && !multi ? [current] : [])];
        body = (
          <>
            <div className="opts">
              {options.map((o) => (
                <Opt
                  key={o}
                  on={picked.includes(o)}
                  onClick={() => {
                    if (!multi) return done(o);
                    setDraft((picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o]).join(","));
                  }}
                >
                  {o}
                </Opt>
              ))}
            </div>
            {multi ? (
              <button type="button" className="btn full" disabled={!draft.trim()} onClick={() => done(draft.trim())}>
                تم
              </button>
            ) : !spec.closed ? (
              custom("أو اكتب غيرها", 80)
            ) : null}
          </>
        );
        break;
      }
      case "num": {
        const ok = (v: string) => /^\d{1,6}$/.test(v) && Number(v) >= 1;
        body = (
          <>
            <div className="days">
              {NUMS.map((x) => (
                <button key={x} type="button" className={draft === x ? "on" : ""} onClick={() => setDraft(x)}>
                  {x}
                </button>
              ))}
            </div>
            <div className="field">
              <input type="text" inputMode="numeric" dir="ltr" aria-label="العدد" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} />
              <button type="button" className="btn" disabled={!ok(draft)} onClick={() => done(String(Number(draft)))}>
                تم
              </button>
            </div>
          </>
        );
        break;
      }
      case "dur": {
        const allowed = DURATIONS.filter((d) => !spec.durations || (spec.durations as readonly string[]).includes(d.key));
        body = (
          <div className="opts">
            {allowed.map((d) => (
              <Opt key={d.key} on={current === d.key} onClick={() => done(d.key)}>
                {d.ar}
              </Opt>
            ))}
          </div>
        );
        break;
      }
      case "time": {
        const times = spec.multi ? (draft ? splitList(draft) : [""]) : [draft];
        const setAt = (i: number, v: string) => {
          const next = [...times];
          next[i] = v;
          setDraft(next.join(","));
        };
        body = (
          <>
            {times.map((t, i) => (
              <input key={i} type="time" id={i === 0 ? "tm" : undefined} dir="ltr" aria-label={`الساعة ${i + 1}`} value={t} onChange={(e) => setAt(i, e.target.value)} />
            ))}
            <div className="days">
              {QUICK_TIMES.map((x) => (
                <button key={x} type="button" onClick={() => setAt(0, x)}>
                  {x}
                </button>
              ))}
            </div>
            <button type="button" className="btn full" disabled={!times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))} onClick={() => done(times.join(","))}>
              تم
            </button>
          </>
        );
        break;
      }
      case "day": {
        body = (
          <>
            <div className="opts">
              <Opt on={current === "today"} onClick={() => done("today")}>
                اليوم
              </Opt>
              <Opt on={current === "tomorrow"} onClick={() => done("tomorrow")}>
                بكرا
              </Opt>
            </div>
            <input type="date" dir="ltr" aria-label="التاريخ" value={/^\d{4}-\d{2}-\d{2}$/.test(draft) ? draft : ""} onChange={(e) => setDraft(e.target.value)} />
            <button type="button" className="btn full" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(draft)} onClick={() => done(draft)}>
              تم
            </button>
          </>
        );
        break;
      }
      case "actor":
      case "actors": {
        const many = spec.type === "actors";
        const people = catalog.actors.filter((a) => !spec.peopleOnly || a.kind === "person");
        const picked = many ? splitList(draft) : [current];
        body = (
          <>
            <div className="opts">
              {!many && !spec.peopleOnly && spec.default === EVERYONE ? (
                <Opt on={current === EVERYONE} onClick={() => done(EVERYONE)} lead={<OptIcon n="magic-wand" />}>
                  أي منفّذ
                </Opt>
              ) : null}
              {!many && spec.noOne ? (
                <Opt on={current === NO_ONE} onClick={() => done(NO_ONE)} lead={<OptIcon n="eye-slash" />}>
                  بلا منشن
                </Opt>
              ) : null}
              {people.map((a) => (
                <Opt
                  key={a.key}
                  on={picked.includes(a.key)}
                  sub={A[a.key]?.r ?? (a.kind === "agent" ? "وكيل" : "شخص")}
                  lead={A[a.key] ? <Av a={A[a.key]!} /> : undefined}
                  onClick={() => {
                    if (!many) return done(a.key);
                    setDraft((picked.includes(a.key) ? picked.filter((x) => x !== a.key) : [...picked, a.key]).join(","));
                  }}
                >
                  {a.name}
                </Opt>
              ))}
            </div>
            {many ? (
              <button type="button" className="btn full" disabled={!splitList(draft).length} onClick={() => done(splitList(draft).join(","))}>
                تم
              </button>
            ) : null}
          </>
        );
        break;
      }
      case "metric":
        body = (
          <div className="opts">
            {[...new Set<string>([...SET_KEYS])].map((k) => (
              <Opt key={k} on={current === k} onClick={() => done(k)}>
                {metricLabel(k)}
              </Opt>
            ))}
          </div>
        );
        break;
      case "cond": {
        const parsed = parseCond(draft);
        const mode: "num" | "words" = parsed?.kind === "metric" || !draft ? "num" : "words";
        const m = parsed?.kind === "metric" ? parsed : null;
        const metric = m?.key ?? "costPerOrder";
        const op = m?.op ?? ">";
        const value = m ? ("num" in m.value ? String(m.value.num) : "") : "";
        const set = (n: { metric?: string; op?: ">" | "<"; value?: string }) => {
          const v = n.value ?? value;
          setDraft(formatCond({ source: "set", key: n.metric ?? metric, op: n.op ?? op, value: v === "" || v === "-" ? 0 : Number(v) || 0 }));
        };
        body = (
          <>
            <div className="days">
              <button type="button" className={mode === "num" ? "on" : ""} onClick={() => setDraft(`set:${metric} ${op} 0`)}>
                رقم
              </button>
              <button type="button" className={mode === "words" ? "on" : ""} onClick={() => setDraft("")}>
                بكلامي
              </button>
            </div>
            {mode === "num" ? (
              <>
                <div className="opts">
                  {SET_KEYS.map((k) => (
                    <Opt key={k} on={metric === k} onClick={() => set({ metric: k })}>
                      {metricLabel(k)}
                    </Opt>
                  ))}
                </div>
                <div className="days">
                  <button type="button" className={op === ">" ? "on" : ""} onClick={() => set({ op: ">" })}>
                    أكتر من
                  </button>
                  <button type="button" className={op === "<" ? "on" : ""} onClick={() => set({ op: "<" })}>
                    أقل من
                  </button>
                </div>
                <input type="text" inputMode="decimal" dir="ltr" aria-label="القيمة" placeholder="القيمة" value={value} onChange={(e) => set({ value: e.target.value.replace(/[^0-9]/g, "").slice(0, 9) })} />
              </>
            ) : (
              <textarea maxLength={200} placeholder="اكتب الشرط بكلامك" value={draft} onChange={(e) => setDraft(e.target.value)} />
            )}
            <button type="button" className="btn full" disabled={!parseCond(draft)} onClick={() => done(draft.trim())}>
              تم
            </button>
          </>
        );
        break;
      }
      default:
        body = (
          <>
            <textarea maxLength={def.key === "free" ? 120 : 300} placeholder="اكتبها بكلامك" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button type="button" className="btn full" disabled={!draft.trim()} onClick={() => done(draft.trim())}>
              تم
            </button>
          </>
        );
    }

  return (
    <LegoSheet open title={spec.label} onClose={onClose}>
      {alt ? (
        <button type="button" className="btn w full" onClick={() => { alt.onPick(); onClose(); }}>
          {alt.label}
        </button>
      ) : null}
      {body}
    </LegoSheet>
  );
}
