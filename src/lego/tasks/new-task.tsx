"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { emptyDraft, type JobDraft } from "@/core/job-draft";
import { pieceStep } from "@/core/job-draft";
import { readSentence } from "@/core/piece-reader";
import { SHAPES, defaultSlots, pieceContext, type PieceContext } from "@/core/pieces";
import { callJson } from "@/lib/call";
import { FROM_ASSISTANT, leaveJobDraft } from "@/lib/job-draft-handoff";
import { Icon } from "../icon";
import { LegoSheet, useLegoToast } from "../sheets";
import type { KindMap } from "../types";
import { Mini } from "./mini";

/**
 * «مهمة جديدة» (mockup app.js:318 `new` · `say` · `tpl` · `blank` · `newTask`): the sheet with the sentence box «ركّبها من كلامي», the three examples, the templates (the site's eight shapes) and «ابدأ فاضي».
 * On the site nothing is saved by a tap here (the mockup creates the task at once): the sentence — read by the assistant when it is connected, else by the keyword reader on the page — or the template becomes a DRAFT that opens «مهمة جديدة»
 * for the owner to look at and approve («اعتمد المهمة»), exactly as the assistant's own card does (`leaveJobDraft`). «ابدأ فاضي» opens it empty.
 */
export interface NewTaskData {
  assistantOn: boolean;
  systems: readonly { key: string; name: string; capabilities: readonly string[]; active: boolean }[];
  actors: readonly { key: string; name: string; kind: "person" | "agent" }[];
}

/** Three sentences that read well (the mockup's, with no person's name). */
export const EXAMPLES = ["كل يوم الساعة 9 دوّر على منتجات رابحة بتيكتوك، شيل المكرر، اختار أقوى 5 وانشرهم بالورك سبيس", "كل يوم 11:30 اقرا الطلبات الجاهزة للشحن وسلّم القائمة للفريق، وبعدها ابعت رسالة", "راقب مجلد الفيديوهات بالدرايف، شيل المكرر، سجّل بالشيت واستنّى موافقتي"];

interface Answer {
  draft?: JobDraft | null;
  say?: string;
  demo?: boolean;
}

export function NewTaskSheet({ open, onClose, data, T }: { open: boolean; onClose: () => void; data: NewTaskData; T: KindMap }) {
  const router = useRouter();
  const toast = useLegoToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ctx: PieceContext = pieceContext({ systems: data.systems, actors: data.actors });

  const leave = (draft: JobDraft) => {
    if (!leaveJobDraft(draft)) return toast("المتصفح ما سمح بنقل المسودة");
    // no onClose() first: closing a sheet goes Back over its history entry and that cancelled the push; the page leaves and the sheet goes with it
    router.push(`/tasks/new${FROM_ASSISTANT}`);
  };

  const say = async (sentence: string) => {
    const x = sentence.trim();
    if (!x) return toast("اكتب شو بدك المهمة تعمل");
    setBusy(true);
    try {
      let draft: JobDraft | null = null;
      if (data.assistantOn) {
        const r = await callJson<Answer>("/api/assistant/draft-job", { method: "POST", body: { sentence: x } });
        if (r.ok && r.data?.draft) draft = r.data.draft;
        else if (!r.ok) return toast(r.error ?? "صار خطأ، جرّب كمان مرة");
        else if (r.data?.demo) return toast(r.data.say ?? "بالوضع التجريبي ما في مساعد");
      } else {
        const r = readSentence(x, { systems: data.systems, actors: data.actors });
        if (r.refused) return toast(r.refused);
        draft = r.draft;
      }
      if (!draft?.steps.length) return toast("ما لقيت قطع بهالجملة. جرّب مثال أو قالب");
      leave(draft);
    } finally {
      setBusy(false);
    }
  };

  const shape = (i: number) => {
    const s = SHAPES[i]!;
    leave(emptyDraft({ name: s.name, steps: s.pieces.map((k) => pieceStep(k, {}, ctx, defaultSlots(k, ctx))) }));
  };

  return (
    <LegoSheet open={open} title="مهمة جديدة" onClose={onClose}>
      <p>احكيها بكلامك، أو خد قالب جاهز وعدّل عليه.</p>
      <textarea id="say" placeholder="متل: كل يوم الساعة 9 دوّر على منتجات رابحة بتيكتوك وانشرهم بالورك سبيس" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn full" disabled={busy} onClick={() => void say(text)}>
        <Icon n="magic-wand" />
        ركّبها من كلامي
      </button>
      <div className="exs">
        {EXAMPLES.map((x, i) => (
          <button key={i} type="button" className="ex" onClick={() => { setText(x); void say(x); }}>
            {x}
          </button>
        ))}
      </div>
      <p>{data.assistantOn ? "Claude هو اللي بيركّبها من كلامك، وإنت بتراجعها قبل ما تعتمدها." : "هاي بتقرا كلمات معروفة. لما تربط المساعد من الإعدادات هو اللي بيركّبها من كلامك."}</p>
      <div className="sep">أو من قالب</div>
      <div className="tpls">
        {SHAPES.map((s, i) => (
          <button key={s.key} type="button" className="tpl" onClick={() => shape(i)}>
            <b>
              <Icon n={T[s.pieces[0]!]?.ic ?? "rocket"} />
              {s.name}
            </b>
            <Mini ps={s.pieces.map((k) => ({ k }))} T={T} />
          </button>
        ))}
      </div>
      <div className="sep">أو</div>
      <button type="button" className="btn w full" onClick={() => router.push("/tasks/new")}>
        ابدأ فاضي
      </button>
    </LegoSheet>
  );
}
