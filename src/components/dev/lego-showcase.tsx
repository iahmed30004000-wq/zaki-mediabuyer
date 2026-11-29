"use client";

import { useState } from "react";
import { BookOpen, Megaphone, Search, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Character, CHARACTER_STATES, type CharacterState } from "@/components/ui/character";
import { Desk } from "@/components/ui/desk";
import { GoalBar } from "@/components/ui/goal-bar";
import { MiniChain } from "@/components/ui/mini-chain";
import { OfficeRoom } from "@/components/ui/office-room";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { PIECE_STATES, PIECE_STATE_AR, Piece, PieceChain, WordChip, type PieceState } from "@/components/ui/piece";
import { PieceTray } from "@/components/ui/piece-tray";
import { SectionTitle } from "@/components/ui/section-title";
import { SuggestRow } from "@/components/ui/suggest-row";
import { pieceVerb, suggestNext, pieceDef, type FamilyKey } from "@/core/pieces";

const STATE_LINE: Record<CharacterState, string> = { working: "عم يقرا من نظام الطلبات", waiting: "ناطر موافقتك", cut: "مقطوع عن الورك سبيس", ready: "جاهز", off: "موقوف" };
const RESULT: Partial<Record<PieceState, string>> = { done: "قرا 12 طلب جديد", stopped: "وقفت: النظام ما رد" };

/** The LEGO kit in every state, in both themes (docs/lego/SPEC.md · L1). Examples for looking at the shapes — not one of these is real. */
export function LegoShowcase() {
  const [tray, setTray] = useState(true);
  const [chip, setChip] = useState("نظام الطلبات");
  const [added, setAdded] = useState<string[]>([]);
  const sug = suggestNext("read").map((key) => {
    const d = pieceDef(key)!;
    return { key, family: d.family as FamilyKey, icon: PIECE_ICONS[d.icon]!, verb: pieceVerb(key) };
  });
  return (
    <div id="lego-kit" className="space-y-6">
      <section className="space-y-3">
        <SectionTitle>القطع — كل الحالات</SectionTitle>
        <PieceChain>
          {PIECE_STATES.map((st, i) => (
            <Piece
              key={st}
              family={(["get", "proc", "ai", "flow", "ppl", "out", "get"] as const)[i]!}
              icon={[BookOpen, Search, ShieldCheck, Send, Megaphone, BookOpen, Search][i]!}
              verb={["اقرا", "دوّر على", "استنّى موافقتي", "ابعت رسالة", "انشر", "اقرا", "دوّر على"][i]!}
              state={st}
              result={RESULT[st]}
              joint={i === 0 ? "bottom" : i === PIECE_STATES.length - 1 ? "top" : "both"}
              doer={<Character kind={i % 2 ? "agent" : "person"} tone={i + 1} state={st === "running" ? "working" : st === "waiting" ? "waiting" : st === "stopped" ? "cut" : "ready"} size={32} />}
              doerCut={st === "stopped"}
              tail={st === "waiting" ? <>وإذا رفضت: <WordChip>وقّف</WordChip></> : undefined}
              onTap={() => undefined}
              label={`${PIECE_STATE_AR[st]}`}
            >
              {st === "off" ? "مطفية" : PIECE_STATE_AR[st]} <WordChip empty={st === "resting"} open={st === "selected"} onClick={() => setChip(chip === "نظام الطلبات" ? "الورك سبيس" : "نظام الطلبات")} pop={st === "done"}>{st === "resting" ? "…" : chip}</WordChip> و <WordChip>كلمة طويلة شوي</WordChip>
            </Piece>
          ))}
        </PieceChain>
      </section>

      <section className="space-y-3">
        <SectionTitle>شو بعدها؟ والصينية</SectionTitle>
        <SuggestRow suggestions={sug} onPick={(k) => setAdded((a) => [...a, k])} onAll={() => setTray((t) => !t)} />
        {added.length ? <p className="text-sm text-fg-muted">انضاف: {added.map((k) => pieceVerb(k)).join("، ")}</p> : null}
        <Button variant="secondary" size="sm" onClick={() => setTray((t) => !t)}>
          {tray ? "سكّر الصينية" : "افتح الصينية"}
        </Button>
        <PieceTray inline open={tray} onClose={() => setTray(false)} onAdd={(k) => setAdded((a) => [...a, k])} />
      </section>

      <section className="space-y-3">
        <SectionTitle>سلسلة صغيرة</SectionTitle>
        <MiniChain
          pieces={[
            { family: "get", icon: BookOpen },
            { family: "proc", icon: Search, state: "done" },
            { family: "ai", icon: Send, state: "running" },
            { family: "flow", icon: ShieldCheck, state: "waiting" },
            { family: "ppl", icon: Send, state: "stopped" },
            { family: "out", icon: Megaphone, state: "off" },
          ]}
        />
        <MiniChain max={5} pieces={Array.from({ length: 8 }, (_, i) => ({ family: (["get", "proc", "ai", "flow", "ppl", "out"] as const)[i % 6]!, icon: BookOpen }))} />
      </section>

      <section className="space-y-3">
        <SectionTitle>الشخصيات</SectionTitle>
        <div className="grid grid-cols-5 gap-2">
          {CHARACTER_STATES.map((st, i) => (
            <div key={st} className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-1 p-2">
              <Character kind="agent" tone={i + 1} state={st} size={44} />
              <span className="text-sm text-fg-muted">{st}</span>
            </div>
          ))}
          {CHARACTER_STATES.map((st, i) => (
            <div key={st} className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-1 p-2">
              <Character kind={i === 0 ? "owner" : "person"} tone={i + 1} state={st} size={44} />
              <span className="text-sm text-fg-muted">{i === 0 ? "المالك" : "شخص"}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <SectionTitle>المكتب</SectionTitle>
        <OfficeRoom name="الوكلاء" count={4} columns={2}>
          <Desk name="وكيل أ" kind="agent" tone={1} state="working" icon={BookOpen} line={STATE_LINE.working} onTap={() => undefined} />
          <Desk name="وكيل ب" kind="agent" tone={4} state="waiting" icon={ShieldCheck} line={STATE_LINE.waiting} onTap={() => undefined} />
          <Desk name="وكيل ج" kind="agent" tone={3} state="cut" icon={Send} cut line={STATE_LINE.cut} onTap={() => undefined} />
          <Desk name="وكيل د" kind="agent" tone={2} state="off" inactive line={STATE_LINE.off} onTap={() => undefined} />
        </OfficeRoom>
        <OfficeRoom name="فريق التأكيد" count={3} columns={3}>
          <Desk name="المالك" kind="owner" tone={5} state="ready" line={STATE_LINE.ready} onTap={() => undefined} />
          <Desk name="شخص ب" kind="person" tone={6} state="working" icon={Search} line="عم يراجع قائمة" onTap={() => undefined} />
          <Desk name="شخص ج" kind="person" tone={2} state="off" inactive line={STATE_LINE.off} onTap={() => undefined} />
        </OfficeRoom>
      </section>

      <section className="space-y-3">
        <SectionTitle>الأهداف</SectionTitle>
        <GoalBar name="هدف أسبوعي" reached={2700} target={5000} expected={2400} state="ahead" pace="لازم 620 باليوم، وإحنا على 740" period="هالأسبوع" unit="لايك" />
        <GoalBar name="هدف أسبوعي" reached={1500} target={5000} expected={2400} state="behind" pace="لازم 880 باليوم، وإحنا على 540" period="هالأسبوع" />
        <GoalBar name="هدف أسبوعي" reached={null} target={null} state={null} pace={null} period="هالأسبوع" />
      </section>
    </div>
  );
}
