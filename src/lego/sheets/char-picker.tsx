"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { WorldSnapshot } from "@/core/world";
import { resizeToWebp } from "@/lib/world-image";
import { saveWorldAppearance, uploadWorldImage } from "@/lib/world-api";
import { Icon } from "../icon";
import { CHAR_PRESETS, charTiles, isPictureFile, nameOf, ownPicture, pickErrorSentence } from "./pick-helpers";
import { LegoSheet } from "./sheet";
import { useLegoToast } from "./toast";

/**
 * THE CHARACTER PICKER «اختار شخصية» (mockup app.js:400 `charpick`, :401 `charset`, :402 `chardel`, :399 `charup`, :120 `charApply`): the sheet «شخصية <اسمه>» with the grid `.chgrid` of the ready pictures (`.chop`, the one he has now `.on`),
 * the last tile `.chop.up` «صورة من عندك» (a file → shrunk to 512 px high → sent to the site → saved) and, below, «بدون صورة (3D)» to go back to the 3D model (the mockup's «رجّع الأصلية»).
 * Saves through `PATCH /api/world/appearance` (`saveWorldAppearance`), tells the world and the office to read again (react-query `["world"]` and `["office"]`), says it in the toast and calls `onSaved(avatarUrl)`.
 * The owner only (the endpoint checks). Rendered where the screen needs it; closes itself on a save.
 */
export function LegoCharPicker({ deskKey, current, onClose, onSaved }: { deskKey: string; current: string | null; onClose: () => void; onSaved?: (avatarUrl: string | null) => void }) {
  const qc = useQueryClient();
  const toast = useLegoToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const world = qc.getQueryData<WorldSnapshot>(["world"]);
  const name = nameOf(world, "desk", deskKey);
  const tiles = charTiles(CHAR_PRESETS, current);
  const own = ownPicture(CHAR_PRESETS, current);

  const save = async (avatarUrl: string | null, said: string) => {
    const r = await saveWorldAppearance({ kind: "desk", key: deskKey, avatarUrl });
    if (!r.ok) {
      setError(pickErrorSentence("save", r.error, r.offline));
      return;
    }
    toast(said);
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
      await save(up.data.url, "انحطت الشخصية");
    });

  const busyStyle = busy ? { opacity: 0.6, pointerEvents: "none" as const } : undefined;
  return (
    <LegoSheet open title={name ? `شخصية ${name}` : "اختار شخصية"} onClose={() => !busy && onClose()}>
      <div className="chgrid" style={busyStyle} aria-label="الشخصيات">
        {own ? (
          <button type="button" className="chop on" aria-label="صورتك الحالية" aria-pressed disabled={busy}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={own} alt="" />
          </button>
        ) : null}
        {tiles.map((t) => (
          <button key={t.key} type="button" className={`chop${t.on ? " on" : ""}`} aria-label="اختار" aria-pressed={t.on} disabled={busy} onClick={() => void run(() => save(t.url, "تغيّرت الشخصية"))}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.url} alt="" loading="lazy" />
          </button>
        ))}
        <button type="button" className="chop up" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Icon n="upload-simple" />
          <span>صورة من عندك</span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
      {current ? (
        <div className="logo-row">
          <button type="button" className="mini" disabled={busy} onClick={() => void run(() => save(null, "رجع المجسّم 3D"))}>
            <Icon n="trash" />
            بدون صورة (3D)
          </button>
        </div>
      ) : null}
      {busy ? <p role="status">عم نحفظ…</p> : null}
      {error ? (
        <p role="alert" style={{ color: "var(--bad)", fontWeight: 700 }}>
          {error}
        </p>
      ) : null}
    </LegoSheet>
  );
}
