/**
 * THE WORKER (spec 13.3 / 13.6) — one loop, once a minute, Asia/Amman time. Each job has a slot name; `runOnce`
 * makes a slot run at most once even with two workers or a restart. A job whose link is not configured yet skips
 * itself (and says why in its run stats), so the worker can run from day one.
 *
 *   meta.sync      every 30 min 08:00–24:00, every 2 h at night — yesterday and today
 *   meta.final     03:00 — yesterday + the last 7 days again (the archive)
 *   db.backup      02:30 — every table to STORAGE_DIR/backups/<day>, the last 14 kept (src/ops/backup.ts)
 *   oms.sync       every hour at :05
 *   truth.compute  every hour at :10, and 07:00 for the last 7 days
 *   rules          every hour at :15, after the truth — the WATCH (v6 · P10) with the safety stop (D82): at an account's daily cap its campaigns are paused, a spend spike cuts its budgets 30% (once a day each, through the change service, dry-run unless the owner switched «حقيقي» on in «الربط»); the rest is alerts
 *   night.round    from the owner's night-round time (Amman, `campaign.rules`) for 3 hours — the one engine that writes: his rules, then the scale ladder; every decision is a ChangeSet, dry-run unless the owner switched «حقيقي» on in «الربط»
 *   creative.intake every 15 min — Drive 01_inbox of every product (probe · MD5 · number · name · policy · thumbnails)
 *   studio.launch every 15 min — the studio's direct uploads (POST /api/v1/vp/launch-requests) go through the same intake
 *   drive.library every 30 min — the owner's «Zaki Production» Drive: which file is which video, its scenario, the register (read only)
 *   drive.library every 30 min — the owner's «Zaki Production» Drive: which file is which video, its scenario, the register (read only)
 *   creative.intake.studio every 15 min — the studio's own Drive tree (Zakiai/<product>/<VP>/6-نهائي), read only
 *   replies.sync   every 15 min — the replies inbox capacity; message ad sets are held (scale freeze) while it is behind or unseen
 *   meta.upload    every 15 min after the intake — ready videos to Meta (dry-run unless the owner switched «حقيقي» on in «الربط»)
 *   account.safety every hour at :20 — account status, rejections (3 in 24 h freeze creation), appeal drafts
 *   analysis       08:00 — M02: each product's weakest funnel step (by code), in words by the agent
 *   creatives.week Saturday 09:45 — M06: one new-script request per product with its winning tags, for the studio
 *   attribution    08:00 — M09 by code: the Meta/truth gap per campaign, attribution share, CAPI acceptance
 *   capi.send      every 15 min — the truth back to Meta as conversion events (queued always, sent only when live)
 *   report.morning 09:00 — built by code, sent to Telegram
 *   alerts.read    every 15 min — the instant alerts of spec 12.3 (two readings in a row, the instant ones at once)
 *   alerts.send    every 5 min — every unsent danger/warning alert becomes a notice (a Notification row); the sender below takes it from there
 *   (notify)       every minute, no slot row — the ONE sender of notices: the phone (Firebase), Telegram when no phone can be reached, the bell; src/jobs/notify-dispatch.ts
 *   workflow.timeouts every 5 min — a workflow step «running» past its own timeout goes to the handoff queue (once each)
 *   rules.release  every 5 min — a piece held by a rule's time window goes when the window opens (LEGO · L15)
 *   triggers.poll  every 5 min — jobs that start «لما …»: a task that ended, a number that crossed a limit (LEGO · L14)
 *   messages.night 23:50 — «حملات الرسائل بالليل»: one line per message campaign (page · spend · orders · cost per order), saved as a report and sent nowhere (v7 · step 5 change 2, src/jobs/messages-night.ts)
 *   cards.morning daily from 09:30 — «اللي صار أمس وبالليل»: yesterday's account figures (the same as the morning report) kept as a card for the media buyer's HOME screen; not on Telegram, not on the results board (v7 · step 6 part 2)
 *   cards.evening daily from 22:15 (after the 22:10 truth run) — «اللي صار اليوم»: today's account figures kept as a card for the media buyer's HOME screen; not on Telegram, not on the results board (v7 · step 6 part 3, D256)
 *   result.cards   every 10 minutes, until done — the cards inside the runs are copied once into rows of their own, 40 runs a try; also marks the tasks of the owner's-requests topic once (v7 · 9-A2, D273)
 *   work.log       at each doer's own clock time (the video registration's) — one entry per doer per day: what its runs did and what the registration found (owner request 13/12, item 14, D271)
 *   video.pull     at each doer's own clock time (muse · hermes · claude; typed by the owner, empty = none) — the registration of ready videos, once a day per doer (v7 · step 6, D260); waits for «المشهد»'s door 2-و
 *   bank.finals    every N minutes (the owner's number, default 10) — the owner's final-videos folders in Drive walked READ ONLY: every new video joins the bank by itself, none ever leaves it (D353)
 *   bank.table     every 3 hours at :20 — the bank table «البنك»: each country's sheet tab (read only) joined with the ads' runs, stored as one row for the home card, the bank tab and Claude (owner request 13/12, D270)
 *   team.evening / team.evening.supervisor daily from 22:30 — the team's evening message and the supervisor's note, sent DIRECTLY (owner decision 7); nothing is sent until the replies system opens its per-girl door (v7 · step 6, D257)
 *   cards.production daily at 09:30 — the production card (ready videos per product, who is under the low limit) built by code and put on the results board (v7 · step 6, src/jobs/site-cards.ts)
 *   goals.eval     every hour at :25 — a goal that is behind says so once a day (a notice, or its task is asked for); LEGO · L8
 *   (watchdog)     every minute, no slot row (N-14): the site's one clock — asks for the runs of the jobs it wakes, writes «فاتت» and «انقطعت», src/jobs/watchdog.ts
 *   db.cleanup     Sunday from 04:00 — the tables that grow are trimmed (30 days of worker slots, 90 of tool-call audit rows, expired codes), src/jobs/cleanup.ts
 *   safety.month   the 1st at 06:00 — the account cap on Meta reset for the new month (waits for the owner)
 *   creatives.fatigue 07:30 — a tired winner is marked and new hooks are queued for the studio (never paused)
 *   plan.week      Saturday 09:30 — M03: the week's split inside the cap (numbers by code, words by the agent)
 *   report.weekly  Saturday 10:00 · report.monthly the 1st at 10:00 — built by code, sent to Telegram
 *   `npm run worker`
 */
import { JobFailure, refreshJobsOff, runOnce, stopStarting, sweepInterrupted } from "../src/jobs/runner";
import { JOB_RETRIES } from "../src/core/job-slot";
import { WORKER_ERROR_KEY, WORKER_TICK_KEY, workerErrorSay } from "../src/core/health";
import { startOverlay } from "../src/server/connections";
import { metaToken, syncMeta } from "../src/jobs/meta-sync";
import { rebuildHistory } from "../src/jobs/history-rebuild";
import { placeTasksByNumber } from "../src/jobs/task-countries";
import { computeTruthDays, omsOptions, rebuildTruth, syncOms } from "../src/jobs/truth";
import { buildMorningReport } from "../src/jobs/morning-report";
import { lastOmsSync, linkSlot, versionSlot, omsBackoff, omsPullSince } from "../src/jobs/oms-health";
import { runRules } from "../src/jobs/rules-run";
import { intakeDrive } from "../src/jobs/creative-intake";
import { capiDataset, enqueueCapi, sendCapi } from "../src/jobs/capi";
import { capiSendOn } from "../src/core/capi";
import { checkAccounts, storeAttributionHealth } from "../src/jobs/account-safety";
import { runNight } from "../src/jobs/night-round";
import { getRules } from "../src/server/rules";
import { nightDue } from "../src/core/rulebook";
import { ammanClock, ammanKey } from "../src/core/dates";
import { storePeriodReport } from "../src/jobs/weekly-report";
import { storePlan } from "../src/agents/planner";
import { dailyBackup } from "../src/ops/backup";
import { runFatigue } from "../src/jobs/fatigue";
import { proposeSafetyNet } from "../src/server/safety-net";
import { currencyGate } from "../src/core/rulebook";
import { storeAnalysis } from "../src/agents/analyst";
import { weeklyCreativeRequests } from "../src/agents/strategist";
import { readAlerts, queueAlerts } from "../src/jobs/alerts";
import { dispatchDue } from "../src/jobs/notify-dispatch";
import { messagesNight } from "../src/jobs/messages-night";
import { buildEveningCard, buildMorningCard, postProductionCard } from "../src/jobs/site-cards";
import { READY_DOOR_OPEN, registerReady } from "../src/jobs/video-pull";
import { backfillPending, backfillResultCards } from "../src/server/result-cards";
import { pullSettled, writeWorkLog } from "../src/server/work-log";
import { refreshBankSnapshot } from "../src/server/bank-table";
import { finalsSlot, syncBankFinals } from "../src/jobs/bank-finals";
import { statesSlot, syncBankStates } from "../src/jobs/bank-states";
import { parseIntakeConfig } from "../src/core/bank-intake";
import { dueDoers, pullSettingsOf } from "../src/core/video-pull";
import { sendGirlsEvening, sendSupervisorEvening } from "../src/jobs/team-evening";
import { runStartWatch } from "../src/jobs/start-watch";
import { productionSettingsOf } from "../src/core/site-cards";
import { feedTopics } from "../src/jobs/topic-feed";
import { createNotification } from "../src/server/notify";
import { MetaClient } from "../src/meta/client";
import { writeMode } from "../src/meta/write";
import { refreshWriteMode } from "../src/server/write-mode";
import { metaWriteGate, missingText, requireKeys } from "../src/core/readiness";
import { getSetting } from "../src/server/settings";
import { isEmptyReport } from "../src/core/report-empty";
import { uploadReadyCreatives } from "../src/jobs/creative-upload";
import { driveFromEnv } from "../src/adapters/drive";
import { intakeStudioDrive } from "../src/jobs/studio-intake";
import { syncDriveLibrary } from "../src/jobs/drive-library";
import { processPendingRequests } from "../src/server/studio-launch";
import { syncReplies } from "../src/jobs/replies";
import { repliesFromEnv } from "../src/adapters/replies";
import { sendReport } from "../src/server/topics";
import { TOPIC } from "../src/core/telegram-topics";
import { sweepTimeouts } from "../src/server/step-exec";
import { evaluateGoals } from "../src/server/goals";
import { pollFiles, pollNumbers, pollTaskEnded } from "../src/server/triggers";
import { releaseHeldRuns } from "../src/server/run-rules";
import { realDoorDeps, syncWorkspace } from "../src/server/workspace";
import { runWatchdog } from "../src/jobs/watchdog";
import { weeklyCleanup } from "../src/jobs/cleanup";
import { db } from "../src/server/db";
import { courierSlot } from "../src/core/couriers";
import { runCourierCheck } from "../src/jobs/courier-check";
import { dispatchRoutine } from "../src/server/routine";
import { runEngine } from "../src/server/engine";
import { applyJobChains } from "../src/server/job-chains";
import { dispatchPush } from "../src/server/executors";
import { refreshHealthFacts } from "../src/server/health-facts";
import { refreshDashSnapshot } from "../src/server/dash-refresh";

const DAY = 86_400_000;

function amman(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now).map((p) => [p.type, p.value]));
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", weekday: "short" }).format(now);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute), saturday: weekday === "Sat", sunday: weekday === "Sun", firstOfMonth: parts.day === "01" };
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utcDay = (s: string) => new Date(`${s}T00:00:00Z`);

let engineBusy = false;

/** D204: the one-time rebuild runs beside the loop, one at a time */
let rebuilding = false;

export async function tick(now = new Date()) {
  // a row left «running» by a process that died (a deploy restarts the worker at any hour) is closed, so its job can be tried again
  await sweepInterrupted(now).catch(() => undefined);
  // D205: what /api/health shows about the one-time tasks and the spend check is made here, not by every request
  await refreshHealthFacts(now);
  // D215: the dashboard's four numbers and computed alerts are made here once a minute, and only read by the first screen
  await refreshDashSnapshot(now);
  // the owner's on/off switches of the jobs that have no task row (Settings → متقدّم): read from the database every round; untouched = every job runs as always, and a read that fails keeps the last round's answer
  await refreshJobsOff(() => getSetting("worker.jobs_off"));
  const t = amman(now);
  const yesterday = iso(new Date(utcDay(t.date).getTime() - DAY));
  const halfHour = `${t.date}T${String(t.hour).padStart(2, "0")}:${t.minute < 30 ? "00" : "30"}`;
  const day = t.hour >= 8;

  // T8 · D161: a job still on its original free-text steps becomes a chain of pieces (once an hour; a job already converted, or edited since, is left alone)
  await runOnce("jobs.chains", `${t.date}T${String(t.hour).padStart(2, "0")}`, async () => {
    const r = await applyJobChains({ type: "system" });
    return { converted: r.filter((x) => x.state === "converted").length, changed: r.filter((x) => x.state === "changed").length };
  }).catch(() => undefined);

  if (day || t.hour % 2 === 0) {
    await runOnce("meta.sync", day ? halfHour : `${t.date}T${t.hour}`, async () => {
      // the token may be the environment's or the encrypted connection in the database
      if (!(await metaToken())) requireKeys("meta");
      return syncMeta({ since: yesterday, until: t.date });
    });
  }
  if (t.hour > 2 || (t.hour === 2 && t.minute >= 30)) await runOnce("db.backup", t.date, () => dailyBackup(db, now), { retries: JOB_RETRIES["db.backup"] });
  if (t.hour >= 3) await runOnce("meta.final", t.date, () => syncMeta({ since: iso(new Date(utcDay(t.date).getTime() - 8 * DAY)), until: yesterday }));
  {
    // R-26: saving the OMS address or token pulls at the very next turn (its own slot), not at the next hour
    const linkedIso = await getSetting("oms.linkedAt").catch(() => null);
    const linkedAt = linkedIso ? new Date(linkedIso) : null;
    const lslot = linkSlot(linkedAt && !Number.isNaN(linkedAt.getTime()) ? linkedAt : null);
    const linkRan = lslot ? await db.jobRun.findUnique({ where: { job_slot: { job: "oms.sync", slot: lslot } } }) : true;
    // A1: a new version of the site pulls once at its first turn too — whatever the old code failed on is not waited out
    const vslot = versionSlot(process.env.APP_VERSION);
    const versionRan = vslot ? await db.jobRun.findUnique({ where: { job_slot: { job: "oms.sync", slot: vslot } } }) : true;
    const now1 = !omsOptions() ? null : lslot && !linkRan ? lslot : vslot && !versionRan ? vslot : null;
    const pullNow = now1 !== null;
    if (pullNow || t.minute >= 5) {
      await runOnce("oms.sync", now1 ?? `${t.date}T${t.hour}`, async () => {
        const o = omsOptions();
        // R-26: «not linked» is a skip with the sentence, not a failure — a failure counts against the OMS
        if (!o) return { skipped: missingText("oms") ?? "OMS not linked" };
        // After failures, leave the OMS alone for 1 h, 2 h, 4 h, then 8 h (src/jobs/oms-health.ts) — except the pull that follows a new link.
        const runs = await db.jobRun.findMany({ where: { job: "oms.sync" }, orderBy: { startedAt: "desc" }, take: 48 });
        if (!pullNow) {
          const back = omsBackoff(runs, now, linkedAt);
          if (back.wait) return { skipped: "backoff", backoff: true, failures: back.failures, until: back.until?.toISOString() };
        }
        // R-21: an outage longer than 3 days must not lose the orders in between — the pull reaches back to the last real one
        return syncOms(o, omsPullSince(now, lastOmsSync(runs)));
      });
    }
  }
  // once, ever (v6 · P11): the stored days that added another currency as dollars are worked out again
  await runOnce("truth.currency", "v1", () => rebuildTruth(now), { retries: 3 });
  // once, ever (D222): each task under its country by its number (the owner's classification of 6/12); only a task with no country is written
  await runOnce("tasks.countries", "v1", () => placeTasksByNumber(), { retries: 3 });
  // once, ever (D202): the last 62 days, in ORDER inside one task — the campaigns are linked, Meta is pulled again (each account, a week at a time, checked against Meta's own daily total), and only then the 62 days of truth are worked out.
  // It replaces the three separate once-only tasks of D198 (their rows stay as history): a deploy could start the last one while the second still ran in the old container. An account that could not be pulled makes the task fail, and it is tried again.
  // D204: it is NOT waited for — pulling the biggest account can take an hour, and everything after this line (the truth every hour, the rules, the phone notices every minute) must not stand still for it. One at a time in this process; a failed attempt is tried again by the next minute, from the days it did not reach.
  if (!rebuilding) {
    rebuilding = true;
    void runOnce("history.rebuild", "v2", () => rebuildHistory(now), { retries: 5 })
      .catch((e) => console.error("history.rebuild:", e instanceof Error ? e.message : e))
      .finally(() => {
        rebuilding = false;
      });
  }
  if (t.minute >= 10) await runOnce("truth.compute", `${t.date}T${t.hour}`, () => computeTruthDays(utcDay(yesterday), utcDay(t.date), now));
  if (t.minute >= 15) await runOnce("rules", `${t.date}T${t.hour}`, () => runRules(now));
  // A8: every two hours 11:00–21:00, each parcel «shipped» for a day with no change is read once at its courier
  const cslot = courierSlot(t.date, t.hour);
  if (cslot && t.minute >= 20) await runOnce("courier.check", cslot, () => runCourierCheck(now));
  const quarter = `${t.date}T${String(t.hour).padStart(2, "0")}:${String(Math.floor(t.minute / 15) * 15).padStart(2, "0")}`;
  await runOnce("creative.intake", quarter, async () => {
    const drive = driveFromEnv();
    const root = process.env.DRIVE_PRODUCTS_FOLDER_ID?.trim();
    requireKeys("drive");
    return drive && root ? intakeDrive(drive, root) : { skipped: "Drive not linked (demo)" };
  });
  await runOnce("creative.intake.studio", quarter, async () => {
    const drive = driveFromEnv();
    const root = process.env.DRIVE_STUDIO_FOLDER_ID?.trim();
    requireKeys("studioDrive");
    return drive && root ? intakeStudioDrive(drive, root) : { skipped: "Studio Drive not linked (demo)" };
  });
  // no folder typed = no run row at all (a site that never uses it leaves no trace every ten minutes)
  const finalsCfg = parseIntakeConfig(await getSetting("bank.intake").catch(() => null));
  if (finalsCfg.finalsFolders.length > 0) await runOnce("bank.finals", finalsSlot(now, finalsCfg.finalsEveryMin), () => syncBankFinals(now));
  // D369: the bank's states move by themselves (the interval is the owner's: القواعد ← بنك الفيديوهات); a site with no bank rows only looks and writes nothing
  await runOnce("bank.states", statesSlot(now, finalsCfg.statesEveryMin), () => syncBankStates(now));
  await runOnce("drive.library", `${t.date}T${String(t.hour).padStart(2, "0")}:${t.minute >= 30 ? "30" : "00"}`, async () => {
    const drive = driveFromEnv();
    const root = process.env.DRIVE_PRODUCTION_FOLDER_ID?.trim();
    requireKeys("driveLibrary");
    return drive && root ? syncDriveLibrary(drive, root, process.env.DRIVE_REGISTER_FILE_ID?.trim() || null) : { skipped: "Production Drive not linked (demo)" };
  });
  await runOnce("studio.launch", quarter, () => processPendingRequests());
  await runOnce("replies.sync", quarter, async () => {
    requireKeys("replies");
    return syncReplies(repliesFromEnv(), now);
  });
  await runOnce("meta.upload", quarter, () => uploadReadyCreatives());
  await runOnce("alerts.read", quarter, () => readAlerts(now));
  const five = `${t.date}T${String(t.hour).padStart(2, "0")}:${String(Math.floor(t.minute / 5) * 5).padStart(2, "0")}`;
  // v6 · P7: the alerts become notices (rows); the one sender below takes them to the phone / Telegram / the bell, so no key is required for this to run
  await runOnce("alerts.send", five, () => queueAlerts(now));
  await runOnce("workflow.timeouts", five, () => sweepTimeouts(now));
  await runOnce("rules.release", five, async () => ({ released: await releaseHeldRuns(now) }));
  await runOnce("triggers.poll", five, async () => ({ taskEnded: await pollTaskEnded(now), numbers: await pollNumbers(now), files: await pollFiles(now) }));
  // v7 · step 5 change 2: the night line of the message campaigns — once a day from 23:50 Amman, no hourly check
  // the slot is the day's own; if the worker missed 23:50–23:59 the same report is made for the day that ended in the first half hour after midnight
  if (t.hour === 23 && t.minute >= 50) await runOnce("messages.night", t.date, async () => ({ ...(await messagesNight(now)) }), { retries: JOB_RETRIES["messages.night"] });
  else if (t.hour === 0 && t.minute < 30) {
    const ended = ammanKey(new Date(now.getTime() - 3_600_000));
    await runOnce("messages.night", ended, async () => ({ ...(await messagesNight(now, undefined, ended)) }), { retries: JOB_RETRIES["messages.night"] });
  }
  // v7 · step 6: the production card, 09:30 Amman (a task named for it in the settings; without one the run says so)
  // the day's slot is taken only once a task is named for it: naming it at 10:00 still gives today's card
  if ((t.hour > 9 || (t.hour === 9 && t.minute >= 30)) && t.hour < 12 && productionSettingsOf(await getSetting("cards.production")).taskKey) await runOnce("cards.production", t.date, async () => ({ ...(await postProductionCard(now)) }), { retries: JOB_RETRIES["cards.production"] });
  // v7 · step 6 (D260): a registration of ready videos for each doer whose own clock time has passed (typed by the owner; none typed = nothing runs and nothing is written)
  // item 14 (D271): at the same moment each doer's work-log entry is written (what it did that day) — with or without «المشهد»'s door, after the registration when the door is there
  for (const doer of dueDoers(pullSettingsOf(await getSetting("video.pull")), t.date, now)) {
    if (READY_DOOR_OPEN) await runOnce("video.pull", `${t.date}:${doer}`, async () => ({ ...(await registerReady(doer, now)) }), { retries: JOB_RETRIES["video.pull"] });
    // the entry is written once the registration is settled (ok, or failed after its last try), so it carries the registration's result and a retry is never lost
    if (await pullSettled(doer, t.date, READY_DOOR_OPEN, JOB_RETRIES["video.pull"] ?? 0)) await runOnce("work.log", `${t.date}:${doer}`, async () => ({ ...(await writeWorkLog(doer, now)) }), { retries: JOB_RETRIES["work.log"] });
  }
  // v7 · 9-A2 (D273): the old cards become rows, a small batch each ten minutes until none is left (it remembers where it stopped; a finished one costs one read)
  if (await backfillPending()) await runOnce("result.cards", `${t.date}T${t.hour}:${Math.floor(t.minute / 10)}`, async () => ({ ...(await backfillResultCards(now)) }), { retries: JOB_RETRIES["result.cards"] });
  // owner request 13/12 (D270): the bank table «البنك», every three hours; the sheet is read only when the owner typed its link, so a site with none typed does no Google call
  if (t.minute >= 20 && t.hour % 3 === 0) await runOnce("bank.table", `${t.date}T${t.hour}`, async () => { const r = await refreshBankSnapshot(now); if (!r.ok) return { skipped: "a try was made in the last ten minutes" }; const s = r.snapshot; if (s.error !== null) throw new JobFailure(s.error, { rows: s.table?.rows.length ?? 0 }); return { ok: true, rows: s.table?.rows.length ?? 0 }; });
  // the home screen's morning card: built once a day inside the same window, no task needed (a run that fails retries inside the slot)
  if ((t.hour > 9 || (t.hour === 9 && t.minute >= 30)) && t.hour < 12) await runOnce("cards.morning", t.date, async () => ({ ...(await buildMorningCard(now)) }), { retries: JOB_RETRIES["cards.morning"] });
  if ((t.hour === 22 && t.minute >= 15) || t.hour === 23) await runOnce("cards.evening", t.date, async () => ({ ...(await buildEveningCard(now)) }), { retries: JOB_RETRIES["cards.evening"] });
  if ((t.hour === 22 && t.minute >= 30) || t.hour === 23) {
    await runOnce("team.evening", t.date, async () => ({ ...(await sendGirlsEvening(now)) }), { retries: JOB_RETRIES["team.evening"] });
    await runOnce("team.evening.supervisor", t.date, async () => ({ ...(await sendSupervisorEvening(now)) }), { retries: JOB_RETRIES["team.evening.supervisor"] });
  }
  if (t.minute >= 25) await runOnce("goals.eval", `${t.date}T${t.hour}`, async () => ({ ...(await evaluateGoals(now)) }));
  await runOnce("workspace.sync", five, async () => {
    requireKeys("workspace");
    return syncWorkspace(realDoorDeps(), now);
  });
  // the site's one clock (docs/rebuild-v6/01-model.md §6): every minute, under its own lock, with no row of its own — a failure here never stops the rest of the round
  await runWatchdog(now).catch((e) => console.error("watchdog failed:", e instanceof Error ? e.message : e));
  // v7 · H2 (D262): the start watchdog — beside the clock, off until the owner switches the hub on AND types N; a failure here never stops the rest of the round
  await runStartWatch(now).catch((e) => console.error("start watch failed:", e instanceof Error ? e.message : e));
  // A16: what the clock just asked of Claude goes to the routine (once per run; nothing while the owner's switch is off)
  await dispatchRoutine(now).catch((e) => console.error("routine dispatch failed:", e instanceof Error ? e.message : e));
  await dispatchPush(now).catch((e) => console.error("push dispatch failed:", e instanceof Error ? e.message : e));
  // A16: the site's own tasks, one at a time and beside the clock — a long model answer never holds the other jobs back
  if (!engineBusy) {
    engineBusy = true;
    void runEngine(now)
      .catch((e) => console.error("engine failed:", e instanceof Error ? e.message : e))
      .finally(() => (engineBusy = false));
  }
  // the one sender of notices (docs/rebuild-v6/05-notify.md §2): every minute, no row of its own. Two workers never send the same notice (each row is claimed first).
  await dispatchDue(now).catch((e) => console.error("notify dispatch failed:", e instanceof Error ? e.message : e));
  // T9 · D168: the same notices (and the results of the tasks) to the Telegram topic that carries their name
  await feedTopics(now).catch((e) => console.error("topic feed failed:", e instanceof Error ? e.message : e));
  if (t.sunday && t.hour >= 4) await runOnce("db.cleanup", t.date, () => weeklyCleanup(now));
  await runOnce("capi.send", quarter, async () => {
    // R-11: the OMS is the only sender of conversion events (owner, 17/11): off unless CAPI_SEND=1
    if (!capiSendOn()) return { skipped: "CAPI_SEND is off — the OMS sends the conversion events" };
    const queued = await enqueueCapi(now);
    const gate = metaWriteGate(await refreshWriteMode(), !!(await metaToken()));
    if (gate.error) throw new Error(gate.error);
    const live = writeMode() === "live";
    const token = live ? await metaToken() : null;
    const sent = await sendCapi({ meta: token ? new MetaClient({ token }) : null, oms: live ? omsOptions() : null, datasetId: await capiDataset(), testEventCode: process.env.CAPI_TEST_EVENT_CODE?.trim() || null, now });
    return { ...queued, ...sent };
  });
  if (t.firstOfMonth && t.hour >= 6) {
    await runOnce("safety.month", t.date, async () => {
      const done: string[] = [];
      for (const a of await db.adAccount.findMany({ where: { monthlyCap: { gt: 0 } } })) {
        if (!currencyGate(a.currency).ok) {
          // v6 · P11: the site writes no cap into another currency — the owner is told to reset it on Meta
          await db.alert.create({ data: { kind: "safety.month", tone: "warn", text: `شهر جديد: حساب ${a.name} بعملة ${a.currency} — صفّر سقف صرفه من ميتا بإيدك`, href: "/settings/rules#money" } });
          continue;
        }
        const cs = await proposeSafetyNet(a.metaId, { type: "rule", id: "safety_net" }, { reset: true, source: "rule" }).catch(() => null);
        if (cs) {
          done.push(a.metaId);
          await db.alert.create({ data: { kind: "safety.month", tone: "warn", text: `شهر جديد: سقف حساب ${a.name} عند ميتا بدو تصفير — وافق عليه بـ «القرارات»`, href: "/inbox" } });
        }
      }
      return { proposed: done };
    });
  }
  if (t.hour > 7 || (t.hour === 7 && t.minute >= 30)) await runOnce("creatives.fatigue", t.date, () => runFatigue(now));
  {
    // v6 · P10: the night round is the one engine that writes — the owner's rules, once a day, from his night-round time. Its slot is the hour, so a round that had to wait (stale data) tries again the next hour of its window; one acting run per day.
    const nightRound = (await getRules().catch(() => null))?.rules.nightRound;
    if (nightRound && nightDue(ammanClock(now), nightRound)) await runOnce("night.round", `${t.date}T${String(t.hour).padStart(2, "0")}`, () => runNight(now));
  }
  if (t.saturday && (t.hour > 9 || (t.hour === 9 && t.minute >= 30))) await runOnce("plan.week", t.date, () => storePlan(now), { retries: JOB_RETRIES["plan.week"] });
  for (const kind of ["weekly", "monthly"] as const) {
    if ((kind === "weekly" ? t.saturday : t.firstOfMonth) && t.hour >= 10) {
      await runOnce(`report.${kind}`, t.date, async () => {
        const r = await storePeriodReport(kind, now);
        const report = await db.report.findUniqueOrThrow({ where: { kind_forDate: { kind, forDate: r.forDate } } });
        // T9 · D168: the weekly and monthly reports go to the topic «تقارير وأداء» — not to a chat of the owner's own, and never to a group by guess
        const sent = await sendReport(TOPIC.reports, report.text);
        if (!sent.ok) {
          if (sent.retryable) throw new Error(sent.error);
          if (!sent.missing) requireKeys("telegram");
          return { ...r, skipped: sent.error };
        }
        await db.report.update({ where: { id: report.id }, data: { sentAt: new Date() } });
        return { ...r, sent: true, topic: sent.topic };
      }, { retries: kind === "weekly" ? JOB_RETRIES["report.weekly"] : 0 });
    }
  }
  if (t.minute >= 20) await runOnce("account.safety", `${t.date}T${t.hour}`, () => checkAccounts(now));
  if (t.hour >= 8) await runOnce("analysis", t.date, () => storeAnalysis(now));
  if (t.saturday && (t.hour > 9 || (t.hour === 9 && t.minute >= 45))) await runOnce("creatives.week", t.date, () => weeklyCreativeRequests(now));
  if (t.hour >= 8) await runOnce("attribution.health", t.date, () => storeAttributionHealth(now));
  if (t.hour >= 7) await runOnce("truth.week", t.date, () => computeTruthDays(new Date(utcDay(t.date).getTime() - 7 * DAY), utcDay(t.date), now));
  if (t.hour >= 9) {
    await runOnce("report.morning", t.date, async () => {
      const text = await buildMorningReport(utcDay(yesterday));
      // U-07: a report with nothing in it is kept (marked) but never sent — it only covered the real ones
      const empty = isEmptyReport("morning", text);
      await db.report.upsert({ where: { kind_forDate: { kind: "morning", forDate: utcDay(yesterday) } }, create: { kind: "morning", forDate: utcDay(yesterday), text, empty }, update: { text, empty } });
      if (empty) return { empty: true, chars: text.length };
      // v6 · P7: «تقرير الصبح جاهز» — a silent notice (the report itself still goes to Telegram below, as its own message)
      await createNotification({ urgency: "yellow", kind: "report.morning", title: "تقرير الصبح جاهز", body: "أرقام أمس كاملة بالموقع.", href: "/tasks/results", source: "report", key: `report.morning:${yesterday}` }).catch(() => undefined);
      // T9 · D168: the morning report goes to «تقارير وأداء» (the notice above is only for the bell: «جاهز»)
      const sent = await sendReport(TOPIC.reports, text);
      if (!sent.ok) {
        if (sent.retryable) throw new Error(sent.error);
        if (!sent.missing) requireKeys("telegram");
        return { skipped: sent.error, chars: text.length };
      }
      await db.report.update({ where: { kind_forDate: { kind: "morning", forDate: utcDay(yesterday) } }, data: { sentAt: new Date() } });
      return { sent: true, topic: sent.topic, chars: text.length };
    }, { retries: JOB_RETRIES["report.morning"] });
  }
}

if (process.argv[1]?.includes("worker")) {
  console.log("worker started (Asia/Amman)");
  let inflight: Promise<void> = Promise.resolve();
  const loop = () => {
    inflight = (async () => {
      try {
        // the heartbeat: /api/health says «worker ok» only while this is newer than 3 minutes (src/core/health.ts)
        const at = new Date().toISOString();
        await db.setting.upsert({ where: { key: WORKER_TICK_KEY }, create: { key: WORKER_TICK_KEY, value: { at } }, update: { value: { at } } });
      } catch (e) {
        console.error("heartbeat failed:", e instanceof Error ? e.message : e);
      }
      try {
        await tick();
      } catch (e) {
        console.error("tick failed:", e instanceof Error ? e.message : e);
        // T4: kept on the site too (a short, masked line), so «ليش وقف السحب؟» has an answer without reading the server's log
        const value = { at: new Date().toISOString(), say: workerErrorSay(e) };
        await db.setting.upsert({ where: { key: WORKER_ERROR_KEY }, create: { key: WORKER_ERROR_KEY, value }, update: { value } }).catch(() => undefined);
      }
    })();
    return inflight;
  };
  // SIGTERM (a deploy): no new job starts, the one running gets a few seconds to finish; a row it leaves «running» is closed as interrupted later
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    process.once(sig, () => {
      stopStarting();
      void Promise.race([inflight, new Promise((r) => setTimeout(r, 8_000))]).then(() => process.exit(0));
    });
  }
  // the site's own values (D62) go over the environment before the first tick, and again every 30 s — a save made on the site reaches this process within 30 s
  void startOverlay().catch(() => undefined).then(() => loop());
  setInterval(loop, 60_000);
}
