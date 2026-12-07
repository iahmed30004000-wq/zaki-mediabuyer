"use client";

import { useState } from "react";
import { Select } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import type { FolderRow } from "@/core/folder-map";

export interface ProductChoice {
  code: string;
  name: string;
}

/** «مجلدات الدرايف»: a folder the site could not tie to a product waits here by its name; the owner picks the product from the list (or takes his choice away). The next Drive scan uses it. */
export function DriveFolders({ rows: initial, products, demo }: { rows: FolderRow[]; products: ProductChoice[]; demo: boolean }) {
  const { toast } = useToast();
  const [rows, setRows] = useState(initial);

  async function choose(folder: string, code: string) {
    const before = rows;
    setRows(rows.map((r) => (r.folder === folder ? { ...r, code: code || null } : r)));
    const r = await callJson("/api/drive/folder-product", { method: "PUT", body: { folder, code: code || null } });
    if (!r.ok) {
      setRows(before);
      toast(r.error ?? "ما انحفظ", "error");
    } else if ((r.data as { demo?: boolean } | null)?.demo) toast("بالوضع التجريبي ما تغيّر شي", "info");
    else toast(code ? "انربط المجلد، بيشتغل من الفحص الجاي" : "انشال الربط", "success");
  }

  if (!rows.length) return <p className="text-base text-fg-muted">كل مجلدات الدرايف إلها منتج.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">هدول مجلدات بالدرايف ما عرفنا لأي منتج بتتبع. اختار المنتج لكل مجلد، وبنستعمل اختيارك من الفحص الجاي. ما بيتغيّر شي بالدرايف نفسه.</p>
      <ul className="m-0 list-none divide-y divide-border p-0">
        {rows.map((r) => (
          <li key={r.folder} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block break-all text-base font-bold text-fg">{r.folder}</span>
              {r.code ? null : <Pill tone="warn">بانتظار اختيارك</Pill>}
            </span>
            <span className="w-64 max-w-full">
              <Select value={r.code ?? ""} onChange={(e) => void choose(r.folder, e.target.value)} disabled={demo} aria-label={`منتج المجلد ${r.folder}`}>
                <option value="">اختار المنتج…</option>
                {products.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </Select>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
