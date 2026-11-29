"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Character } from "@/components/ui/character";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { TEAMS } from "@/core/directory";
import { toneOfKey } from "@/core/office";
import { ACTOR_PRESETS, REACH_WAYS, type ActorPreset } from "@/core/pieces";
import { callJson } from "@/lib/call";
import { cn } from "@/lib/utils";

const GROUPS: { key: ActorPreset["group"]; title: string }[] = [
  { key: "agent", title: "وكلاء بيفكّروا" },
  { key: "custom", title: "وكيل تاني" },
  { key: "doer", title: "منفّذين ما بيفكّروا" },
  { key: "person", title: "ناس" },
];

/** How an agent gets its work, in the owner's words (A.6): by itself with its own key · the site sends to it · from a browser under a person's eye. */
const WAY_HINT: Record<string, string> = { tools: "بيوصل للموقع لحاله بمفتاح خاص فيه", push: "الموقع هو اللي بيبعتله الشغل (عنوان أو بوت)", browser: "بيشتغل من متصفّح وإنسان بيراقبه" };

/** A key (lower-case letters, digits, - and _) for a new desk: from the preset, or the name when it is English; the first free one. */
export function freshKey(preset: ActorPreset | null, name: string, taken: readonly string[]): string {
  const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const base = ((preset && preset.group !== "custom" && preset.group !== "person" ? preset.key : ascii) || (preset?.key ?? "desk")).replace(/_/g, "-").slice(0, 26) || "desk";
  const first = /^[a-z]/.test(base) ? base : `d-${base}`;
  if (!taken.includes(first)) return first;
  for (let i = 2; i < 100; i++) if (!taken.includes(`${first}-${i}`)) return `${first}-${i}`;
  return `${first}-${Date.now() % 1000}`;
}

/**
 * «مكتب جديد» (docs/lego/SPEC.md · L5): a desk from one of the presets of A.6 or a custom one — without limit. An agent is asked HOW its work reaches it (worded without technical terms); a person is put in a team.
 * The name is the owner's to write (a preset only suggests it). The key of an agent's door is made on «الإعدادات ← الفريق»: keys are never made or shown here.
 */
export function NewDeskSheet({ open, onClose, takenKeys }: { open: boolean; onClose: () => void; takenKeys: readonly string[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [preset, setPreset] = useState<ActorPreset | null>(null);
  const [name, setName] = useState("");
  const [team, setTeam] = useState("");
  const [way, setWay] = useState("tools");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; agent: boolean } | null>(null);

  const reset = () => {
    setPreset(null);
    setName("");
    setTeam("");
    setWay("tools");
    setDone(null);
  };
  const close = () => {
    onClose();
    window.setTimeout(reset, 250);
  };
  const isAgent = !!preset && preset.group !== "person";

  const save = async () => {
    if (!preset) return;
    const nm = name.trim();
    if (!nm) return toast("اكتب الاسم", "error");
    setBusy(true);
    try {
      const body = { key: freshKey(preset, nm, takenKeys), name: nm, kind: isAgent ? "agent" : "person", ...(team && !isAgent ? { team } : {}), preset: preset.key, thinks: preset.thinks, ...(isAgent ? { way } : {}) };
      const r = await callJson<{ ok?: boolean }>("/api/team/actors", { method: "POST", body });
      if (!r.ok) return toast(r.error ?? "صار خطأ", "error");
      setDone({ name: nm, agent: isAgent });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>مكتب جديد</SheetTitle>
          <SheetDescription>{done ? "انضاف المكتب." : preset ? "اكتب اسمه وكمّل." : "اختار مين بيقعد عليه. وما في حد أقصى."}</SheetDescription>
        </SheetHeader>
        {done ? (
          <>
            <SheetBody className="space-y-3">
              <p className="flex items-center gap-2 text-base font-semibold text-fg">
                <Check className="size-5 text-ok" aria-hidden /> «{done.name}» قعد على مكتبه.
              </p>
              {done.agent ? (
                <p className="text-base text-fg-muted">
                  عشان يبدأ يشتغل لازم ينعمله مفتاح خاص فيه من <b>الإعدادات ← الفريق</b>. لحد هيك مكتبه ساكت ولا بيطلع بالمكتب كـ«شغّال».
                </p>
              ) : null}
            </SheetBody>
            <SheetFooter className="justify-stretch">
              <Button block onClick={close}>
                تمام
              </Button>
            </SheetFooter>
          </>
        ) : !preset ? (
          <SheetBody className="space-y-4">
            {GROUPS.map((g) => (
              <section key={g.key} aria-label={g.title} className="space-y-2">
                <h3 className="text-sm font-bold text-fg-muted">{g.title}</h3>
                <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
                  {ACTOR_PRESETS.filter((p) => p.group === g.key).map((p) => (
                    <li key={p.key}>
                      <Tap
                        onClick={() => {
                          setPreset(p);
                          setName(p.group === "custom" || p.group === "person" ? "" : p.name);
                        }}
                        className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-border bg-surface-1 px-2.5 text-start text-base font-semibold active:bg-surface-2"
                      >
                        <Character kind={p.group === "person" ? "person" : "agent"} tone={toneOfKey(p.key)} size={32} />
                        <span className="min-w-0 truncate">{p.name}</span>
                      </Tap>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </SheetBody>
        ) : (
          <>
            <SheetBody className="space-y-4">
              <p className="flex items-center gap-3 rounded-xl bg-surface-2 p-3 text-base font-semibold">
                <Character kind={isAgent ? "agent" : "person"} tone={toneOfKey(preset.key)} size={40} />
                {preset.name}
                <span className="ms-auto text-sm font-normal text-fg-muted">{preset.thinks ? "بيفهم ويكتب" : isAgent ? "بينفّذ بس" : "شخص"}</span>
              </p>
              <Field label="الاسم" hint="اللي بيظهر على المكتب">
                <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={isAgent ? "اسم الوكيل" : "اسم الموظف"} autoFocus />
              </Field>
              {isAgent ? (
                <Field label="كيف بيجيله الشغل؟" hint={WAY_HINT[way]}>
                  <Select value={way} onChange={(e) => setWay(e.target.value)}>
                    {REACH_WAYS.map((w) => (
                      <option key={w.key} value={w.key}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Field label="بأي فريق؟">
                  <Select value={team} onChange={(e) => setTeam(e.target.value)}>
                    <option value="">بلا فريق</option>
                    {TEAMS.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </SheetBody>
            <SheetFooter className={cn("justify-stretch")}>
              <Button variant="secondary" onClick={reset}>
                رجوع
              </Button>
              <Button className="flex-1" loading={busy} disabled={!name.trim()} onClick={() => void save()}>
                ضيف المكتب
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
