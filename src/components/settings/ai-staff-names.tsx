"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { useToast } from "@/components/ui/toast";
import { callJson } from "@/lib/call";
import type { StaffNamesView } from "@/server/ai-staff";

/**
 * «أسماء الموظفات للذكاء». By default the assistant reads «موظفة ١ · ٢» instead of a person's name; the owner always sees the real name here and on every screen. «بالأسماء» is his own choice, with a confirmation, and one press takes it back.
 */
export function AiStaffNames() {
  const { toast } = useToast();
  const [view, setView] = useState<StaffNamesView | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await callJson<StaffNamesView>("/api/ai-staff-names", { cache: "no-store" });
    if (!r.ok || !r.data) return setFailed(true);
    setFailed(false);
    setView(r.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function send(mode: "codes" | "names") {
    setBusy(true);
    try {
      const r = await callJson<StaffNamesView>("/api/ai-staff-names", { method: "POST", body: mode === "names" ? { mode, confirmed: true } : { mode } });
      if (!r.ok || !r.data) return toast(r.error ?? "صار خطأ، جرّب كمان مرة", "error");
      setView(r.data);
      setAsking(false);
      toast(mode === "names" ? "الذكاء صار يشوف الأسماء الحقيقية" : "الذكاء رجع يشوف أكواد", "success");
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="text-sm text-danger">ما قدرت أجيب إعداد أسماء الموظفات — حدّث الصفحة.</p>;
  if (!view) return null;
  const names = view.mode === "names";
  return (
    <div className="space-y-2 border-t border-border pt-3" id="ai-staff-names">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-base font-semibold text-fg">أسماء الموظفات للذكاء</p>
        <Pill tone={names ? "warn" : "ok"}>{names ? "بالأسماء" : "أكواد"}</Pill>
      </div>
      <p className="text-base text-fg-muted">{names ? "الذكاء بيشوف الأسماء الحقيقية للموظفات." : "الذكاء بيشوف «موظفة ١ · ٢» بدل الاسم. إنت بتشوف الاسم الحقيقي دايماً."}</p>
      {view.people.length ? (
        <ul className="space-y-1">
          {view.people.map((p) => (
            <li key={p.key} className="flex items-center gap-2 text-base text-fg">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="text-fg-muted">{names ? "—" : p.code}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {names ? (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void send("codes")}>
          رجّعها أكواد
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
          خلّي الذكاء يشوف الأسماء
        </Button>
      )}
      <Modal open={asking} title="الأسماء الحقيقية للذكاء" onClose={() => (busy ? undefined : setAsking(false))}>
        <div className="space-y-3">
          <p className="text-base leading-7 text-fg">بعد هيك أسماء الموظفات الحقيقية بتنبعت للذكاء مع أسئلتك ونتايج المساعد. أرقام الهاتف والعناوين والزبائن بتضل محجوبة دايماً.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="md" loading={busy} onClick={() => void send("names")}>
              أيوه، بالأسماء
            </Button>
            <Button size="md" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              لا، خليها أكواد
            </Button>
          </div>
          <p className="text-sm text-fg-muted">بتنحفظ باسمك ووقتها، وبتقدر ترجّعها أكواد بضغطة.</p>
        </div>
      </Modal>
    </div>
  );
}
