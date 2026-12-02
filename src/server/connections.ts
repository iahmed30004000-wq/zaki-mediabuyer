/**
 * THE VALUES THE OWNER ENTERS FROM THE SITE (D62). Stored in `ConnectionSetting` (a secret sealed with SECRETS_MASTER_KEY, a plain value as it is), put over
 * `process.env` by a small in-process overlay so every adapter keeps reading the variable it always read — no call site changed. Resolution: the site's value, else
 * the environment's (Coolify keeps working untouched); delete the site's value and the environment comes back. The app applies a save at once; the worker, a
 * separate process, picks it up within `RELOAD_MS`. Tokens of our own systems (OMS · replies · Workspace) are minted by the system that owns the data, on its
 * «توكنات الأنظمة» page (scopes + expiry), and pasted here like any other key. No value is ever returned to a browser or written to a log: the view carries «محفوظ ✓ · آخر 4».
 */
import { randomBytes } from "node:crypto";
import { applyOverlay, checkValue, fieldOf, isSecretField, last4Of, newOverlay, originOf, pairedSecrets, ROWS, rowOf, sourceOf, type ConnField, type OverlayState } from "@/core/connections";
import { isLinked } from "@/core/readiness";
import { serviceAccountEmail } from "@/core/service-account";
import type { ConnStatus } from "@/core/connection-status";
import { audit } from "./audit";
import { connectionStatuses } from "./connection-status";
import { HttpError } from "./auth";
import { db } from "./db";
import { loadOmsBeat, type OmsBeatView } from "./oms-beat";
import { setSetting } from "./settings";
import { refreshCapiSend } from "./capi-switch";
import { refreshWriteMode } from "./write-mode";
import { MASTER_KEY_MISSING, masterKeyConfigured, openSecret, sealSecret } from "./secrets";

export const RELOAD_MS = 30_000;

type G = typeof globalThis & { __mbOverlay?: OverlayState; __mbOverlayTimer?: boolean };
const g = globalThis as G;
/** One overlay per process (a route bundle may load this module more than once; the state must not be forked). */
const state = (): OverlayState => (g.__mbOverlay ??= newOverlay());

/** The values to put over the environment: every stored name that has a readable value. A secret that cannot be opened (no key, wrong key) is skipped, not guessed. */
export async function storedValues(): Promise<Record<string, string>> {
  const rows = await db.connectionSetting.findMany();
  const out: Record<string, string> = {};
  for (const r of rows) {
    const v = r.secret ? openSecret(r.name, r.valueEnc) : r.valuePlain;
    if (v) out[r.name] = v;
  }
  return out;
}

/** Make the process see what is stored. Never throws (a database that does not answer leaves the environment as it is). */
export async function reloadOverlay(): Promise<void> {
  // the owner's «تجريبي / حقيقي» switch rides the same half-minute reload (it fails closed to «تجريبي»)
  await refreshWriteMode();
  await refreshCapiSend();
  try {
    applyOverlay(process.env, state(), await storedValues());
  } catch {
    // keep what we had
  }
}

/** Load now, then every RELOAD_MS (so a save made in the web process reaches the worker, which is a separate process). */
export async function startOverlay(): Promise<void> {
  await reloadOverlay();
  if (g.__mbOverlayTimer) return;
  g.__mbOverlayTimer = true;
  const t = setInterval(() => void reloadOverlay(), RELOAD_MS);
  t.unref?.();
}

export interface FieldView {
  name: string;
  label: string;
  kind: ConnField["kind"];
  hint?: string;
  example?: string;
  source: "app" | "env" | "none";
  /** only for a value that is not a secret (an address, a folder id) */
  value?: string;
  /** a service-account file: the account's email only (the file itself never leaves) — the address he shares his folders with */
  account?: string;
  last4?: string | null;
  updatedAt?: string;
  updatedBy?: string | null;
}

export interface RowView {
  key: string;
  title: string;
  kind: "external" | "internal" | "info";
  note?: string;
  linked: boolean;
  /** A2: is it really connected — what the last test and the last pull said (null for an «info» row) */
  status: ConnStatus | null;
  testable: boolean;
  fields: FieldView[];
  /** T4 · D141: for the OMS row, when it last pulled, when it pulls next, and whether it has stopped */
  heartbeat?: OmsBeatView;
}

export interface ConnectionsView {
  masterKey: boolean;
  rows: RowView[];
}

/** Everything the page shows. A secret contributes only whether it exists, when it changed, who changed it and its last four characters. */
export async function connectionsView(): Promise<ConnectionsView> {
  const stored = await db.connectionSetting.findMany();
  const byName = new Map(stored.map((r) => [r.name, r]));
  const users = await db.user.findMany({ where: { id: { in: [...new Set(stored.map((r) => r.updatedBy).filter((x): x is string => !!x))] } }, select: { id: true, name: true } });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const savedNames = new Set(stored.map((r) => r.name));
  const st = state();
  const statuses = await connectionStatuses();
  const rows: RowView[] = [];
  const beat = await loadOmsBeat().catch(() => undefined);
  for (const row of ROWS) {
    const fields: FieldView[] = row.fields.map((f) => {
      const rec = byName.get(f.name);
      const source = sourceOf(f.name, savedNames, process.env, st);
      const secret = isSecretField(f);
      const view: FieldView = { name: f.name, label: f.label, kind: f.kind, hint: f.hint, example: f.example, source };
      if (!secret) {
        const v = source === "app" ? rec?.valuePlain : source === "env" ? st.originals.get(f.name) ?? process.env[f.name] : undefined;
        if (v) view.value = v;
      }
      if (f.kind === "file" && source !== "none") {
        const email = serviceAccountEmail(process.env[f.name]);
        if (email) view.account = email;
      }
      if (source === "app" && rec) {
        view.last4 = rec.last4;
        view.updatedAt = rec.updatedAt.toISOString();
        view.updatedBy = rec.updatedBy ? nameOf.get(rec.updatedBy) ?? null : null;
      }
      return view;
    });
    rows.push({ key: row.key, title: row.title, kind: row.kind, note: row.note, linked: row.kind === "info" ? false : safeLinked(row.key), status: statuses[row.key] ?? null, testable: row.testable, fields, ...(row.key === "oms" && beat ? { heartbeat: beat } : {}) });
  }
  return { masterKey: masterKeyConfigured(), rows };
}

function safeLinked(key: string): boolean {
  try {
    return isLinked(key);
  } catch {
    return false;
  }
}

/** Save one value from the site. A secret needs the master key; a value that fails its shape is refused with a sentence that never repeats it. */
export async function saveField(name: string, raw: unknown, userId: string): Promise<{ last4: string | null }> {
  const f = fieldOf(name);
  if (!f) throw new HttpError(400, "هالحقل مش من اللي بينحفظ من الموقع");
  const checked = checkValue(f, raw);
  if (!checked.ok) throw new HttpError(400, checked.error);
  const secret = isSecretField(f);
  if (secret && !masterKeyConfigured()) throw new HttpError(409, MASTER_KEY_MISSING);
  if (f.kind === "url" || f.kind === "modelurl" || f.kind === "modelurl_public") await unpairKeysIfHostChanges(name, checked.value, userId);
  const last4 = last4Of(f, checked.value);
  const data = secret ? { secret: true, valueEnc: sealSecret(name, checked.value), valuePlain: null, last4, updatedBy: userId } : { secret: false, valueEnc: null, valuePlain: checked.value, last4: null, updatedBy: userId };
  await db.connectionSetting.upsert({ where: { name }, create: { name, ...data }, update: data });
  await reloadOverlay();
  // Telegram: the first time the bot's key is saved, its webhook secret is made too (32 random bytes) — the owner never has to invent one
  if (name === "TELEGRAM_BOT_TOKEN" && secret && !process.env.TELEGRAM_WEBHOOK_SECRET?.trim()) {
    const made = randomBytes(32).toString("hex");
    await db.connectionSetting.upsert({
      where: { name: "TELEGRAM_WEBHOOK_SECRET" },
      create: { name: "TELEGRAM_WEBHOOK_SECRET", secret: true, valueEnc: sealSecret("TELEGRAM_WEBHOOK_SECRET", made), valuePlain: null, last4: made.slice(-4), updatedBy: userId },
      update: {},
    });
    await reloadOverlay();
  }
  // R-26: a new OMS address or token wipes the OMS's bad record (failures before this moment are not counted) and the worker pulls at its next turn
  // (bookkeeping only: saving the value must never fail because of it)
  if (name === "OMS_BASE_URL" || name === "OMS_TOKEN") await setSetting("oms.linkedAt", new Date().toISOString(), userId).catch(() => undefined);
  // the name and the kind, never the value
  await audit({ type: "user", id: userId }, "connection.save", { type: "connection", id: name }, { after: { kind: f.kind, sealed: secret } });
  return { last4 };
}

/** What the environment itself holds for a name, under whatever the site put over it. */
const envOriginal = (name: string): string | undefined => (state().originals.has(name) ? state().originals.get(name) : process.env[name]);

/**
 * A key is only meant for the host it was made for. Pointing an address at a different host ends the pairing: the keys saved from the site for that row are deleted (the owner writes
 * them again for the new host), and a key that comes from Coolify cannot be dropped from here, so the change is refused until Coolify's address and key are changed together. (S-15)
 */
async function unpairKeysIfHostChanges(name: string, next: string, userId: string): Promise<void> {
  const before = originOf(process.env[name]);
  if (!before || before === originOf(next)) return;
  const paired = pairedSecrets(name);
  const fromEnv = paired.filter((p) => envOriginal(p)?.trim());
  const stored = new Set((await db.connectionSetting.findMany({ where: { name: { in: paired } }, select: { name: true } })).map((r) => r.name));
  const envOnly = fromEnv.filter((p) => !stored.has(p));
  if (envOnly.length) throw new HttpError(409, `المفتاح (${envOnly.join(" · ")}) جاي من إعدادات الخادم ومربوط بالعنوان القديم. غيّر العنوان والمفتاح سوا بإعدادات الخادم، أو شيل المفتاح من إعدادات الخادم وبعدها اكتبه هون.`);
  if (fromEnv.length) throw new HttpError(409, `بإعدادات الخادم في نسخة تانية من المفتاح (${fromEnv.join(" · ")}) مربوطة بالعنوان القديم — شيلها من إعدادات الخادم قبل ما تغيّر العنوان.`);
  if (stored.size) {
    await db.connectionSetting.deleteMany({ where: { name: { in: [...stored] } } });
    await audit({ type: "user", id: userId }, "connection.unpair", { type: "connection", id: name }, { after: { cleared: [...stored] } });
  }
}

/** «امسح»: the site's value goes, the environment's (if any) comes back. */
export async function clearField(name: string, userId: string): Promise<void> {
  const f = fieldOf(name);
  if (!f) throw new HttpError(400, "هالحقل مش من اللي بينحفظ من الموقع");
  await db.connectionSetting.deleteMany({ where: { name } });
  await reloadOverlay();
  await audit({ type: "user", id: userId }, "connection.delete", { type: "connection", id: name }, { after: { kind: f.kind } });
}

export { rowOf };
