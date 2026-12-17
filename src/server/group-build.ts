/**
 * «ابنِ مجموعة بديلة» (D363), the server half. `prepareGroupBuild` gathers everything from the database (the stopped group, its campaign, account, page, landing link, dataset, the bank's new videos) and says in words what is missing; it writes nothing.
 * `proposeGroupBuild` turns the same preparation into ONE change set of kind `new_ad` that always WAITS for a press on the site (`forceApproval`), whatever the account's level. The pure part is src/core/group-build.ts.
 */
import { db } from "./db";
import { HttpError, type Caller } from "./auth";
import { getSetting } from "./settings";
import { propose } from "./changes";
import { can } from "@/core/roles";
import { checkPolicy } from "@/core/policy";
import { accountProblem, datasetProblem, landingProblem, type LandingPage } from "@/core/launch-guard";
import { adTextProblem, buildGroup, buildRulesOf, pickVideos, replacementName, type BankCandidate, type GroupBuild } from "@/core/group-build";
import { loadHiddenAccounts } from "./hidden-accounts";
import { loadHiddenCampaigns } from "./not-ours";
import { loadAccountStates } from "./account-permission";
import { campaignMarket } from "@/core/markets";
import { MARKETS, type Market } from "@/core/naming";
import { guardText } from "@/agents/guard";

export interface GroupBuildInput {
  adSetId: string;
  message: string;
  title: string;
  datasetMetaId?: string | undefined;
}

export interface GroupBuildSummary {
  name: string;
  product: string;
  market: string;
  pageCode: string;
  lpCode: string;
  landingUrl: string;
  datasetId: string;
  budgetUsd: number | null;
  requested: number;
  videos: { label: string; crCode: string }[];
  /** the first few videos that were passed over, and how many in all */
  passed: { label: string; why: string }[];
  passedTotal: number;
}

export type GroupBuildPrep =
  | { ok: false; problems: string[]; /** the datasets the owner can pick from, when there is more than one */ datasets?: { metaId: string; name: string }[] }
  | { ok: true; build: GroupBuild; accountMetaId: string; summary: GroupBuildSummary };

/** the bank is read oldest first in pages of this many, at most this many pages: the new group needs a handful, so a long bank is never read whole */
const BANK_PAGE = 100;
const BANK_PAGES = 5;
const CAMPAIGN_ON = /^(ACTIVE|IN_PROCESS|PENDING_REVIEW|WITH_ISSUES)$/;
const RUNNING = /^(ACTIVE|IN_PROCESS|PENDING_REVIEW|WITH_ISSUES|PENDING_BILLING_INFO)$/;

export async function prepareGroupBuild(input: GroupBuildInput): Promise<GroupBuildPrep> {
  const problems: string[] = [];
  const set = await db.adSet.findUnique({ where: { metaId: input.adSetId }, include: { campaign: { include: { account: true } }, ads: { select: { lpCode: true } } } });
  if (!set) return { ok: false, problems: ["المجموعة مش موجودة"] };
  const campaign = set.campaign;
  const account = campaign.account;
  if (RUNNING.test(set.status) && RUNNING.test(campaign.status)) problems.push("المجموعة لسا شغّالة — البديلة بتنبني لمجموعة موقوفة");
  // the new group is built INSIDE the campaign and the campaign is never switched: a stopped campaign would take a group that never delivers
  if (!CAMPAIGN_ON.test(campaign.status)) problems.push("الحملة موقوفة — شغّلها أول (البديلة بتنبني جواها وما بنلمس الحملة)");
  const product = campaign.productCode;
  if (!product) problems.push("المجموعة بلا منتج معروف");
  const market = campaignMarket(campaign.parsedMarket, account.market);
  if (!market || !(MARKETS as readonly string[]).includes(market)) problems.push("البلد مش معروف للمجموعة");
  const wrong = market ? accountProblem(account, market) : null;
  if (wrong) problems.push(wrong);
  // a group of a campaign or an account the owner took off (not his) is never built into
  if ((await loadHiddenCampaigns()).includes(campaign.metaId) || (await loadHiddenAccounts()).includes(account.metaId)) problems.push("هالحملة أو الحساب مش إلنا (مخبّى من أرقامك)");
  // an account on «قراءة» takes no creation: said here, not after the owner approved
  if ((await loadAccountStates([account.metaId])).get(account.metaId)?.permission !== "write") problems.push("الحساب «قراءة» بس: ما بينبني عليه شي — فعّل الكتابة من الإعدادات ← الربط ← إذن كل حساب إعلاني");
  const frozen = await db.freeze.findFirst({ where: { targetId: account.metaId, kind: { in: ["create", "all"] }, liftedAt: null, OR: [{ until: null }, { until: { gt: new Date() } }] } });
  if (frozen) problems.push(`الإنشاء مجمّد على هالحساب: ${frozen.reason}`);

  const page = set.pageCode ? await db.page.findFirst({ where: { code: set.pageCode } }) : null;
  if (!page) problems.push("صفحة المجموعة مش معروفة (رمزها ما إلو صفحة مسجّلة)");
  // the landing code of the group: the one most of its ads carry
  const lpVotes = new Map<string, number>();
  for (const a of set.ads) if (a.lpCode && /^LP\d$/.test(a.lpCode)) lpVotes.set(a.lpCode, (lpVotes.get(a.lpCode) ?? 0) + 1);
  const lpCode = [...lpVotes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const pages = ((await getSetting("landing.pages")) as LandingPage[] | null) ?? [];
  const landing = lpCode && product ? pages.find((p) => p.productCode === product && p.lpCode === lpCode) : undefined;
  if (!lpCode) problems.push("ما انعرفت صفحة الهبوط (LP) من إعلانات المجموعة");
  else if (!landing) problems.push(`صفحة الهبوط ${lpCode} لـ ${product ?? "المنتج"} مش مسجّلة بالإعدادات — سجّلها أول`);
  else {
    const bad = landingProblem({ productCode: product!, lpCode, landingUrl: landing.url }, pages);
    if (bad) problems.push(bad);
  }

  // the dataset: the one the owner picked, else the only one the site knows
  const datasets = await db.dataset.findMany({ select: { metaId: true, name: true } });
  const known = datasets.map((d) => d.metaId);
  if (process.env.META_DATASET_ID?.trim() && !known.includes(process.env.META_DATASET_ID.trim())) known.push(process.env.META_DATASET_ID.trim());
  const pick = input.datasetMetaId?.trim() || (known.length === 1 ? known[0]! : "");
  if (!pick) problems.push(known.length ? "اختار الـ Dataset" : "ما في Dataset مسجّل بالموقع — سجّله أول");
  else {
    const bad = datasetProblem(pick, known);
    if (bad) problems.push(bad);
  }

  const textBad = adTextProblem([input.message, input.title]);
  const policy = checkPolicy({ "النص": input.message, "العنوان": input.title });
  if (!input.message.trim() || !input.title.trim()) problems.push("اكتب نص الإعلان وعنوانو");
  else if (textBad) problems.push(textBad);
  else if (policy.flag === "red") problems.push(`نص الإعلان فيه ممنوع: ${policy.hits.filter((h) => h.level === "red").map((h) => `«${h.text}»${h.alternative ? ` ← «${h.alternative}»` : ""}`).join(" · ")}`);

  // the bank's new videos of the product and the country, joined to their registered creative by the Drive file
  const rules = buildRulesOf(await getSetting("group.build"));
  const accountCount = await db.adAccount.count();
  // the videos a replacement already waits with or just used: not given to a second group
  const used = new Set(
    (await db.changeItem.findMany({ where: { objectType: "creative", op: "create", changeSet: { sourceRef: { startsWith: "group_build:" }, OR: [{ state: { in: ["simulated", "pending_approval", "approved", "executing"] } }, { state: "executed", createdAt: { gte: new Date(Date.now() - 3 * 24 * 3_600_000) } }] } }, select: { after: true } })).flatMap((i) => {
      const id = ((i.after as { payload?: { object_story_spec?: { video_data?: { video_id?: string } } } } | null)?.payload?.object_story_spec?.video_data?.video_id) ?? null;
      return id ? [id] : [];
    }),
  );
  let picked = pickVideos([], { accountMetaId: account.metaId, accountCount, count: rules.videos });
  if (product && market) {
    const cands: BankCandidate[] = [];
    // page through the bank until enough videos pass the checks (the oldest rows may be ones nobody uploaded to Meta yet)
    for (let page2 = 0; page2 < BANK_PAGES; page2++) {
      const bank: { vName: string; driveFileId: string | null; createdAt: Date }[] = await db.videoBankItem.findMany({ where: { productCode: product, country: market, flowStatus: "new", driveFileId: { not: null } }, select: { vName: true, driveFileId: true, createdAt: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip: page2 * BANK_PAGE, take: BANK_PAGE });
      if (!bank.length) break;
      const assets: { crCode: string; productCode: string | null; driveFileId: string | null; metaVideoId: string | null; metaAccountId: string | null; thumbnailHash: string | null; hookType: string | null; angle: string | null; conceptId: string | null; policyFlag: string; status: string }[] = await db.creativeAsset.findMany({ where: { driveFileId: { in: bank.map((b) => b.driveFileId!) } }, select: { crCode: true, productCode: true, driveFileId: true, metaVideoId: true, metaAccountId: true, thumbnailHash: true, hookType: true, angle: true, conceptId: true, policyFlag: true, status: true } });
      const byFile = new Map(assets.map((a) => [a.driveFileId!, a]));
      for (const b of bank) {
        const a = byFile.get(b.driveFileId!);
        // a registered creative of ANOTHER product is not this group's video; one a waiting replacement already holds is not given twice
        if (!a || (a.productCode && a.productCode !== product) || (a.metaVideoId && used.has(a.metaVideoId))) continue;
        cands.push({ crCode: a.crCode, label: b.vName, metaVideoId: a.metaVideoId, metaAccountId: a.metaAccountId, thumbnailHash: a.thumbnailHash, hookType: a.hookType, angle: a.angle, conceptId: a.conceptId, policyFlag: a.policyFlag, status: a.status, createdAt: b.createdAt.getTime() });
      }
      picked = pickVideos(cands, { accountMetaId: account.metaId, accountCount, count: rules.videos });
      if (picked.chosen.length >= rules.videos || bank.length < BANK_PAGE) break;
    }
  }
  if (!picked.chosen.length) problems.push(`ما في فيديوهات جديدة جاهزة بالبنك لهالمنتج والبلد${picked.passed.length ? ` (${picked.passed.length} انتخطوا: ${picked.passed.slice(0, 3).map((p) => `${p.label} — ${p.why}`).join("، ")})` : ""}`);

  // the group's budget: its own, or (when it holds none) the campaign's — a budget of nothing would be refused by Meta after the owner approved
  const budget = set.dailyBudget === null ? null : Number(set.dailyBudget);
  if (budget !== null && !(budget > 0)) problems.push("ميزانية المجموعة مش صحيحة");
  if (budget === null && !(campaign.budgetType === "CBO" || campaign.dailyBudget !== null)) problems.push("ميزانية المجموعة مش معروفة");
  const siblings = problems.length ? [] : (await db.adSet.findMany({ where: { campaignId: campaign.id }, select: { name: true } })).map((x) => x.name);
  const name = problems.length ? null : replacementName({ name: set.name, pageCode: page!.code! }, picked.chosen[0]?.conceptId ?? null, siblings);
  if (!problems.length && !name) problems.push("رمز صفحة المجموعة مش بالشكل المعروف (حرفين)");
  if (problems.length) return { ok: false, problems, ...(known.length > 1 && !input.datasetMetaId ? { datasets } : {}) };

  const settingsMarket = market === "SY" ? await getSetting("market.SY") : market === "JO" ? await getSetting("market.JO") : null;
  let build: GroupBuild;
  try {
    build = buildGroup({
    source: { adSetMetaId: set.metaId, name: set.name, campaignMetaId: campaign.metaId },
    accountId: account.metaId,
    market: market as Market,
    productCode: product!,
    pageId: page!.metaId,
    pageCode: page!.code!,
    pixelId: pick,
    landingUrl: landing!.url,
    lpCode: lpCode!,
    budgetUsd: budget,
    minAge: settingsMarket?.min_age ?? 18,
    name: name!,
    message: input.message.trim(),
    title: input.title.trim(),
    videos: picked.chosen,
    });
  } catch (e) {
    // the v27 guard refused a payload: said in words, never a bare 500
    return { ok: false, problems: [e instanceof Error ? e.message : "الباني رفض الطلب"] };
  }
  return {
    ok: true,
    build,
    accountMetaId: account.metaId,
    summary: { name: build.name, product: product!, market: market!, pageCode: page!.code!, lpCode: lpCode!, landingUrl: landing!.url, datasetId: pick, budgetUsd: budget, requested: rules.videos, videos: picked.chosen.map((v) => ({ label: v.label, crCode: v.crCode })), passed: picked.passed.slice(0, 5), passedTotal: picked.passed.length },
  };
}

/** The press: one change that waits for the owner's approval on the site. One build per stopped group at a time. */
export async function proposeGroupBuild(input: GroupBuildInput, caller: Caller) {
  if (!can(caller.role, "ads.propose")) throw new HttpError(403, "دورك ما بيسمح ببناء مجموعة");
  const ref = `group_build:${input.adSetId}`;
  if (inFlight.has(ref)) throw new HttpError(409, "في ضغطة تانية عم تتنفّذ لهالمجموعة — استنى لحظة");
  inFlight.add(ref);
  try {
    // an open build, or one that ran in the last day (the site's copy of the stopped group is not yet refreshed), comes BEFORE any model call
    const open = await db.changeSet.findFirst({ where: { sourceRef: ref, OR: [{ state: { in: ["simulated", "pending_approval", "approved", "executing"] } }, { state: { in: ["executed", "failed"] }, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } }] }, select: { id: true } });
    if (open) throw new HttpError(409, "في بديلة لهالمجموعة بانتظار الموافقة، أو انبنت (أو فشلت وممكن ضلّت عناصر موقّفة بميتا) من أقل من يوم — راجعها أول");
    const prep = await prepareGroupBuild(input);
    if (!prep.ok) throw new HttpError(422, prep.problems.join(" · "));
    // the dictionary read of the launch, then the guard (the model may only add issues)
    const guard = await guardText({ "النص": input.message, "العنوان": input.title });
    if (guard.verdict !== "pass") throw new HttpError(422, `الحارس: ${guard.issues.map((i) => `«${i.text}» (${i.rule})${i.alternative ? ` ← «${i.alternative}»` : ""}`).join(" · ")}`);
    return await send(prep, ref, caller);
  } finally {
    inFlight.delete(ref);
  }
}

/** the presses being handled right now in this process (a double click or two tabs: the second waits its turn as a refusal, never a second build) */
const inFlight = new Set<string>();

async function send(prep: Extract<GroupBuildPrep, { ok: true }>, ref: string, caller: Caller) {
  const { build, summary } = prep;
  const cs = await propose(
    {
      source: "user",
      sourceRef: ref,
      reasonCode: "S12",
      sentence: `مجموعة بديلة «${build.name}»: ${summary.videos.length} فيديو من البنك · ${summary.budgetUsd === null ? "ميزانية الحملة" : `${summary.budgetUsd}$ باليوم`} · بنفس المنتج والصفحة — كلها بتنبني موقّفة وبتتفعّل بعد ما ينقرا كل شي ويطابق`,
      kind: "new_ad",
      accountMetaId: prep.accountMetaId,
      items: build.items,
      forceApproval: true,
    },
    { type: "user", id: caller.id },
  );
  return { changeSet: cs, summary };
}
