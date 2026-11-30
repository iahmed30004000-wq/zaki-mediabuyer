"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ImageOff, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { CHAR_PRESETS } from "@/components/ui/world/assets";
import type { WorldSnapshot } from "@/core/world";
import { resizeToWebp } from "@/lib/world-image";
import { saveWorldAppearance, uploadWorldImage } from "@/lib/world-api";
import { cn } from "@/lib/utils";

/** One tile of the grid: a preset picture, and whether it is the one the bot has now. */
export interface CharTile {
  key: string;
  url: string;
  on: boolean;
}

/** The presets as tiles, in order; the tile whose address is the current picture is marked (an upload of his own marks none). */
export function charTiles(presets: readonly { key: string; url: string }[], current: string | null): CharTile[] {
  return presets.filter((p) => p.url).map((p) => ({ key: p.key, url: p.url, on: current !== null && current === p.url }));
}

/** The bot has a picture of his own (not one of the presets): it shows as its own tile. */
export function ownPicture(presets: readonly { url: string }[], current: string | null): string | null {
  return current && !presets.some((p) => p.url === current) ? current : null;
}

/** The picture a desk has now, from the world the site last said (null: none, he is a 3D model). */
export function currentAvatarOf(world: Pick<WorldSnapshot, "desks"> | undefined | null, deskKey: string): string | null {
  return world?.desks.find((d) => d.key === deskKey)?.avatarUrl ?? null;
}

export type PickStep = "resize" | "upload" | "save";

/** The sentence to show when a step did not work: the site's own sentence when it gave one, else a plain one for that step. */
export function pickErrorSentence(step: PickStep, error: string | null | undefined, offline = false): string {
  const said = (error ?? "").trim();
  if (offline && said) return said;
  if (said && !/^صار خطأ \(\d+\)$/.test(said)) return said;
  if (step === "resize") return "ما قدرنا نقرا الصورة. جرّب صورة تانية.";
  if (step === "upload") return "ما انرفعت الصورة. جرّب مرة تانية.";
  return "ما انحفظت الشخصية. جرّب مرة تانية.";
}

/** Only a picture can be a character. */
export const isPictureFile = (f: { type: string }): boolean => f.type.startsWith("image/");

/**
 * «اختار شخصية» (docs/lego/world-pack/PROMPT.md · W5): a grid of the ready pictures, «صورة من عندك» (shrunk to 512 px high, sent to the site, then saved) and «بدون صورة (3D)» to go back to the 3D model.
 * Opened from the sheet of a bot; the owner only. After saving it tells the world and the office to read again.
 */
export function CharPicker({ deskKey, current, onClose, onSaved }: { deskKey: string; current: string | null; onClose: () => void; onSaved?: (avatarUrl: string | null) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tiles = charTiles(CHAR_PRESETS, current);
  const own = ownPicture(CHAR_PRESETS, current);

  const save = async (avatarUrl: string | null) => {
    const r = await saveWorldAppearance({ kind: "desk", key: deskKey, avatarUrl });
    if (!r.ok) {
      setError(pickErrorSentence("save", r.error, r.offline));
      return;
    }
    toast(avatarUrl ? "تغيّرت الشخصية" : "رجع المجسّم 3D");
    await Promise.all([qc.invalidateQueries({ queryKey: ["world"] }), qc.invalidateQueries({ queryKey: ["office"] })]);
    onSaved?.(avatarUrl);
    onClose();
  };

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  const upload = (file: File) =>
    run(async () => {
      if (!isPictureFile(file)) {
        setError("اختار صورة (PNG أو JPG أو WebP).");
        return;
      }
      let png: Blob;
      try {
        png = await resizeToWebp(file, 512);
      } catch {
        setError(pickErrorSentence("resize", null));
        return;
      }
      const up = await uploadWorldImage(png);
      if (!up.ok || !up.data?.url) {
        setError(pickErrorSentence("upload", up.error, up.offline));
        return;
      }
      await save(up.data.url);
    });

  const tile = "relative grid size-20 place-items-center overflow-hidden rounded-2xl border bg-surface-2";

  return (
    <Sheet open onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>اختار شخصية</SheetTitle>
          <SheetDescription>اختار صورة جاهزة، أو حط صورة من عندك.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          {tiles.length === 0 && !own ? <p className="text-base text-fg-muted">ما في شخصيات جاهزة هلق. فيك تحط صورة من عندك.</p> : null}
          <ul className="m-0 grid list-none grid-cols-3 justify-items-center gap-3 p-0 min-[420px]:grid-cols-4" aria-label="الشخصيات">
            {own ? (
              <li>
                <Tap className={cn(tile, "border-fg")} aria-label="صورتك الحالية" aria-pressed disabled={busy}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={own} alt="" className="size-full object-cover" />
                  <Check className="absolute end-1 top-1 size-5 rounded-full bg-fg p-0.5 text-bg" aria-hidden />
                </Tap>
              </li>
            ) : null}
            {tiles.map((t) => (
              <li key={t.key}>
                <Tap className={cn(tile, t.on ? "border-2 border-fg" : "border-border hover:border-fg")} aria-label="اختار" aria-pressed={t.on} disabled={busy} onClick={() => void run(() => save(t.url))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.url} alt="" loading="lazy" className="size-full object-contain" />
                  {t.on ? <Check className="absolute end-1 top-1 size-5 rounded-full bg-fg p-0.5 text-bg" aria-hidden /> : null}
                </Tap>
              </li>
            ))}
            <li>
              <Tap className={cn(tile, "gap-1 border-dashed border-border text-sm font-semibold text-fg-muted hover:border-fg hover:text-fg")} aria-label="صورة من عندك" disabled={busy} onClick={() => fileRef.current?.click()}>
                <span className="grid justify-items-center gap-1 px-1 text-center">
                  <Upload className="size-5" aria-hidden />
                  <span>صورة من عندك</span>
                </span>
              </Tap>
            </li>
          </ul>
          <Input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            tabIndex={-1}
            aria-hidden
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          {busy ? (
            <p role="status" className="text-base text-fg-muted">
              عم نحفظ…
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg border border-danger px-3 py-2 text-base font-semibold text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" disabled={busy || !current} onClick={() => void run(() => save(null))}>
              <ImageOff className="size-4" aria-hidden />
              بدون صورة (3D)
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
              سكّر
            </Button>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

/** The picker for a desk of the open sheet: the picture he has now is read from the world the page already holds (nothing is asked again). */
export function DeskCharPicker({ deskKey, onClose, onSaved }: { deskKey: string; onClose: () => void; onSaved?: (avatarUrl: string | null) => void }) {
  const qc = useQueryClient();
  return <CharPicker deskKey={deskKey} current={currentAvatarOf(qc.getQueryData<WorldSnapshot>(["world"]), deskKey)} onClose={onClose} onSaved={onSaved} />;
}
