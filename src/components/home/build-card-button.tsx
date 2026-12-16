"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";

/** «ابنيها هلق» (D342): the owner builds the card of the home from the numbers the site already holds (one press, one setting; nothing is sent to anyone). */
export function BuildCardButton({ slot, label = "ابنيها هلق" }: { slot: "morning" | "evening"; label?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function build() {
    setBusy(true);
    try {
      const r = await callJson("/api/home/cards", { method: "POST", body: { slot } });
      if (!r.ok) return toast(r.error ?? "ما قدرنا", "error");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="secondary" size="sm" loading={busy} onClick={() => void build()}>
      {label}
    </Button>
  );
}
