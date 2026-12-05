"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { BREAK_ACTIONS, EVERYONE, RULE_SHAPES, type PieceContext } from "@/core/pieces";
import type { RuleCatch } from "@/core/motion";
import { FRESH_MS, catchClock, type RuleCatchesLive } from "@/core/rule-catches";
import { findConflicts, validateRule, type RuleLike } from "@/core/sentence-rules";
import { callJson } from "@/lib/call";
import type { RuleView } from "@/server/sentence-rules";
import { mapRules, ruleShapes, shapeSentence, startValue } from "../adapter-rules";
import { Icon } from "../icon";
import { AxIcon } from "../motion";
import { LegoSheet, buzz, useLegoToast } from "../sheets";
import type { RuleShape } from "../types";
import { DASH, PERCENTS, RULE_VAL, type RuleActor, type RuleX, type SegX } from "./model";
import { CondSheet, LegoPickSheet, WindowSheet, type PickOpt, type PickSpec } from "./pick-sheet";

/**
 * THE RULES SCREEN (mockup app.js:277–282 `ruleH` / `vRules`, and the sheets `rchip` · `rthen` · `rscope` · `rdup` · `rdel` · `rnew`, app.js:429–438) — every rule of the site's sentence rules as the mockup's card.
 * The data is the site's: `RuleView[]` through `mapRules`; every write is a call to /api/rules/sentences (the endpoints that already existed: add · change · switch · copy · delete), so the checks stay the server's
 * (a sentence that is not sound, a customer's data, a rule that contradicts one that is on — refused with the other rule named). The mockup's simulated `rulesLive` is gone: the card moves when the run log says a rule caught something
 * (GET /api/rules/catches, asked every 5 s only while the page is on screen).
 * The old screen's capabilities are all here, inside the mockup's sheets: add (with a draft sheet and its checks), change a word (list · a time window · a number test · a percent · a person), «وإذا انكسرت», the scope (all tasks or one), switch, copy, delete with «تراجع».
 */
const POLL_MS = 5_000;
const CHIP_MS = 2_600;
const CAUGHT_MS = 900;
const EMPTY_ACTORS: RuleActor[] = [];

async function fetchCatches(): Promise<RuleCatchesLive> {
  const r = await callJson<RuleCatchesLive>("/api/rules/catches", {
    cache: "no-store",
  });
  if (!r.ok || !r.data) throw new Error(r.error ?? "ما قدرنا نقرا سجل القواعد");
  return r.data;
}

/** `prefers-reduced-motion`: the moves that are not the mockup's own css (the class that plays them) are not added. */
function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener?.("change", f);
    return () => m.removeEventListener?.("change", f);
  }, []);
  return r;
}

/**
 * Which catches have just happened and not played yet, oldest first (the same rule as `freshCatches` of the site's motion kit, src/components/ui/motion/rules-motion.ts; src/lego does not import the kit, so it is kept here and a test holds the two equal).
 */
export const freshCatches = (all: readonly RuleCatch[], nowMs: number, played: ReadonlySet<string> = new Set()): RuleCatch[] =>
  all
    .filter((c) => {
      const at = Date.parse(c.at);
      return Number.isFinite(at) && nowMs - at <= FRESH_MS && at - nowMs <= FRESH_MS && !played.has(c.id);
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

const like = (r: RuleView): RuleLike => ({
  id: r.id,
  key: r.key,
  kind: r.kind,
  segs: r.segs,
  then: r.then,
  scope: r.scope,
  enabled: r.enabled,
});

type SheetState =
  | { k: "pick"; spec: PickSpec; back: boolean }
  | {
      k: "window";
      title: string;
      cur: string | null;
      onDone: (v: string) => void;
      back: boolean;
    }
  | {
      k: "cond";
      title: string;
      cur: string | null;
      onDone: (v: string) => void;
      back: boolean;
    }
  | { k: "draft" }
  | null;
interface Draft {
  kind: string;
  values: Record<string, string>;
  then: string | null;
}

export function LegoRulesScreen({
  rules: initial,
  jobs,
  ctx,
  actors = EMPTY_ACTORS,
  canEdit,
  catches: fed,
  defaultScope = "all",
  children,
}: {
  rules: RuleView[];
  jobs: { key: string; name: string }[];
  ctx?: PieceContext;
  actors?: RuleActor[];
  canEdit: boolean;
  /** A SEAM FOR THE DEV HARNESS ONLY (`/dev/parity/*`): when given, the screen reads the rule catches from here and never asks the network. Production pages leave it out. */
  catches?: RuleCatchesLive;
  /** the scope a NEW rule starts with: «كل مهام <البلد>» when a country is chosen (so it stays under that country), «عام» (`all`) otherwise (T11 · D180) */
  defaultScope?: string;
  /** what goes under the rules inside the page (the goals section) */
  children?: ReactNode;
}) {
  const toast = useLegoToast();
  const reduced = useReducedMotion();
  const [rows, setRows] = useState(initial);
  const [sel, setSel] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [pop, setPop] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  // THE RULES AT WORK — the run log, not a show: the rules that really caught something
  const anyOn = rows.some((r) => r.enabled);
  const live = useQuery({
    queryKey: ["rule-catches"],
    queryFn: fetchCatches,
    enabled: anyOn && !fed,
    staleTime: 4_000,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });
  const liveData = fed ?? live.data;
  const data = useMemo(() => mapRules({ rules: rows, jobs, ctx, actors, catches: liveData?.today }), [rows, jobs, ctx, actors, liveData?.today]);
  const RS: Record<string, RuleShape> = useMemo(() => (Object.keys(data.RS).length ? data.RS : ruleShapes(ctx)), [data.RS, ctx]);
  const taskName = (id: string) => jobs.find((j) => j.key === id)?.name ?? id;

  const played = useRef(new Set<string>());
  const timers = useRef(new Set<number>());
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [chips, setChips] = useState<Record<string, { id: string; message: string }>>({});
  const [caught, setCaught] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<string | null>(null);
  useEffect(() => {
    const d = liveData;
    if (!d) return;
    const news = freshCatches(d.catches, Date.parse(d.now), played.current);
    if (!news.length) return;
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.current.delete(t);
        fn();
      }, ms);
      timers.current.add(t);
    };
    const without = <T,>(m: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(m).filter(([k]) => k !== key));
    for (const c of news) {
      played.current.add(c.id);
      const rule = rowsRef.current.find((r) => r.id === c.rule || (!!r.key && r.key === c.rule));
      if (!rule) continue;
      setChips((m) => ({ ...m, [rule.id]: { id: c.id, message: c.message } }));
      setCaught((m) => ({ ...m, [rule.id]: c.id }));
      later(() => setChips((m) => (m[rule.id]?.id === c.id ? without(m, rule.id) : m)), CHIP_MS);
      later(() => setCaught((m) => (m[rule.id] === c.id ? without(m, rule.id) : m)), CAUGHT_MS);
    }
    setTicked(news[news.length - 1]!.id);
  }, [liveData]);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => window.clearTimeout(t));
  }, []);
  const newest = liveData?.catches[0] ?? null;
  const tickNew = !!newest && ticked === newest.id;

  // the counter rolls when today's number changes
  const lastHits = useRef<Record<string, number | undefined>>({});
  const rolled = new Set<string>();
  for (const r of data.rules) {
    const before = lastHits.current[r.id];
    if (r.hits !== undefined && before !== undefined && before !== r.hits) rolled.add(r.id);
  }
  useEffect(() => {
    lastHits.current = Object.fromEntries(data.rules.map((r) => [r.id, r.hits]));
  }, [data.rules]);

  // ───────────── writes: the endpoints that already existed ─────────────
  const ask = useCallback(
    async <T,>(url: string, init: Parameters<typeof callJson>[1]): Promise<(T & { demo?: boolean }) | null> => {
      setBusy(true);
      try {
        const r = await callJson<T & { demo?: boolean }>(url, init);
        if (!r.ok) {
          toast(r.error ?? "صار خطأ");
          return null;
        }
        if (r.data?.demo) {
          toast("بالوضع التجريبي ما تغيّر شي");
          return null;
        }
        return r.data;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );

  const patch = async (id: string, body: object): Promise<boolean> => {
    const d = await ask<{ rule?: RuleView }>(`/api/rules/sentences/${id}`, {
      method: "PATCH",
      body,
    });
    if (!d?.rule) return false;
    const rule = d.rule;
    setRows((rs) => rs.map((x) => (x.id === id ? rule : x)));
    return true;
  };

  const setWords = async (r: RuleX, changes: Record<string, string>, idx?: number) => {
    const segs = [...r.segs.filter((s) => !(s.slot in changes)), ...Object.entries(changes).map(([slot, value]) => ({ slot, value }))];
    if ((await patch(r.id, { segs })) && idx !== undefined) {
      setPop(`${r.id}:${idx}`);
      window.setTimeout(() => setPop(null), 450);
    }
  };

  const remove = async (r: RuleX) => {
    const at = rows.findIndex((x) => x.id === r.id);
    const gone = rows[at];
    const d = await ask<{ ok?: boolean }>(`/api/rules/sentences/${r.id}`, {
      method: "DELETE",
    });
    if (!d || !gone) return;
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    setSel(null);
    toast("انحذفت القاعدة", () => {
      void (async () => {
        const back = await ask<{ rule?: RuleView }>("/api/rules/sentences", {
          method: "POST",
          body: {
            kind: gone.kind,
            segs: gone.segs,
            then: gone.then,
            scope: gone.scope,
            enabled: gone.enabled,
          },
        });
        if (back?.rule) setRows((rs) => [...rs.slice(0, at), back.rule!, ...rs.slice(at)]);
      })();
    });
  };

  const copy = async (r: RuleX) => {
    const d = await ask<{ rule?: RuleView }>(`/api/rules/sentences/${r.id}`, {
      method: "POST",
    });
    if (!d?.rule) return;
    const rule = d.rule;
    setRows((rs) => {
      const i = rs.findIndex((x) => x.id === r.id);
      return [...rs.slice(0, i + 1), rule, ...rs.slice(i + 1)];
    });
    setSel(rule.id);
    setFresh(rule.id);
    window.setTimeout(() => setFresh(null), 600);
    toast("انعملت نسخة مطفية. غيّر كلمة وشغّلها");
  };

  // ───────────── the sheets ─────────────
  const closeTo = (back: boolean) => setSheet(back ? { k: "draft" } : null);

  /** `rchip` (app.js:431): the list a word opens. The kind of word decides the list: a few words (and his own), a person, a percent, a time window, a number test. */
  const openChip = (kind: string, g: SegX, apply: (changes: Record<string, string>) => void, back: boolean, valueNow: (slot: string) => string | null) => {
    const spec = g.spec;
    const set = (v: string) => {
      const changes: Record<string, string> = { [g.slot]: v };
      // «اللي» + a field word: the word after it starts with the first suggestion of the new field (mockup `dep`)
      if (kind === "ban" && g.slot === "field") {
        const first = (RULE_VAL[v] ?? [])[0];
        if (first) changes.value = first;
      }
      apply(changes);
    };
    if (spec.key === "window")
      return setSheet({
        k: "window",
        title: spec.label,
        cur: g.raw,
        onDone: set,
        back,
      });
    if (spec.type === "cond")
      return setSheet({
        k: "cond",
        title: spec.label,
        cur: g.raw,
        onDone: set,
        back,
      });
    let opts: PickOpt[];
    let custom: PickSpec["custom"] = !spec.closed;
    let inputMode: PickSpec["inputMode"] = "text";
    if (spec.type === "actor") {
      opts = [
        { v: EVERYONE, l: "أي منفّذ" },
        ...actors.map((a) => ({
          v: a.key,
          l: a.name,
          sub: a.kind === "agent" ? "وكيل" : "شخص",
        })),
      ];
      custom = false;
    } else if (spec.type === "num") {
      opts = PERCENTS.map((n) => ({ v: n, l: `${n}%` }));
      custom = (t) => {
        const n = Number(t.replace(/[^0-9]/g, ""));
        return Number.isInteger(n) && n >= 1 && n <= 100 ? String(n) : null;
      };
      inputMode = "numeric";
    } else {
      const list = g.o ?? (spec.options ? [...spec.options] : []);
      opts = list.map((v) => ({ v, l: v }));
      const now = valueNow(g.slot);
      if (now && opts.every((x) => x.v !== now)) opts.unshift({ v: now, l: now });
    }
    setSheet({
      k: "pick",
      back,
      spec: {
        // A7: the sheet says which word of the sentence is being chosen, and that he may write his own
        title: spec.label || "اختار",
        customHint: spec.type === "num" ? "أو اكتب رقم" : "أو اكتب اللي بدك ياه",
        opts,
        cur: valueNow(g.slot),
        custom,
        inputMode,
        onPick: (v) => (closeTo(back), set(v)),
      },
    });
  };

  const rthen = (r: RuleX) =>
    setSheet({
      k: "pick",
      back: false,
      spec: {
        title: "وإذا انكسرت القاعدة؟",
        opts: BREAK_ACTIONS.map((v) => ({ v, l: v })),
        cur: r.thenRaw,
        custom: false,
        onPick: (v) => void patch(r.id, { then: v }),
      },
    });
  const rscope = (r: RuleX) =>
    setSheet({
      k: "pick",
      back: false,
      spec: {
        title: "على شو بتنطبق؟",
        opts: [{ v: "all", l: "عام (كل المهام)", ic: "stack" }, ...jobs.map((j) => ({ v: j.key, l: j.name }))],
        cur: r.scope,
        onPick: (v) => void patch(r.id, { scope: v }),
      },
    });

  // «قاعدة جديدة» (`rnew`, app.js:438): the kind first; then the sentence with its words, and a save (the old screen asked for a sound sentence before it saved: the draft sheet keeps that)
  const rnew = () =>
    setSheet({
      k: "pick",
      back: false,
      spec: {
        title: "أي نوع قاعدة؟",
        note: "اختار الشكل، وبعدها غيّر الكلمات البيضا متل ما بدك.",
        opts: Object.keys(RS).map((k) => ({
          v: k,
          l: RS[k]!.n,
          sub: RS[k]!.ex,
          ic: RS[k]!.ic,
        })),
        onPick: (k) => {
          const shape = RULE_SHAPES.find((s) => s.key === k);
          if (!shape) return;
          const values: Record<string, string> = {};
          for (const s of shape.slots) {
            const v = startValue(s);
            if (v !== null) values[s.key] = v;
          }
          setDraft({ kind: k, values, then: RS[k]?.then ?? null });
          setSheet({ k: "draft" });
        },
      },
    });

  const draftShape = draft ? RULE_SHAPES.find((s) => s.key === draft.kind) : undefined;
  const draftSegs = draft && draftShape ? Object.entries(draft.values).map(([slot, value]) => ({ slot, value })) : [];
  const draftLike: RuleLike | null = draft
    ? {
        kind: draft.kind,
        segs: draftSegs,
        then: draft.then,
        scope: defaultScope,
        enabled: true,
      }
    : null;
  const draftBad = draftLike ? validateRule(draftLike) : null;
  const draftClash = draftLike && !draftBad ? findConflicts(draftLike, rows.map(like), ctx)[0] : undefined;

  const create = async () => {
    if (!draft || draftBad || draftClash) return;
    const d = await ask<{ rule?: RuleView }>("/api/rules/sentences", {
      method: "POST",
      body: {
        kind: draft.kind,
        segs: draftSegs,
        then: draft.then,
        scope: defaultScope,
        enabled: true,
      },
    });
    if (!d?.rule) return;
    const rule = d.rule;
    setRows((rs) => [rule, ...rs]);
    setSel(rule.id);
    setFresh(rule.id);
    window.setTimeout(() => setFresh(null), 600);
    setDraft(null);
    setSheet(null);
    buzz();
  };

  // ───────────── the markup of the mockup ─────────────
  const sentence = (r: RuleX, edit: (g: SegX, i: number) => void) =>
    r.seg.map((g, i) =>
      typeof g === "string" ? (
        i === 0 ? (
          <b key={i}>{g}</b>
        ) : (
          g
        )
      ) : canEdit ? (
        <button
          key={i}
          type="button"
          className={`chip${pop === `${r.id}:${i}` ? " pop" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            edit(g, i);
          }}
        >
          {g.v}
        </button>
      ) : (
        <span key={i} className="chip">
          {g.v}
        </span>
      ),
    );

  const ruleH = (r: RuleX) => {
    const sh = RS[r.kind] ?? RS.ban!;
    const selOn = sel === r.id;
    const tk = r.scope !== "all" ? taskName(r.scope) : null;
    const chip = chips[r.id];
    const hits = r.hits;
    return (
      <div
        key={r.id}
        className={`pc r-${sh.col}${selOn ? " sel" : ""}${r.on ? "" : " off"}${fresh === r.id ? " snap" : ""}${caught[r.id] && !reduced ? " caught" : ""}`}
        data-r={r.id}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          setSel(selOn ? null : r.id);
        }}
      >
        {r.on ? (
          <span className="scanw" aria-hidden="true">
            <i />
          </span>
        ) : null}
        <span className="pc-ic">
          <AxIcon n={sh.ic} on={r.on} />
        </span>
        <div className="pc-tx">
          {sentence(r, (g, i) =>
            openChip(
              r.kind,
              g,
              (c) => void setWords(r, c, i),
              false,
              (slot) => r.segs.find((s) => s.slot === slot)?.value ?? null,
            ),
          )}
          {selOn ? (
            <span className="tl">
              وإذا انكسرت:{" "}
              {canEdit ? (
                <button type="button" className="chip" onClick={() => rthen(r)}>
                  {r.then || DASH}
                </button>
              ) : (
                <span className="chip">{r.then || DASH}</span>
              )}
              <br />
              بتنطبق على:{" "}
              {canEdit ? (
                <button type="button" className="chip" onClick={() => rscope(r)}>
                  {tk ?? "كل المهام"}
                </button>
              ) : (
                <span className="chip">{tk ?? "كل المهام"}</span>
              )}
            </span>
          ) : (
            <span className="tl one">
              {r.then || DASH}
              {tk ? `، بس بمهمة «${tk}»` : ""}
            </span>
          )}
          {selOn && canEdit ? (
            <div className="pc-act">
              <button type="button" disabled={busy} onClick={() => void copy(r)}>
                <Icon n="copy" />
                نسخة
              </button>
              <button type="button" disabled={busy} onClick={() => void remove(r)}>
                <Icon n="trash" />
                احذفها
              </button>
            </div>
          ) : null}
        </div>
        {chip ? (
          <span key={chip.id} className="grab">
            <Icon n="hand-grabbing" />
            {chip.message}
          </span>
        ) : null}
        <span className="hits" id={`rh-${r.id}`}>
          {!r.on ? (
            "موقّفة"
          ) : hits === undefined ? (
            <span title="الرقم من سجل التشغيل">{DASH}</span>
          ) : hits ? (
            <>
              مسكت{" "}
              <span key={hits} className={rolled.has(r.id) && !reduced ? "roll" : undefined}>
                {hits}
              </span>{" "}
              اليوم
            </>
          ) : (
            "ما انكسرت اليوم"
          )}
        </span>
        <button type="button" className={`tg${r.on ? " on" : ""}`} aria-label="تشغيل وإيقاف" disabled={!canEdit || busy} onClick={(e) => (e.stopPropagation(), void patch(r.id, { enabled: !r.on }))} />
      </div>
    );
  };

  const onCount = data.rules.filter((r) => r.on).length;
  const rlive = anyOn ? (
    <div className={`rlive${tickNew && !reduced ? " flash" : ""}`} id="rlive" aria-live="polite" key={tickNew ? `f-${newest!.id}` : "idle"}>
      <Icon n="shield-check" />
      <span className={tickNew && !reduced ? "tick" : undefined}>{newest ? `${catchClock(newest.at)} · ${newest.message}` : "القواعد بتحرس كل تشغيل"}</span>
    </div>
  ) : null;

  const draftRule: RuleX | null =
    draft && draftShape
      ? {
          id: "draft",
          key: null,
          kind: draft.kind,
          on: true,
          seg: shapeSentence(draftShape, ctx, draft.values),
          then: draft.then ?? "",
          thenRaw: draft.then,
          scope: defaultScope,
          segs: draftSegs,
          text: "",
        }
      : null;
  const draftCol = draft ? (RS[draft.kind]?.col ?? "ask") : "ask";
  const draftIc = draft ? (RS[draft.kind]?.ic ?? "shield-check") : "shield-check";

  return (
    <div className="pg" data-tour="sentences">
      <div className="hd">
        <h1>القواعد</h1>
        {onCount ? <p>{`${onCount} قاعدة شغّالة، وبتتفحص لحالها بكل مهمة`}</p> : null}
      </div>
      {rlive}
      {/* D212: ONE empty state (when there is no rule), then «قاعدة جديدة», then the rules (each a fold) */}
      {data.rules.length ? null : (
        <div className="opts">
          <div className="opt">
            <span className="oi">
              <Icon n="shield-check" />
            </span>
            <span>
              ما في قواعد لسا
              <small>{canEdit ? "اضغط «قاعدة جديدة» واكتب أول واحدة، مثلاً: ممنوع الرسائل والمنشورات اللي فيها اسم زبون." : "لما المالك يضيف قواعد بتظهر هون."}</small>
            </span>
          </div>
        </div>
      )}
      {canEdit ? (
        <button type="button" className="btn full" onClick={rnew}>
          <Icon n="plus" />
          قاعدة جديدة
        </button>
      ) : null}
      {data.rules.length ? <div className="chain rules">{data.rules.map(ruleH)}</div> : null}
      {children}

      {sheet?.k === "pick" ? <LegoPickSheet spec={sheet.spec} onClose={() => closeTo(sheet.back)} /> : null}
      {sheet?.k === "window" ? <WindowSheet title={sheet.title} cur={sheet.cur} onDone={(v) => (closeTo(sheet.back), sheet.onDone(v))} onClose={() => closeTo(sheet.back)} /> : null}
      {sheet?.k === "cond" ? <CondSheet title={sheet.title} cur={sheet.cur} onDone={(v) => (closeTo(sheet.back), sheet.onDone(v))} onClose={() => closeTo(sheet.back)} /> : null}
      {sheet?.k === "draft" && draft && draftRule ? (
        <LegoSheet
          open
          title={RS[draft.kind]?.n ?? "قاعدة جديدة"}
          onClose={() => {
            setDraft(null);
            setSheet(null);
          }}
        >
          <p>غيّر الكلمات البيضا متل ما بدك، وبعدها احفظها.</p>
          <div className="chain rules">
            <div className={`pc r-${draftCol}`}>
              <span className="pc-ic">
                <Icon n={draftIc} />
              </span>
              <div className="pc-tx">
                {sentence(draftRule, (g) =>
                  openChip(
                    draft.kind,
                    g,
                    (c) => setDraft((d) => (d ? { ...d, values: { ...d.values, ...c } } : d)),
                    true,
                    (slot) => draft.values[slot] ?? null,
                  ),
                )}
                <span className="tl">
                  وإذا انكسرت:{" "}
                  <button
                    type="button"
                    className="chip"
                    onClick={() =>
                      setSheet({
                        k: "pick",
                        back: true,
                        spec: {
                          title: "وإذا انكسرت القاعدة؟",
                          opts: BREAK_ACTIONS.map((v) => ({ v, l: v })),
                          cur: draft.then,
                          custom: false,
                          onPick: (v) => setDraft((d) => (d ? { ...d, then: v } : d)),
                        },
                      })
                    }
                  >
                    {draft.then ?? DASH}
                  </button>
                </span>
              </div>
            </div>
          </div>
          {draftBad || draftClash ? <p style={{ color: "var(--bad)", fontWeight: 700 }}>{draftClash ? draftClash.reason : draftBad}</p> : null}
          <button type="button" className="btn go full" disabled={!!draftBad || !!draftClash || busy} onClick={() => void create()}>
            <Icon n="check" />
            احفظ القاعدة
          </button>
          <button
            type="button"
            className="btn w full"
            onClick={() => {
              setDraft(null);
              setSheet(null);
            }}
          >
            مش هلق
          </button>
        </LegoSheet>
      ) : null}
    </div>
  );
}
