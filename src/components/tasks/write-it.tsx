"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { LIMITS } from "@/core/assistant";
import { MiniChain } from "@/components/ui/mini-chain";
import { PIECE_ICONS } from "@/components/ui/piece-icons";
import { VERB_AR, type DraftStep, type JobDraft } from "@/core/job-draft";
import { readSentence } from "@/core/piece-reader";
import { pieceDef, starterCatalog, type FamilyKey } from "@/core/pieces";
import type { PieceCatalog } from "@/server/lego";
import { RECIPE_TITLE, recipeSteps } from "@/core/recipes";
import { callJson } from "@/lib/call";

interface Answer {
  ok?: boolean;
  demo?: boolean;
  setup?: boolean;
  draft?: JobDraft | null;
  sentence?: string | null;
  say?: string;
}

/** «هاي بدها مفتاح المساعد — اربطه من الإعدادات ← الربط» — what the tab says when no assistant is connected; the two other ways of making a job keep working. */
export function NeedsKey({ message }: { message: string }) {
  return (
    <div className="space-y-3">
      <p className="text-base leading-7 text-fg">{message}</p>
      <Link href="/settings/connections" className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface-2 px-4 text-base font-semibold text-fg hover:bg-surface-1">
        افتح الإعدادات ← الربط
      </Link>
    </div>
  );
}

/**
 * «اكتبها بجملة» (docs/rebuild-v6/02-screens.md §3.7): a box for the sentence and «جهّزها»; the assistant answers with a draft, shown as «هيك فهمتها — صح؟»: the sentence of the draft and its steps, with
 * «اعتمدها» (the same save as every other way) and «عدّلها بإيدي» (opens «ركّبها» filled in). Nothing is saved before «اعتمدها». When the assistant is not connected the tab says how to connect it.
 */
export function WriteIt({
  on,
  needsKey,
  names,
  saving,
  onApprove,
  onEdit,
  catalog = starterCatalog(),
}: {
  on: boolean;
  needsKey: string;
  /** the owner's systems and team: what the keyword reader (no assistant) matches the words against */
  catalog?: PieceCatalog;
  /** keys to names, for the words of the draft's sentence */
  names: Readonly<Record<string, string>>;
  saving: boolean;
  onApprove: (draft: JobDraft) => void;
  onEdit: (draft: JobDraft) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<string | null>(null);
  const [got, setGot] = useState<{ draft: JobDraft; sentence: string; missed?: string[]; understood?: string[]; complete?: boolean } | null>(null);
  const [ask, setAsk] = useState<string | null>(null);

  // no assistant: the words are read by the keyword reader here, on the page — nothing leaves it, and it says what it did not understand
  const assistantOn = on && !setup;

  const prepare = async () => {
    const sentence = text.trim();
    if (sentence.length < 3) return setError("اكتب المهمة بجملة");
    if (!assistantOn) {
      setError(null);
      setAsk(null);
      const r = readSentence(sentence, { systems: catalog.systems, actors: catalog.actors });
      if (r.refused) {
        setGot(null);
        return setError(r.refused);
      }
      if (!r.draft.steps.length) {
        setGot(null);
        return setAsk("ما فهمت أي خطوة من الجملة. جرّب تبدأ كل خطوة بفعل: اقرا، دوّر، شيل المكرر، قارن، اكتب، انشر، بلّغني… أو ابدأ فاضي وركّبها قطعة قطعة.");
      }
      return setGot({ draft: r.draft, sentence: r.understood.join(" · "), missed: r.missed, understood: r.understood, complete: r.complete });
    }
    setBusy(true);
    setError(null);
    setAsk(null);
    setGot(null);
    try {
      const r = await callJson<Answer>("/api/assistant/draft-job", { method: "POST", body: { sentence } });
      if (!r.ok) {
        if (r.data?.setup) return setSetup(r.error ?? needsKey);
        return setError(r.error ?? "صار خطأ، جرّب كمان مرة");
      }
      if (r.data?.demo) return setError(r.data.say ?? "بالوضع التجريبي ما في مساعد");
      if (r.data?.draft) return setGot({ draft: r.data.draft, sentence: r.data.sentence ?? "" });
      // no draft: the assistant is asking for what was missing, or could not make one
      setAsk(r.data?.say?.trim() || "ما قدرت أفهمها كاملة — زيد تفصيل: مين بينفّذها، وإيمتى، وشو يعمل.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Field label="اكتب المهمة بجملة" hint="مثلاً: كل يوم الساعة 9:30 خلّي Claude يقرا المخزون ويبلّغني لو في منتج ناقص">
        <Textarea
          rows={3}
          value={text}
          maxLength={LIMITS.question}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
      </Field>
      {assistantOn ? (
        <p className="text-sm text-fg-muted">الجملة بتروح للمساعد من غير أي رقم هاتف أو بيانات زبون. هو بيجهّز مسودة بس، وإنت بتراجعها وبتعتمدها.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-fg-muted">المساعد مش مربوط، فبقرا الجملة بكلماتها البسيطة هون بالصفحة (ما بيروح شي لبرّا) وبقلك شو ما فهمت. {setup ?? needsKey}</p>
          <Link href="/settings/connections" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
            افتح الإعدادات ← الربط
          </Link>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-base font-semibold text-danger">
          {error}
        </p>
      ) : null}
      <Button size="lg" loading={busy} disabled={!text.trim()} onClick={() => void prepare()}>
        جهّزها
      </Button>

      {ask ? (
        <section aria-live="polite" className="space-y-2 rounded-2xl border border-border bg-surface-2 p-4">
          <h3 className="font-display text-base font-extrabold text-fg">المساعد بيسأل</h3>
          <p className="text-base leading-7 text-fg">{ask}</p>
          <p className="text-sm text-fg-muted">زيد الجواب على الجملة فوق وجرّب «جهّزها» كمان مرة.</p>
        </section>
      ) : null}

      {got ? (
        <section aria-live="polite" className="space-y-3 rounded-2xl border border-border bg-surface-1 p-4">
          <h3 className="font-display text-lg font-extrabold text-fg">هيك فهمتها — صح؟</h3>
          <p className="text-base font-semibold text-fg">{got.draft.name}</p>
          <p className="text-base text-fg-muted">{got.sentence}</p>
          {got.draft.recipe ? (
            <ol className="list-decimal space-y-1 ps-5 text-base text-fg">
              {recipeSteps(got.draft.recipe.name, got.draft.recipe.params, names).map((s, i) => (
                <li key={i}>{`${VERB_AR[s.verb]}: ${s.text}`}</li>
              ))}
              <li className="list-none text-sm text-fg-muted">وصفة «{RECIPE_TITLE[got.draft.recipe.name]}» — الموقع بينفّذها لحاله</li>
            </ol>
          ) : (
            <>
              <MiniChain
                pieces={got.draft.steps.map((s) => {
                  const def = s.piece ? pieceDef(s.piece) : undefined;
                  return { family: (def ? def.family : "legacy") as FamilyKey | "legacy", icon: PIECE_ICONS[def?.icon ?? "Type"] ?? PIECE_ICONS.Type!, label: s.text };
                })}
              />
              <ol className="list-decimal space-y-1 ps-5 text-base text-fg">
                {got.draft.steps.map((s: DraftStep, i) => (
                  <li key={i}>{s.piece ? s.text : `${VERB_AR[s.verb]}: ${s.text}`}</li>
                ))}
              </ol>
            </>
          )}
          {got.missed?.length ? (
            <div role="status" className="space-y-1 rounded-xl border border-warn bg-surface-2 p-3">
              <p className="text-base font-semibold text-warn">ما فهمت هاي الأجزاء:</p>
              <ul className="list-disc ps-5 text-base text-fg">
                {got.missed.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
              <p className="text-sm text-fg-muted">زيدها قطعة بإيدك، أو عدّل الجملة وجرّب كمان مرة.</p>
            </div>
          ) : null}
          {!assistantOn && got.complete === false && !got.missed?.length ? <p className="text-sm text-fg-muted">في كلمات ناقصة (مين بينفّذها، أو أي نظام): اضغط «عدّلها بإيدي» وكمّلها بلمسة.</p> : null}
          <div className="flex flex-wrap gap-3">
            {assistantOn || got.complete ? (
              <Button size="lg" loading={saving} onClick={() => onApprove(got.draft)}>
                اعتمدها
              </Button>
            ) : null}
            <Button size="lg" variant="secondary" disabled={saving} onClick={() => onEdit(got.draft)}>
              عدّلها بإيدي
            </Button>
          </div>
          <p className="text-sm text-fg-muted">ما انحفظ شي لسا.</p>
        </section>
      ) : null}
    </div>
  );
}
