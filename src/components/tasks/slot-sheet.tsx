"use client";

import { useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tap } from "@/components/ui/tap";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { parseWindow } from "@/core/sentence-rules";
import { DURATIONS, EVERYONE, NO_ONE, formatCond, parseCond, splitList, type PieceDef, type SlotSpec } from "@/core/pieces";
import { SET_KEYS } from "@/core/numbers";
import { metricLabel } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import type { PieceCatalog } from "@/server/lego";

/**
 * THE LIST THAT OPENS WHEN A WORD IS TAPPED (docs/lego/SPEC.md · L2). A short list, a choice, and it closes — no form. What the list is depends on the kind of word (A.2): a system that can do
 * the piece · an object of that system · one of a few words (and the ones the owner typed before) · a number · a duration · a clock time · a person or an agent · a number test · plain words.
 * `onSet` closes the list itself when the choice is made; the kinds that need more than a tap (numbers, times, words) have a «تم».
 */
export type SlotTarget = { spec: SlotSpec; value: string | null; /** for `otherwise`, the value lives on the step, not in its slots */ otherwise?: boolean };

const rowCls = "flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-surface-1 px-3 text-start text-base font-semibold active:bg-surface-2";

function Row({ on, onClick, children, hint }: { on: boolean; onClick: () => void; children: React.ReactNode; hint?: string }) {
  return (
    <Tap onClick={onClick} className={cn(rowCls, on && "border-fg bg-surface-2")}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {hint ? <span className="block truncate text-sm font-normal text-fg-muted">{hint}</span> : null}
      </span>
      {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
    </Tap>
  );
}

export function SlotSheet({ target, def, slots, catalog, onClose, onSet, alt, extraOptions }: { target: SlotTarget | null; def: PieceDef | null; slots: Record<string, string>; catalog: PieceCatalog; onClose: () => void; onSet: (value: string) => void; /** a way out of this word to the other one of the piece («لحد ساعة معينة») */ alt?: { label: string; onPick: () => void }; /** a fixed list of {value, label} instead of the kind's own (the «وإلا» of an old condition) */ extraOptions?: { value: string; label: string }[] }) {
  const spec = target?.spec ?? null;
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(target?.value ?? "");
  }, [target]);
  if (!spec || !def) return <Sheet open={false} onOpenChange={() => onClose()}>{null}</Sheet>;

  const current = target?.value ?? "";
  const done = (v: string) => {
    onSet(v);
    onClose();
  };
  const typed = catalog.slotValues.filter((v) => v.piece === def.key && v.slot === spec.key && !(spec.options ?? []).includes(v.value)).map((v) => v.value);
  const systemKey = spec.of ? slots[spec.of] : undefined;

  let body: React.ReactNode = null;
  let footer: React.ReactNode = null;

  if (spec.key === "window") {
    // a time window of a rule: from one hour to another (an overnight one, 22:00-06:00, is fine)
    const [from = "10:00", to = "22:00"] = (draft || "10:00-22:00").split("-");
    body = (
      <div className="space-y-3">
        <label className="block space-y-1.5">
          <span className="block text-sm font-semibold text-fg-muted">من الساعة</span>
          <Input type="time" dir="ltr" value={from} onChange={(e) => setDraft(`${e.target.value}-${to}`)} />
        </label>
        <label className="block space-y-1.5">
          <span className="block text-sm font-semibold text-fg-muted">لحد الساعة</span>
          <Input type="time" dir="ltr" value={to} onChange={(e) => setDraft(`${from}-${e.target.value}`)} />
        </label>
      </div>
    );
    footer = (
      <Button block disabled={!parseWindow(draft || "10:00-22:00")} onClick={() => done(draft || "10:00-22:00")}>
        تم
      </Button>
    );
  } else if (extraOptions) {
    body = (
      <ul className="space-y-2">
        {extraOptions.map((o) => (
          <li key={o.value}>
            <Row on={current === o.value} onClick={() => done(o.value)}>
              {o.label}
            </Row>
          </li>
        ))}
      </ul>
    );
  } else
  switch (spec.type) {
    case "sys": {
      const list = catalog.systems.filter((s) => s.active && (!def.cap || s.capabilities.includes(def.cap)));
      body = list.length ? (
        <ul className="space-y-2">
          {list.map((s) => {
            const Icon = PIECE_ICONS[s.icon] ?? PIECE_ICONS.Plug!;
            return (
              <li key={s.key}>
                <Tap onClick={() => done(s.key)} className={cn(rowCls, current === s.key && "border-fg bg-surface-2")}>
                  <Icon className="size-5 shrink-0 text-fg-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  {current === s.key ? <Check className="size-5" aria-hidden /> : null}
                </Tap>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-base text-fg-muted">ما في نظام بيعمل هالشي. ضيف واحد من «الإعدادات ← الربط».</p>
      );
      break;
    }
    case "what": {
      const own = catalog.objects.filter((o) => (!def.cap || o.capability === def.cap) && (!systemKey || o.system === systemKey)).map((o) => o.label);
      const options = [...new Set([...own, ...typed])];
      body = (
        <div className="space-y-3">
          {options.length ? (
            <ul className="space-y-2">
              {options.map((o) => (
                <li key={o}>
                  <Row on={current === o} onClick={() => done(o)}>
                    {o}
                  </Row>
                </li>
              ))}
            </ul>
          ) : null}
          <label className="block space-y-1.5">
            <span className="block text-sm font-semibold text-fg-muted">{options.length ? "أو اكتب بنفسك" : "اكتب شو بدك"}</span>
            <Input value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} placeholder="اسمه بكلامك" />
          </label>
        </div>
      );
      footer = (
        <Button block disabled={!draft.trim()} onClick={() => done(draft.trim())}>
          تم
        </Button>
      );
      break;
    }
    case "pick": {
      const multi = !!spec.multi;
      const picked = multi ? splitList(current) : [current];
      const options = [...(spec.options ?? []), ...(spec.closed ? [] : typed)];
      body = (
        <div className="space-y-3">
          <ul className="space-y-2">
            {options.map((o) => (
              <li key={o}>
                <Row
                  on={picked.includes(o)}
                  onClick={() => {
                    if (!multi) return done(o);
                    const next = picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o];
                    setDraft(next.join(","));
                  }}
                >
                  {o}
                </Row>
              </li>
            ))}
          </ul>
          {!spec.closed && !multi ? (
            <label className="block space-y-1.5">
              <span className="block text-sm font-semibold text-fg-muted">أو اكتب بنفسك</span>
              <Input value={draft} maxLength={80} onChange={(e) => setDraft(e.target.value)} placeholder="كلمتك" />
            </label>
          ) : null}
        </div>
      );
      footer =
        multi || !spec.closed ? (
          <Button block disabled={!draft.trim()} onClick={() => done(draft.trim())}>
            تم
          </Button>
        ) : null;
      break;
    }
    case "num": {
      const n = Math.max(1, Number(draft) || 1);
      body = (
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-4">
            <Button variant="secondary" size="md" aria-label="أقل" onClick={() => setDraft(String(Math.max(1, n - 1)))}>
              <Minus className="size-5" aria-hidden />
            </Button>
            <Input inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} className="w-28 text-center font-display text-xl font-extrabold" aria-label="العدد" />
            <Button variant="secondary" size="md" aria-label="أكتر" onClick={() => setDraft(String(Math.min(999_999, n + 1)))}>
              <Plus className="size-5" aria-hidden />
            </Button>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {[1, 3, 5, 10, 20, 50].map((x) => (
              <Button key={x} variant="secondary" size="sm" onClick={() => setDraft(String(x))}>
                {x}
              </Button>
            ))}
          </div>
        </div>
      );
      footer = (
        <Button block disabled={!/^\d{1,6}$/.test(draft) || Number(draft) < 1} onClick={() => done(String(Number(draft)))}>
          تم
        </Button>
      );
      break;
    }
    case "dur": {
      const allowed = DURATIONS.filter((d) => !spec.durations || (spec.durations as readonly string[]).includes(d.key));
      body = (
        <ul className="space-y-2">
          {allowed.map((d) => (
            <li key={d.key}>
              <Row on={current === d.key} onClick={() => done(d.key)}>
                {d.ar}
              </Row>
            </li>
          ))}
        </ul>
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
        <div className="space-y-2">
          {times.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input type="time" dir="ltr" value={t} onChange={(e) => setAt(i, e.target.value)} aria-label={`الساعة ${i + 1}`} className="flex-1" />
              {spec.multi && times.length > 1 ? (
                <Button variant="secondary" size="sm" aria-label="شيل هالساعة" onClick={() => setDraft(times.filter((_, j) => j !== i).join(","))}>
                  <Minus className="size-4" aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {spec.multi && times.length < 6 ? (
            <Button variant="secondary" size="sm" onClick={() => setDraft([...times, ""].join(","))}>
              <Plus className="size-4" aria-hidden /> ساعة تانية
            </Button>
          ) : null}
        </div>
      );
      footer = (
        <Button block disabled={!times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))} onClick={() => done(times.join(","))}>
          تم
        </Button>
      );
      break;
    }
    case "day": {
      body = (
        <div className="space-y-2">
          <Row on={current === "today"} onClick={() => done("today")}>
            اليوم
          </Row>
          <Row on={current === "tomorrow"} onClick={() => done("tomorrow")}>
            بكرا
          </Row>
          <label className="block space-y-1.5 pt-1">
            <span className="block text-sm font-semibold text-fg-muted">أو اختار تاريخ</span>
            <Input type="date" dir="ltr" value={/^\d{4}-\d{2}-\d{2}$/.test(draft) ? draft : ""} onChange={(e) => setDraft(e.target.value)} />
          </label>
        </div>
      );
      footer = (
        <Button block disabled={!/^\d{4}-\d{2}-\d{2}$/.test(draft)} onClick={() => done(draft)}>
          تم
        </Button>
      );
      break;
    }
    case "actor":
    case "actors": {
      const many = spec.type === "actors";
      const people = catalog.actors.filter((a) => !spec.peopleOnly || a.kind === "person");
      const picked = many ? splitList(draft) : [current];
      body = (
        <ul className="space-y-2">
          {!many && !spec.peopleOnly && spec.default === EVERYONE ? (
            <li>
              <Row on={current === EVERYONE} onClick={() => done(EVERYONE)}>
                أي منفّذ
              </Row>
            </li>
          ) : null}
          {!many && spec.noOne ? (
            <li>
              <Row on={current === NO_ONE} onClick={() => done(NO_ONE)}>
                بلا
              </Row>
            </li>
          ) : null}
          {people.map((a) => (
            <li key={a.key}>
              <Row
                on={picked.includes(a.key)}
                hint={a.kind === "agent" ? "وكيل" : "شخص"}
                onClick={() => {
                  if (!many) return done(a.key);
                  setDraft((picked.includes(a.key) ? picked.filter((x) => x !== a.key) : [...picked, a.key]).join(","));
                }}
              >
                {a.name}
              </Row>
            </li>
          ))}
        </ul>
      );
      footer = many ? (
        <Button block disabled={!splitList(draft).length} onClick={() => done(splitList(draft).join(","))}>
          تم
        </Button>
      ) : null;
      break;
    }
    case "metric": {
      const keys = [...new Set<string>([...SET_KEYS])];
      body = (
        <ul className="space-y-2">
          {keys.map((k) => (
            <li key={k}>
              <Row on={current === k} onClick={() => done(k)}>
                {metricLabel(k)}
              </Row>
            </li>
          ))}
        </ul>
      );
      break;
    }
    case "cond": {
      const parsed = parseCond(draft);
      const mode: "num" | "words" = parsed?.kind === "metric" || !draft ? "num" : "words";
      const m = parsed?.kind === "metric" ? parsed : null;
      const metric = m?.key ?? "costPerOrder";
      const op = m?.op ?? ">";
      const value = m ? ("num" in m.value ? String(m.value.num) : "") : "";
      const set = (next: { metric?: string; op?: ">" | "<"; value?: string }) => {
        const v = next.value ?? value;
        setDraft(formatCond({ source: "set", key: next.metric ?? metric, op: next.op ?? op, value: v === "" || v === "-" ? 0 : Number(v) || 0 }));
      };
      body = (
        <div className="space-y-4">
          <Segmented<"num" | "words">
            label="نوع الشرط"
            value={mode}
            onChange={(v) => setDraft(v === "num" ? `set:${metric} ${op} 0` : "")}
            options={[
              { value: "num", label: "رقم" },
              { value: "words", label: "بكلامي" },
            ]}
          />
          {mode === "num" ? (
            <div className="space-y-3">
              <ul className="max-h-56 space-y-2 overflow-y-auto overscroll-contain">
                {SET_KEYS.map((k) => (
                  <li key={k}>
                    <Row on={metric === k} onClick={() => set({ metric: k })}>
                      {metricLabel(k)}
                    </Row>
                  </li>
                ))}
              </ul>
              <Segmented<">" | "<"> label="أكتر أو أقل" value={op} onChange={(v) => set({ op: v })} options={[{ value: ">", label: "أكتر من" }, { value: "<", label: "أقل من" }]} />
              <Input inputMode="decimal" dir="ltr" value={value} onChange={(e) => set({ value: e.target.value.replace(/[^0-9]/g, "").slice(0, 9) })} placeholder="القيمة" aria-label="القيمة" />
            </div>
          ) : (
            <Textarea value={draft} maxLength={200} rows={3} onChange={(e) => setDraft(e.target.value)} placeholder="اكتب الشرط بكلامك" />
          )}
        </div>
      );
      footer = (
        <Button block disabled={!parseCond(draft)} onClick={() => done(draft.trim())}>
          تم
        </Button>
      );
      break;
    }
    default: {
      body = <Textarea value={draft} maxLength={spec.type === "text" && def.key === "free" ? 120 : 300} rows={4} onChange={(e) => setDraft(e.target.value)} placeholder="اكتبها بكلامك" />;
      footer = (
        <Button block disabled={!draft.trim()} onClick={() => done(draft.trim())}>
          تم
        </Button>
      );
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{spec.label}</SheetTitle>
          <SheetDescription className="sr-only">اختار كلمة الجملة</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {alt ? (
            <Button
              variant="secondary"
              block
              className="mb-3"
              onClick={() => {
                alt.onPick();
                onClose();
              }}
            >
              {alt.label}
            </Button>
          ) : null}
          {body}
        </SheetBody>
        {footer ? <SheetFooter className="justify-stretch">{footer}</SheetFooter> : null}
      </SheetContent>
    </Sheet>
  );
}
