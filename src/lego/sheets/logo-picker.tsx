"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { WorldSnapshot } from "@/core/world";
import { Icon } from "../icon";
import { LOGO_TYPES, logoFileProblem, nameOf, saveLogo } from "./pick-helpers";
import { LegoSheet } from "./sheet";
import { useLegoToast } from "./toast";

/**
 * THE LOGO PICKER «حط شعار …» (mockup app.js:121 `logoBtn`, :398 `logoup`, :403 `logodel`, :122 `logoApply`): the `.logo-row` with the logo he has now (`<img>`), the `.mini` button «حط شعار <اسمه>» / «غيّر الشعار» (a picture from the phone)
 * and «شيله». A picture chosen is checked, shrunk to 512 px high, sent to the site and saved at once (no «احفظ» step, like the mockup), the toast says «انحط الشعار» / «انشال الشعار», the world and the office read again
 * (react-query `["world"]` and `["office"]`) and `onSaved(logoUrl)` is called. The sheet says where the logo shows (next to his name · on the room's sign).
 */
export function LegoLogoPicker({ kind, keyOf, current, onClose, onSaved }: { kind: "desk" | "system"; keyOf: string; current: string | null; onClose: () => void; onSaved?: (logoUrl: string | null) => void }) {
  const qc = useQueryClient();
  const toast = useLegoToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const world = qc.getQueryData<WorldSnapshot>(["world"]);
  const name = nameOf(world, kind, keyOf);
  const has = current;
  const label = has ? "غيّر الشعار" : name ? `حط شعار ${name}` : "حط شعار";

  const go = async (file: File | null) => {
    if (busy) return;
    if (file) {
      const problem = logoFileProblem(file);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setBusy(true);
    setError(null);
    const r = await saveLogo(kind, keyOf, file ? { file, clear: false } : { file: null, clear: true }, has);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    toast(r.url ? "انحط الشعار" : "انشال الشعار");
    await Promise.all([qc.invalidateQueries({ queryKey: ["world"] }), qc.invalidateQueries({ queryKey: ["office"] })]);
    onSaved?.(r.url);
    onClose();
  };

  return (
    <LegoSheet open title={label} onClose={() => !busy && onClose()}>
      <p>{kind === "desk" ? "بيطلع جنب اسمه بالمكتب." : "بيطلع على لوحة الغرفة بالمكتب."}</p>
      <div className="logo-row">
        {has ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={has} alt="" />
        ) : null}
        <button type="button" className="mini" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Icon n="image" />
          {label}
        </button>
        {has ? (
          <button type="button" className="mini" disabled={busy} onClick={() => void go(null)}>
            <Icon n="trash" />
            شيله
          </button>
        ) : null}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={LOGO_TYPES.join(",")}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void go(f);
        }}
      />
      {busy ? <p role="status">عم نحفظ…</p> : null}
      {error ? (
        <p role="alert" style={{ color: "var(--bad)", fontWeight: 700 }}>
          {error}
        </p>
      ) : null}
    </LegoSheet>
  );
}
