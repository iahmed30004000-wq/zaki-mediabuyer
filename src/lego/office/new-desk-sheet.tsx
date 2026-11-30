"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { TEAMS } from "@/core/directory";
import { toneOfKey } from "@/core/office";
import { ACTOR_PRESETS, REACH_WAYS, type ActorPreset } from "@/core/pieces";
import { callJson } from "@/lib/call";
import { Icon } from "../icon";
import { useLegoToast } from "../sheets";
import { TONE_COLOR } from "../adapter-office";
import type { Actor } from "../types";
import { OfficeSheet } from "./layer";
import { Av } from "./station";

const GROUPS: { key: ActorPreset["group"]; title: string }[] = [
  { key: "agent", title: "وكلاء بيفكّروا" },
  { key: "custom", title: "وكيل تاني" },
  { key: "doer", title: "منفّذين ما بيفكّروا" },
  { key: "person", title: "ناس" },
];

/** How an agent gets its work, in the owner's words. */
const WAY_HINT: Record<string, string> = { tools: "بيوصل للموقع لحاله بمفتاح خاص فيه", push: "الموقع هو اللي بيبعتله الشغل (عنوان أو بوت)", browser: "بيشتغل من متصفّح وإنسان بيراقبه" };

const faceOf = (p: ActorPreset): Actor => ({ n: p.name, k: p.group === "person" ? "person" : "bot", c: TONE_COLOR[(toneOfKey(p.key) - 1) % TONE_COLOR.length] ?? "#8A9BBD" });

/** A key (lower-case letters, digits, - and _) for a new desk: from the preset, or the name when it is English; the first free one. */
export function freshKey(preset: ActorPreset | null, name: string, taken: readonly string[]): string {
  const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const base = ((preset && preset.group !== "custom" && preset.group !== "person" ? preset.key : ascii) || (preset?.key ?? "desk")).replace(/_/g, "-").slice(0, 26) || "desk";
  const first = /^[a-z]/.test(base) ? base : `d-${base}`;
  if (!taken.includes(first)) return first;
  for (let i = 2; i < 100; i++) if (!taken.includes(`${first}-${i}`)) return `${first}-${i}`;
  return `${first}-${Date.now() % 1000}`;
}

const kindLine = (p: ActorPreset): string => (p.group === "person" ? "شخص" : p.thinks ? "بيفهم ويكتب" : "بينفّذ بس");

/**
 * app.js `deskadd` (the pick sheet «مكتب جديد لمين؟»): the owner picks who sits at the new desk (the desks of A.6, without limit), then writes his name; an agent is asked HOW his work reaches him, a person is put in a team.
 * It saves with `POST /api/team/actors` (the endpoint the old sheet used): the key of an agent's door is made on «الإعدادات ← الفريق», never here.
 */
export function LegoNewDeskSheet({ open, onClose, takenKeys }: { open: boolean; onClose: () => void; takenKeys: readonly string[] }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useLegoToast();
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
    if (!nm) return toast("اكتب الاسم");
    setBusy(true);
    try {
      const body = { key: freshKey(preset, nm, takenKeys), name: nm, kind: isAgent ? "agent" : "person", ...(team && !isAgent ? { team } : {}), preset: preset.key, thinks: preset.thinks, ...(isAgent ? { way } : {}) };
      const r = await callJson<{ ok?: boolean }>("/api/team/actors", { method: "POST", body });
      if (!r.ok) return toast(r.error ?? "صار خطأ");
      setDone({ name: nm, agent: isAgent });
      await qc.invalidateQueries({ queryKey: ["office"] });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <OfficeSheet open={open} title={done ? "انضاف المكتب" : preset ? "مكتب جديد" : "مكتب جديد لمين؟"} onClose={close}>
      {done ? (
        <>
          <div className="note">«{done.name}» قعد على مكتبه.</div>
          {done.agent ? (
            <p>
              عشان يبدأ يشتغل لازم ينعمله مفتاح خاص فيه من <b>الإعدادات ← الفريق</b>. لحد هيك مكتبه ساكت ولا بيطلع بالمكتب كـ«شغّال».
            </p>
          ) : null}
          <button type="button" className="btn full" onClick={close}>
            تمام
          </button>
        </>
      ) : !preset ? (
        <>
          <p>اختار مين بيقعد عليه. وما في حد أقصى.</p>
          {GROUPS.map((g) => (
            <div key={g.key} className="blk">
              <h3>{g.title}</h3>
              <div className="opts">
                {ACTOR_PRESETS.filter((p) => p.group === g.key).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className="opt"
                    onClick={() => {
                      setPreset(p);
                      setName(p.group === "custom" || p.group === "person" ? "" : p.name);
                    }}
                  >
                    <Av k={p.key} a={faceOf(p)} />
                    <span>
                      {p.name}
                      <small>{kindLine(p)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="opt on">
            <Av k={preset.key} a={faceOf(preset)} />
            <span>
              {preset.name}
              <small>{kindLine(preset)}</small>
            </span>
          </div>
          <div className="field">
            <input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={isAgent ? "اسم الوكيل" : "اسم الموظف"} aria-label="الاسم" autoComplete="off" />
          </div>
          {isAgent ? (
            <div className="blk">
              <h3>كيف بيجيله الشغل؟</h3>
              <div className="opts">
                {REACH_WAYS.map((w) => (
                  <button key={w.key} type="button" className={`opt${w.key === way ? " on" : ""}`} onClick={() => setWay(w.key)}>
                    <span>
                      {w.name}
                      <small>{WAY_HINT[w.key]}</small>
                    </span>
                    {w.key === way ? <Icon n="check" /> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="blk">
              <h3>بأي فريق؟</h3>
              <div className="opts">
                {[{ key: "", label: "بلا فريق" }, ...TEAMS.map((t) => ({ key: t.key as string, label: t.label as string }))].map((t) => (
                  <button key={t.key} type="button" className={`opt${t.key === team ? " on" : ""}`} onClick={() => setTeam(t.key)}>
                    <span>{t.label}</span>
                    {t.key === team ? <Icon n="check" /> : null}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" className="btn full" disabled={busy || !name.trim()} onClick={() => void save()}>
            ضيف المكتب
          </button>
          <button type="button" className="btn w full" onClick={reset}>
            رجوع
          </button>
        </>
      )}
    </OfficeSheet>
  );
}
