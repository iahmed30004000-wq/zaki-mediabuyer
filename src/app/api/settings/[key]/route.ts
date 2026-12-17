import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting, type SettingKey } from "@/server/settings";
import { REJECTION_SOURCES, REASON_CODE_RE } from "@/core/rejection";
import { relinkCampaigns } from "@/server/market-links";
import { MARKETS } from "@/core/naming";
import { cleanOwnerEmail } from "@/core/owner-email";
import { isDemo } from "@/core/readiness";
import { rememberDemoSwitch } from "@/server/demo";
import { loadBook } from "@/server/topics";
import { topicRows } from "@/core/telegram-topics";
import { flowDocSchema, intakeDocSchema } from "@/core/bank-flow-form";
import { groupDocSchema } from "@/core/group-rules";
import { groupCopySchema } from "@/core/group-replace";
import { videoDocSchema } from "@/core/video-verdict";
import { ruleModesSchema } from "@/core/rule-mode";
import { slotOverridesSchema } from "@/core/task-slots";
import { groupBuildSchema } from "@/core/group-build";

const money = z.number().finite().min(0).max(100_000);
const code = z.string().regex(/^[A-Z]{3}\d{2}$/);

/** The settings the owner edits from the site, each with its own check (spec 13.5: every change is a new version). */
const EDITABLE: Partial<Record<SettingKey, ZodType>> = {
  /** D355 · the result limits of the ads page: success under · fail over (never under the first) · «مظلوم» under a share % · the last days */
  "ads.results": z
    .object({ successBelow: z.number().finite().min(0).max(1000), failAbove: z.number().finite().min(0).max(1000), unfairShareBelowPct: z.number().finite().min(0).max(100), recentDays: z.number().int().min(1).max(30), failNoOrderSpend: z.number().finite().min(0).max(100_000).nullable().optional() })
    .strict()
    .refine((v) => v.successBelow <= v.failAbove, "حد النجاح لازم يكون أقل من أو يساوي حد الفشل"),
  /** D359 · the refusal codes whose cancelled orders do not count as new orders (an empty list counts everything) */
  "numbers.not_counted": z.array(z.string().regex(REASON_CODE_RE, "رمز السبب غلط")).max(30),
  /** D363 · how many bank videos the «ابنِ مجموعة بديلة» button puts in the new group */
  "group.build": groupBuildSchema,
  "budget.split": z
    .object({ scale: z.number().min(0).max(1), test: z.number().min(0).max(1), new: z.number().min(0).max(1) })
    .refine((v) => Math.abs(v.scale + v.test + v.new - 1) < 0.001, "المجموع لازم يكون 100%"),
  "scale.product_caps": z.record(code, money),
  "landing.pages": z
    .array(z.object({ productCode: code, lpCode: z.string().regex(/^LP\d$/), url: z.string().url().startsWith("https://") }))
    .max(60)
    .refine((list) => new Set(list.map((l) => `${l.productCode}:${l.lpCode}`)).size === list.length, "نفس صفحة الهبوط مكررة لنفس المنتج"),
  // the owner's limits beside the team (step 10-C adds how old the team's numbers may be and which task fills them)
  "ops.rules": z.object({
    stuckMax: z.number().min(0).max(100_000).nullable(),
    noAnswerMargin: z.number().min(0).max(1).nullable(),
    newDays: z.number().min(0).max(365).nullable(),
    teamStaleMin: z.number().int("اكتب عدد دقايق صحيح").min(1, "أقل من دقيقة ما بتزبط").max(10_080).nullable(),
    teamFillTask: z.string().trim().max(60).regex(/^[A-Za-z0-9_.-]*$/, "مفتاح المهمة: حروف إنجليزي وأرقام ونقطة وشرطة بس").refine((s) => !/^\.+$/.test(s), "مفتاح المهمة مش صحيح"),
  }),
  "capi.purchase_on": z.enum(["confirmed", "delivered"]),
  "creative.upload_accounts": z.partialRecord(z.enum(MARKETS), z.string().regex(/^act_[A-Za-z0-9_]{1,60}$/)),
  "agents.daily_caps": z.record(z.string().regex(/^[MH]\d{2}$/), z.number().min(0).max(50)),
  "agents.monthly_cap": z.number().min(0).max(1000),
  /** D193 «بريد المالك»: an e-mail address, or null to go back to the server's value. Only the setting is written — no account and no role is touched */
  "owner.email": z.union([z.null(), z.string().max(254).transform((v, ctx) => {
    const clean = cleanOwnerEmail(v);
    if (!clean) ctx.addIssue({ code: "custom", message: "اكتب إيميل صحيح مثل name@example.com" });
    return clean as string;
  })]),
  /** D198: extra ad accounts to pull (act_…) */
  "meta.extra_accounts": z.array(z.string().regex(/^act_[0-9]{5,20}$/)).max(20),
  /** D218: why an order was refused → which of the four sources it points at. Only a code the OMS spells (upper-case and underscores) and one of the four sources */
  "rejection.rules": z.record(z.string().regex(REASON_CODE_RE, "رمز السبب غلط"), z.enum(REJECTION_SOURCES)).refine((v) => Object.keys(v).length <= 60, "كتير أسباب"),
  /** D218: the owner's links that place spend in a country when a campaign's name does not */
  "country.links": z.object({
    accounts: z.record(z.string().regex(/^act_[A-Za-z0-9_]{1,60}$/, "رقم الحساب لازم يبدأ بـ act_"), z.string().regex(/^[A-Z]{2}$/, "رمز البلد حرفين مثل JO")).refine((v) => Object.keys(v).length <= 40, "كتير حسابات"),
    prefixes: z.record(z.string().trim().min(2, "البادئة حرفين على الأقل").max(40), z.string().regex(/^[A-Z]{2}$/, "رمز البلد حرفين مثل JO")).refine((v) => Object.keys(v).length <= 40, "كتير بادئات"),
  }),
  /** v7 · 9-A2 (D273): the Telegram topic where the owner's own requests are answered (a name or a key of the register; empty = none) */
  "results.ownerTopic": z.string().trim().max(60),
  /** v7 · 9-A (D269): the topics (keys of the register) that hold customers' names and phones: never a source, never read */
  "results.customerTopics": z.array(z.string().trim().min(1).max(60)).max(50).transform((v) => [...new Set(v)]),
  /** B4 (D310): the bank's numbers per country and season, and the intake's tags and limits. null = back to the owner's starting values. Strict: a key the readers do not know is refused, not dropped */
  "bank.flow": flowDocSchema,
  "group.copy": groupCopySchema,
  "tasks.slots": slotOverridesSchema,
  "sheets.off": z.boolean(),
  "group.round": z.boolean(),
  "video.verdict": videoDocSchema,
  "rules.modes": ruleModesSchema,
  "group.rules": groupDocSchema,
  "bank.intake": intakeDocSchema,
  /** «وضع التجربة» — one switch, default off (src/server/demo.ts) */
  "demo.enabled": z.boolean(),
};

/** POST /api/settings/:key {value} — the owner changes one setting; the old one stays as a version to go back to. */
export async function POST(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const key = decodeURIComponent(params.key) as SettingKey;
    // the owner first: a stranger learns nothing about which settings exist
    const caller = await requireCapability("owner_only");
    const schema = Object.hasOwn(EDITABLE, key) ? EDITABLE[key] : undefined;
    if (!schema) throw new HttpError(404, "هالإعداد ما بيتعدّل من الموقع");
    const body = (await req.json().catch(() => null)) as { value?: unknown } | null;
    const parsed = schema.safeParse(body?.value);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "القيمة مش صحيحة");
    // v7 · 9-A3: a topic named here is one the register knows (a mistyped customer-topic mark would guard nothing): keys only, as the page offers them
    if (key === "results.customerTopics" || (key === "results.ownerTopic" && parsed.data !== "")) {
      const known = new Set(topicRows(await loadBook()).map((t) => t.key));
      // only a key being added is checked: one already stored (and later gone from the register) must not lock the owner out of the list
      const stored = key === "results.customerTopics" ? new Set(await getSetting("results.customerTopics")) : new Set<string>();
      const wanted = (key === "results.ownerTopic" ? [parsed.data as string] : (parsed.data as string[])).filter((k) => !stored.has(k));
      const unknown = wanted.find((k) => !known.has(k));
      if (unknown !== undefined) throw new HttpError(400, "التوبيك مش بالسجل (الإعدادات ← تيليجرام)");
    }
    // On the demo nothing is saved — except the demo switch of a production site: it is a real row, and the only way out of the demo (D122).
    // A dev / test server's demo (from its environment) keeps saving nothing.
    const leavingOrEntering = key === "demo.enabled" && process.env.NODE_ENV === "production";
    if (isDemo(process.env) && !leavingOrEntering) return NextResponse.json({ ok: true, demo: true });
    const version = await setSetting(key, parsed.data, caller.id);
    if (key === "demo.enabled") rememberDemoSwitch(parsed.data === true);
    // D218: a new link places the campaigns the names do not place, at once
    if (key === "country.links") await relinkCampaigns().catch(() => undefined);
    return NextResponse.json({ ok: true, version });
  } catch (e) {
    return errorResponse(e);
  }
}
