"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Panel } from "@/components/mb/section";
import { callJson } from "@/lib/call";
import { cleanOwnerEmail, type OwnerEmailView } from "@/core/owner-email";

/**
 * «بريد المالك» (D193): one address, saved in the site. The field starts with the current owner account's address; saving it never touches an account or its role.
 * Clearing it goes back to the server's value. The sentence under the field says which one the site uses.
 */
export function OwnerEmailCard({ view }: { view: OwnerEmailView }) {
  const { toast } = useToast();
  const router = useRouter();
  const [value, setValue] = useState(view.shown);
  const [busy, setBusy] = useState(false);
  const clean = cleanOwnerEmail(value);
  const empty = value.trim() === "";
  const send = async (next: string | null, done: string) => {
    setBusy(true);
    const r = await callJson("/api/settings/owner.email", { method: "POST", body: { value: next } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "ما انحفظ", "error");
    toast(done, "success");
    router.refresh();
  };
  return (
    <div data-tour="owner-email" className="space-y-3">
      <Panel className="space-y-2">
        <label>
          <Label>بريد المالك</Label>
          <Input dir="ltr" type="email" inputMode="email" value={value} onChange={(e) => setValue(e.target.value)} placeholder="name@example.com" />
        </label>
        <p className="text-sm text-fg-muted">{view.note}</p>
        {!empty && !clean ? <p className="text-sm text-danger">اكتب إيميل صحيح مثل name@example.com</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !clean || clean === view.saved} className="min-h-10 max-md:min-h-[44px]" onClick={() => send(clean, "انحفظ بريد المالك")}>احفظ</Button>
          {view.saved ? <Button variant="ghost" disabled={busy} className="min-h-10 max-md:min-h-[44px]" onClick={() => send(null, "رجع إيميل السيرفر")}>امسح المحفوظ</Button> : null}
        </div>
      </Panel>
      <p className="text-sm text-fg-muted">الحفظ هون بيحدّد بس شو الموقع بيعتبره إيميل المالك. ما بيغيّر ولا بيشيل دور أي حساب موجود، وولا حدا بيفقد صلاحياته.</p>
    </div>
  );
}
