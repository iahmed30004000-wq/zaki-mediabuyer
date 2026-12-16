"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Tap } from "@/components/ui/tap";
import { cn } from "@/lib/utils";
import { GROUP_STATE_AR, VERDICT_AR, type Tone } from "@/core/video-verdict";
import type { GroupVerdictRow, VideoRow } from "@/server/video-verdict-plan";

/** The owner's colours, by role (tokens only): green = succeeded, orange = wronged, red = failed. A colour is never alone: its word is always beside it. */
const DOT: Record<Tone, string> = { ok: "bg-ok", wronged: "bg-warn", bad: "bg-danger" };
const TEXT: Record<Tone, string> = { ok: "text-ok", wronged: "text-warn", bad: "text-danger" };
const EDGE: Record<Tone, string> = { ok: "border-s-ok", wronged: "border-s-warn", bad: "border-s-danger" };

function Word({ tone, word }: { tone: Tone; word: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold", TEXT[tone])}>
      <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", DOT[tone])} />
      {word}
    </span>
  );
}

function VideoLine({ v }: { v: VideoRow }) {
  return (
    <li className={cn("space-y-1 rounded-card border border-border border-s-4 bg-surface-1 px-3 py-2", v.tone ? EDGE[v.tone] : "border-s-border")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span dir="ltr" className="text-base font-bold text-fg">{v.video}</span>
        {v.verdict && v.tone ? <Word tone={v.tone} word={VERDICT_AR[v.verdict]} /> : <span className="text-sm text-fg-muted">بلا حكم</span>}
        {!v.live ? <span className="text-sm text-fg-muted">موقّف</span> : null}
        {v.stop ? <span className="text-sm font-bold text-danger">رح ينوقّف إعلانو</span> : null}
        {v.stopHeld ? <span className="text-sm text-fg-muted">كان لازم ينوقّف بس المجموعة بدها تضل فيها فيديوهات</span> : null}
      </div>
      <p className="text-sm text-fg-muted">{v.why}</p>
      {v.ruleName ? <p className="text-sm text-fg-muted">القاعدة: {v.ruleName}</p> : null}
    </li>
  );
}

function GroupRow({ g, openAtFirst }: { g: GroupVerdictRow; openAtFirst: boolean }) {
  const [open, setOpen] = useState(openAtFirst);
  const stops = g.videos.filter((v) => v.stop).length;
  return (
    <li className="rounded-card border border-border bg-surface-1">
      <Tap onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-13 w-full items-center gap-3 px-3 py-2 text-start">
        <Word tone={g.tone} word={GROUP_STATE_AR[g.state]} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold text-fg">{g.name}</span>
          <span className="block truncate text-sm text-fg-muted">
            {g.videos.length} فيديو{g.state === "success" ? ` · ${g.liveVideos} شغّال` : ""}
            {stops ? ` · ${stops} رح ينوقّفوا` : ""}
          </span>
        </span>
        <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-fg-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </Tap>
      {open ? (
        <ul className="space-y-2 border-t border-border px-3 py-3">
          {g.videos.map((v) => (
            <VideoLine key={v.adId} v={v} />
          ))}
          {g.videosCut ? <li className="text-sm text-fg-muted">و{g.videosCut} فيديو تانيين ما انعرضوا (الأهم أول).</li> : null}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The two layers (the owner, 16/12): the ad groups on top, one row each with its colour and its word (a running group is green, a stopped one red), and under a pressed group its videos, each in its own colour
 * (success green · wronged orange · failed red) with the word and a «why» line of its own numbers. Read only; nothing here changes anything.
 */
export function VerdictLayers({ groups }: { groups: readonly GroupVerdictRow[] }) {
  if (groups.length === 0) return <p className="text-base text-fg-muted">ما لقينا مجموعات فيها فيديوهات بأسماء البنك.</p>;
  return (
    <ul className="space-y-2">
      {groups.map((g, i) => (
        <GroupRow key={g.adSetId} g={g} openAtFirst={i === 0 && groups.length <= 3} />
      ))}
    </ul>
  );
}
