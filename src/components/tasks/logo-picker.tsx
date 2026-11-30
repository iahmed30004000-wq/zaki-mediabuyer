"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { WorldAppearanceInput, WorldSnapshot, WorldUploadAnswer } from "@/core/world";
import type { CallResult } from "@/lib/call";
import { saveWorldAppearance, uploadWorldImage } from "@/lib/world-api";
import { resizeToWebp } from "@/lib/world-image";

/** The kinds of picture the site takes (the same list the upload answers to); the picture is shrunk to 512 px high before it is sent. */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** What we accept before shrinking: a phone photo is big, but past this it is not a logo. */
export const LOGO_MAX_BYTES = 10 * 1024 * 1024;

/** Why the chosen file cannot be a logo, in the owner's words; null when it can. */
export function logoFileProblem(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return "هاد مش صورة بتنفع. اختار صورة PNG أو JPG أو WebP.";
  if (file.size <= 0) return "الملف فاضي. اختار صورة تانية.";
  if (file.size > LOGO_MAX_BYTES) return "الصورة كبيرة كتير. اختار وحدة أصغر من 10 ميغا.";
  return null;
}

/** What the sheet says and offers for the logo that is on now. */
export function logoView(kind: "desk" | "system", current: string | null): { title: string; hint: string; pick: string; hasCurrent: boolean } {
  const has = !!current;
  return {
    title: has ? "غيّر الشعار" : "حط شعار",
    hint: kind === "desk" ? "بيطلع جنب اسمه بالمكتب." : "بيطلع على لوحة الغرفة بالمكتب.",
    pick: has ? "صورة تانية من عندك" : "صورة من عندك",
    hasCurrent: has,
  };
}

/** What a press on «احفظ» does: send the chosen picture, take the logo off, or nothing (nothing was chosen, or there was no logo to take off). */
export type LogoChoice = { file: File | null; clear: boolean };
export function logoPlan(choice: LogoChoice, current: string | null): "upload" | "clear" | "none" {
  if (choice.file) return "upload";
  if (choice.clear && current) return "clear";
  return "none";
}

/** The sentence for a call that did not work: what the site said, else a plain one. */
export function logoErrorSentence(r: Pick<CallResult<unknown>, "error" | "offline">): string {
  if (r.offline) return "ما في اتصال بالنت. جرّب مرة تانية.";
  return r.error || "ما انحفظ الشعار. جرّب مرة تانية.";
}

export interface LogoSaveDeps {
  resize: (file: Blob, maxH?: number) => Promise<Blob>;
  upload: (file: Blob) => Promise<CallResult<WorldUploadAnswer>>;
  save: (input: WorldAppearanceInput) => Promise<CallResult<{ ok: true }>>;
}
export const LOGO_DEPS: LogoSaveDeps = { resize: resizeToWebp, upload: uploadWorldImage, save: saveWorldAppearance };

/** The whole save: shrink → send → write to the desk/room. Never throws; the answer is the new address (null = logo taken off) or the sentence to show. */
export async function saveLogo(kind: "desk" | "system", keyOf: string, choice: LogoChoice, current: string | null, deps: LogoSaveDeps = LOGO_DEPS): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const plan = logoPlan(choice, current);
  if (plan === "none") return { ok: false, error: "اختار صورة أول." };
  try {
    let url: string | null = null;
    if (plan === "upload" && choice.file) {
      const problem = logoFileProblem(choice.file);
      if (problem) return { ok: false, error: problem };
      const png = await deps.resize(choice.file, 512);
      const up = await deps.upload(png);
      if (!up.ok || !up.data?.url) return { ok: false, error: logoErrorSentence(up) };
      url = up.data.url;
    }
    const saved = await deps.save({ kind, key: keyOf, logoUrl: url });
    if (!saved.ok) return { ok: false, error: logoErrorSentence(saved) };
    return { ok: true, url };
  } catch {
    return { ok: false, error: "ما قدرت أجهّز الصورة. جرّب صورة تانية." };
  }
}

/**
 * «حط شعار …» (docs/lego/world-pack/PROMPT.md · W5): the logo of a system (on its room sign) or of a bot (next to his name). A sheet: what is on now, «صورة من عندك» (a picture from the phone), «شيل الشعار», and «احفظ».
 * The picture is shrunk on the phone, the site keeps its own copy, and the office and the 3D world redraw from the saved address.
 */
export function LogoPicker({ kind, keyOf, current, onClose, onSaved }: { kind: "desk" | "system"; keyOf: string; current: string | null; onClose: () => void; onSaved?: (logoUrl: string | null) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [clear, setClear] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const v = logoView(kind, current);
  const shown = clear ? null : (preview ?? current);
  const plan = logoPlan({ file, clear }, current);

  const choose = (f: File | undefined) => {
    if (!f) return;
    const problem = logoFileProblem(f);
    setError(problem);
    if (problem) return;
    setFile(f);
    setClear(false);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await saveLogo(kind, keyOf, { file, clear }, current);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    toast(r.url ? "انحط الشعار" : "انشال الشعار", "success");
    await Promise.all([qc.invalidateQueries({ queryKey: ["world"] }), qc.invalidateQueries({ queryKey: ["office"] })]);
    onSaved?.(r.url);
    onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{v.title}</SheetTitle>
          <SheetDescription>{v.hint}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <div className="flex min-h-24 items-center justify-center rounded-xl border border-border bg-surface-1 p-3">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shown} alt="الشعار" className="max-h-24 max-w-full object-contain" />
            ) : (
              <p className="text-base text-fg-muted">ما في شعار هلق.</p>
            )}
          </div>
          <Input ref={fileRef} type="file" accept={LOGO_TYPES.join(",")} className="hidden" aria-label="اختار صورة الشعار" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
              {v.pick}
            </Button>
            {v.hasCurrent && !clear ? (
              <Button variant="ghost" onClick={() => { setClear(true); setFile(null); setError(null); }} disabled={busy}>
                شيل الشعار
              </Button>
            ) : null}
          </div>
          {file ? <p className="text-sm text-fg-muted">الصورة جاهزة. دوس «احفظ» ليبين الشعار.</p> : null}
          {clear ? <p className="text-sm text-fg-muted">رح ينشال الشعار لما تدوس «احفظ».</p> : null}
          {error ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          ) : null}
        </SheetBody>
        <SheetFooter>
          <Button block loading={busy} disabled={plan === "none"} onClick={submit}>
            احفظ
          </Button>
          <Button variant="secondary" block disabled={busy} onClick={onClose}>
            سكّر
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** The logo picker for a desk of the open sheet: the logo he has now is read from the world the page already holds (nothing is asked again). */
export function DeskLogoPicker({ deskKey, onClose, onSaved }: { deskKey: string; onClose: () => void; onSaved?: (logoUrl: string | null) => void }) {
  const qc = useQueryClient();
  const current = qc.getQueryData<WorldSnapshot>(["world"])?.desks.find((d) => d.key === deskKey)?.logoUrl ?? null;
  return <LogoPicker kind="desk" keyOf={deskKey} current={current} onClose={onClose} {...(onSaved ? { onSaved } : {})} />;
}
