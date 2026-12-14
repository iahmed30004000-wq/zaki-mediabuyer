"use client";

import { useRef, useState, type ReactNode } from "react";
import { Bell, Brain, ChevronDown, CircleAlert, Clock, Cog, Cpu, Globe, HardDrive, LayoutGrid, Megaphone, MessageCircle, Plug, Send, ShoppingBag, Video, CheckCircle2, type LucideIcon } from "lucide-react";
import { TelegramHook } from "@/components/setup/telegram-hook";
import { CapiSendSwitch } from "@/components/settings/capi-send-switch";
import { AccountPermissions } from "@/components/settings/account-permissions";
import { MetaWriteSwitch } from "@/components/settings/meta-write-switch";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Tap } from "@/components/ui/tap";
import { useToast } from "@/components/ui/toast";
import { ACTION_WORD, STATE_WORD, changedNames, lastChange, metaVersionHint, metaVersionNotice, rowAction, splitFields, systemState } from "@/core/connections-list";
import { SYSTEM_WORDS } from "@/core/connections";
import type { FieldView, RowView } from "@/server/connections";
import { cn } from "@/lib/utils";
import { OmsBeatLine } from "./connections-panel-beat";
import { call, errorOf, isList, when } from "./connections-panel-util";

const ICON: Record<string, LucideIcon> = {
  meta: Megaphone,
  oms: ShoppingBag,
  workspace: LayoutGrid,
  telegram: Send,
  drive: HardDrive,
  replies: MessageCircle,
  firebase: Bell,
  n8n: Cog,
  routine: Clock,
  model_internal: Brain,
  model_external: Cpu,
  web: Globe,
  hermes: Video,
};

const isSecret = (f: FieldView) => f.kind === "secret" || f.kind === "file";
/** What the box holds before anyone types: a secret never comes back (empty), a list is one per line. */
const original = (f: FieldView) => (isSecret(f) ? "" : isList(f.kind) ? (f.value ?? "").split(",").filter(Boolean).join("\n") : f.value ?? "");

/** What is true of one value, in one small line. The value itself is never here. */
function stateLine(f: FieldView): string | null {
  if (f.source === "app") return ["محفوظ ✓", f.last4 ? `⁦••••${f.last4}⁩` : null, f.account ? `الحساب ⁦${f.account}⁩` : null].filter(Boolean).join(" · ");
  if (f.source === "env") return ["من إعدادات الخادم ✓", f.account ? `الحساب ⁦${f.account}⁩` : null].filter(Boolean).join(" · ");
  return null;
}

/** A folded part inside an open system («خيارات إضافية» · «كيف بجيبه؟»): a tap that opens what is under it. */
function Fold({ label, tour, children }: { label: string; tour?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-tour={tour} className="space-y-2">
      <Tap grow aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 items-center gap-1.5 text-base font-semibold text-info">
        {label}
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </Tap>
      {open ? <div className="space-y-3">{children}</div> : null}
    </div>
  );
}

/** «كيف بجيبه؟»: short numbered steps first, then the note of the row and what each box is, for whoever wants more. */
function HowTo({ row }: { row: RowView }) {
  const words = SYSTEM_WORDS[row.key];
  const hinted = row.fields.filter((f) => f.hint);
  return (
    <Fold label="كيف بجيبه؟" tour="howto">
      {words ? (
        <ol className="list-decimal space-y-1 ps-5 text-base text-fg">
          {words.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      ) : null}
      {row.note ? <p className="text-sm leading-6 text-fg-muted">{row.note}</p> : null}
      {hinted.length ? (
        <ul className="space-y-1.5 text-sm leading-6 text-fg-muted">
          {hinted.map((f) => (
            <li key={f.name}>
              <span className="font-semibold text-fg">{f.label}:</span> {f.hint}
            </li>
          ))}
        </ul>
      ) : null}
    </Fold>
  );
}

interface BoxProps {
  f: FieldView;
  value: string;
  onChange: (v: string) => void;
  locked: boolean;
  busy: boolean;
  /** a service-account file picked and waiting for the one save button */
  fileName: string | null;
  onFile: (file: File) => void;
  onClear: () => void;
}

/** One box. It only holds what is typed: nothing is saved until the system's one «احفظ». */
function FieldBox({ f, value, onChange, locked, busy, fileName, onFile, onClear }: BoxProps) {
  const secret = isSecret(f);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const line = stateLine(f);
  const notice = f.name === "META_API_VERSION" ? metaVersionNotice(f.value, f.source) : null;
  return (
    <div className="space-y-1.5">
      <Field label={f.label} hint={f.name === "META_API_VERSION" ? metaVersionHint() : undefined}>
        {f.kind === "file" ? (
          <div>
            <Input ref={fileRef} type="file" accept=".json,application/json" className="hidden" disabled={busy || locked} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" disabled={busy || locked} onClick={() => fileRef.current?.click()}>
                {f.source === "app" ? "ارفع ملف جديد" : "ارفع الملف"}
              </Button>
              <Button variant="ghost" size="sm" disabled={busy || locked} onClick={() => setPasting((p) => !p)}>
                {pasting ? "ما بدي ألصق" : "الصق المحتوى"}
              </Button>
            </div>
            {fileName ? <p className="mt-2 text-sm text-ok">الملف جاهز: {fileName} — اضغط «احفظ»</p> : null}
            {pasting ? <Textarea dir="ltr" rows={5} className="mt-2 [-webkit-text-security:disc]" autoComplete="off" spellCheck={false} value={value} placeholder='{ "type": "service_account", … }' onChange={(e) => onChange(e.target.value)} disabled={busy || locked} /> : null}
          </div>
        ) : isList(f.kind) ? (
          <Textarea dir="ltr" rows={4} autoComplete="off" spellCheck={false} value={value} placeholder={f.example} onChange={(e) => onChange(e.target.value)} disabled={busy || locked} />
        ) : (
          <Input
            dir="ltr"
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            value={value}
            placeholder={secret ? (f.source === "none" ? "الصق المفتاح" : "اكتب مفتاح جديد ليبدّل الحالي") : f.example}
            onChange={(e) => onChange(e.target.value)}
            disabled={busy || locked}
          />
        )}
      </Field>
      {notice ? (
        <p role="status" className="flex items-start gap-1.5 text-base text-warn">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{notice}</span>
        </p>
      ) : null}
      {line || f.source === "app" ? (
        <div className="flex flex-wrap items-center gap-x-3">
          {line ? <p className="text-sm text-fg-muted">{line}</p> : null}
          {f.source === "app" ? (
            <Button size="sm" variant="ghost" disabled={busy} confirm="بدك تمسحها؟" onClick={onClear}>
              امسح
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * One system, opened: only the boxes that are needed, the extras folded, the long explanations folded under «كيف بجيبه؟», and ONE «احفظ» for the whole system. The save is the same call it always was
 * (`PUT /api/connections/field/:name`), made once per box that changed, in the order of the row (an address before its key). A secret never comes back.
 */
function SystemForm({ row, masterKey, extra, onChanged }: { row: RowView; masterKey: boolean; extra?: { label: string; node: ReactNode }; onChanged: () => Promise<void> }) {
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [pullResult, setPullResult] = useState<{ ok: boolean; message: string } | null>(null);
  const { main, extra: extras } = splitFields(row.key, row.fields);
  const valueOf = (f: FieldView) => drafts[f.name] ?? original(f);
  const changedSet = new Set(changedNames(row.fields, drafts));
  const changed = (f: FieldView) => changedSet.has(f.name);
  const dirty = row.fields.some(changed);
  const locked = (f: FieldView) => isSecret(f) && !masterKey;
  const when_ = lastChange(row.fields);

  async function save() {
    setBusy(true);
    try {
      const done: string[] = [];
      for (const f of row.fields.filter(changed)) {
        const r = await call(`/api/connections/field/${encodeURIComponent(f.name)}`, "PUT", { value: valueOf(f) });
        if (!r.ok) {
          toast(`${f.label}: ${errorOf(r.data)}`, "error");
          break;
        }
        done.push(f.name);
      }
      if (done.length) {
        setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !done.includes(k))));
        setFiles((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !done.includes(k))));
        toast("انحفظ ✓", "success");
        await onChanged();
      }
    } finally {
      setBusy(false);
    }
  }
  async function clear(f: FieldView) {
    setBusy(true);
    try {
      const r = await call(`/api/connections/field/${encodeURIComponent(f.name)}`, "DELETE");
      if (!r.ok) return toast(errorOf(r.data), "error");
      toast("انمسح", "success");
      setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== f.name)));
      await onChanged();
    } finally {
      setBusy(false);
    }
  }
  async function pick(f: FieldView, file: File) {
    if (file.size > 25_000) return toast("الملف كبير — لازم يكون ملف الـService Account نفسه", "error");
    const text = await file.text();
    setDrafts((d) => ({ ...d, [f.name]: text }));
    setFiles((d) => ({ ...d, [f.name]: file.name }));
  }
  /** «اسحب هلق» (the OMS only): one pull now — the orders, then the truth — instead of waiting for the next hour */
  async function pullNow() {
    setPulling(true);
    setPullResult(null);
    try {
      const r = await call(`/api/connections/row/${row.key}/sync`, "POST");
      setPullResult(r.ok ? { ok: true, message: String(r.data.sentence ?? "انسحب") } : { ok: false, message: errorOf(r.data) });
    } finally {
      await onChanged();
      setPulling(false);
    }
  }
  const box = (f: FieldView) => (
    <FieldBox key={f.name} f={f} value={valueOf(f)} onChange={(v) => setDrafts((d) => ({ ...d, [f.name]: v }))} locked={locked(f)} busy={busy} fileName={files[f.name] ?? null} onFile={(file) => void pick(f, file)} onClear={() => void clear(f)} />
  );

  return (
    <div className="space-y-4 border-t border-border p-4">
      {row.heartbeat ? <OmsBeatLine beat={row.heartbeat} /> : null}
      {main.map(box)}
      {row.key === "telegram" && row.linked ? (
        <div className="space-y-1.5">
          <p className="text-sm leading-5 text-fg-muted">عشان تيليجرام يبعت «اوقف» للموقع: سجّل الربط مرة وحدة بعد ما تحفظ المفتاح ورقم محادثتك.</p>
          <TelegramHook />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="md" loading={busy} disabled={!dirty} onClick={() => void save()} className="max-md:w-full">
          احفظ
        </Button>
        {row.key === "oms" && row.linked ? (
          <Button size="md" variant="secondary" loading={pulling} onClick={() => void pullNow()} className="max-md:w-full">
            اسحب هلق
          </Button>
        ) : null}
      </div>
      {pullResult ? (
        <p role="status" className={cn("flex items-start gap-1.5 text-base", pullResult.ok ? "text-ok" : "text-danger")}>
          {pullResult.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <span>{pullResult.message}</span>
        </p>
      ) : null}
      {when_ ? (
        <p className="text-sm text-fg-muted">
          آخر تغيير ⁦{when(when_.at)}⁩{when_.by ? ` بواسطة ${when_.by}` : ""}
        </p>
      ) : null}
      {extras.length || row.key === "meta" || extra ? (
        <Fold label="خيارات إضافية" tour="extras">
          {extras.map(box)}
          {row.key === "meta" ? (
            <>
              <MetaWriteSwitch />
              <AccountPermissions />
              <CapiSendSwitch />
            </>
          ) : null}
          {extra ? (
            <div className="space-y-2">
              <p className="text-base font-semibold text-fg">{extra.label}</p>
              {extra.node}
            </div>
          ) : null}
        </Fold>
      ) : null}
      <HowTo row={row} />
    </div>
  );
}

/**
 * ONE collapsed row for a system: its icon, its name, its state (مربوط · ناقص · غلط), one sentence of what it does and one button. Tapping the row opens it. The button is «اربط» when it is not linked
 * (it opens the boxes), «اختبر» when it is (the same read-only test as before), or «عدّل» when there is nothing to test. One column: the button sits under the sentence, never beside another card.
 */
export function SystemRow({ row, masterKey, open, onToggle, onChanged, extra }: { row: RowView; masterKey: boolean; open: boolean; onToggle: () => void; onChanged: () => Promise<void>; extra?: { label: string; node: ReactNode } }) {
  const { toast } = useToast();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const words = SYSTEM_WORDS[row.key];
  const state = systemState(row);
  const badge = STATE_WORD[state];
  const Icon = ICON[row.key] ?? Plug;
  const action = rowAction(row);
  const reason = row.status?.reason && (row.status.state === "failed" || row.status.state === "partial") ? row.status.reason : null;
  // the Meta version in use, when it is outside what is accepted: said on the row itself (the box is folded under «خيارات إضافية»), and again beside the box
  const versionBox = row.fields.find((f) => f.name === "META_API_VERSION");
  const versionNotice = versionBox ? metaVersionNotice(versionBox.value, versionBox.source) : null;
  const untested = row.linked && row.testable && (row.status?.state ?? "untested") === "untested";

  async function test() {
    setTesting(true);
    setResult(null);
    try {
      const r = await call(`/api/connections/row/${row.key}/test`, "POST");
      if (!r.ok) return toast(errorOf(r.data), "error");
      setResult({ ok: r.data.ok === true, message: String(r.data.message ?? "") });
      await onChanged();
    } finally {
      setTesting(false);
    }
  }

  return (
    <div id={`row-${row.key}`} className="scroll-mt-24 rounded-card border border-border bg-surface-1">
      <div className="space-y-3 p-4">
        <Tap aria-expanded={open} aria-controls={`body-${row.key}`} onClick={onToggle} className="flex w-full items-start gap-3 text-start">
          <Icon className="mt-0.5 size-6 shrink-0 text-fg-muted" aria-hidden />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-fg">{words?.name ?? row.title}</span>
              <Pill tone={badge.tone}>{badge.word}</Pill>
            </span>
            <span className="block text-sm leading-6 text-fg-muted">{words?.says ?? row.note ?? ""}</span>
            {reason ? <span className={cn("block text-base", state === "error" ? "text-danger" : "text-warn")}>{reason}</span> : null}
            {versionNotice ? <span className="block text-base text-warn">{versionNotice}</span> : null}
            {untested && !reason ? <span className="block text-sm text-fg-muted">محفوظ، وما انجرّب بعد.</span> : null}
          </span>
          <ChevronDown className={cn("mt-1 size-5 shrink-0 text-fg-muted transition-transform", open && "rotate-180")} aria-hidden />
        </Tap>
        <Button size="sm" variant="secondary" loading={testing} onClick={() => (action === "test" ? void test() : onToggle())} className="max-md:w-full">
          {ACTION_WORD[action]}
        </Button>
        {result ? (
          <p role="status" className={cn("flex items-start gap-1.5 text-base", result.ok ? "text-ok" : "text-danger")}>
            {result.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
            <span>{result.message}</span>
          </p>
        ) : null}
      </div>
      {open ? (
        <div id={`body-${row.key}`}>
          <SystemForm row={row} masterKey={masterKey} extra={extra} onChanged={onChanged} />
        </div>
      ) : null}
    </div>
  );
}
