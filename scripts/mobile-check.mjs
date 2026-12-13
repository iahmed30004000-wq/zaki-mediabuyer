/**
 * Phone check (the report of 5/12: «الإعدادات» did not open on the phone, buttons did not answer, «القواعد» stayed on its loading cards). It drives a RUNNING site with a real browser at phone widths (360 and 414 px, touch,
 * a Chrome-on-Android user agent), signs in with the seeded owner, and does what a thumb does:
 *   · opens «المزيد» and TAPS «الإعدادات» — the page must really change to /settings (the sheet used to pull the history back under the navigation, so the tap did nothing);
 *   · the bell sheet opens;
 *   · opens «القواعد» and waits for its content (no loading cards left) and taps «قاعدة جديدة»;
 *   · opens «الإعدادات» and taps its first line;
 *   · D199: no page is wider than the phone — `scrollWidth <= clientWidth` on every page below, at 360 and 414, as the site is AND with a long campaign name written into the first 40 pieces of text of the page (a name has no space to break at, and
 *     used to push the whole page sideways); the first offender is named in the failure;
 *   · fails on any page error, on a failed request of the site, and on a button of the bottom bar that is covered by something.
 *
 *   SMOKE_EMAIL=… SMOKE_PASSWORD=… node scripts/mobile-check.mjs        (SMOKE_BASE_URL defaults to http://localhost:3140)
 *
 * Playwright is not a dependency of the site (it is on the machines that have a browser); the script says so and stops when it is missing. Like the smoke test it only talks to a local address unless SMOKE_ALLOW_REMOTE=1,
 * and it never prints the password or a page body.
 */
import { createRequire } from "node:module";

const BASE = (process.env.SMOKE_BASE_URL ?? "http://localhost:3140").replace(/\/+$/, "");
const EMAIL = process.env.SMOKE_EMAIL ?? "";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "";
const PIXEL_UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

const problems = [];
const say = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) problems.push(what);
};

async function main() {
  if (!EMAIL || !PASSWORD) throw new Error("set SMOKE_EMAIL and SMOKE_PASSWORD");
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE) && process.env.SMOKE_ALLOW_REMOTE !== "1") throw new Error("only a local address (SMOKE_ALLOW_REMOTE=1 to override)");
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    // a global install is found by require (NODE_PATH), not by import
    try {
      ({ chromium } = createRequire(import.meta.url)("playwright"));
    } catch {
      throw new Error("playwright is not installed here — run this where a browser is available");
    }
  }
  const browser = await chromium.launch();
  try {
    for (const width of [360, 414]) await runAt(browser, width);
  } finally {
    await browser.close();
  }
  if (problems.length) {
    console.log(`\n${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log("\nthe phone check passed");
}

/** the pages that must never be wider than the phone (the dashboard also with every fold open) */
const WIDTH_PAGES = ["/dashboard", "/dashboard?open=goals,results,runs", "/numbers", "/ads", "/office", "/tasks", "/tasks/day", "/rules", "/inbox", "/settings", "/numbers", "/numbers/products", "/ads"];
const LONG_NAME = "VitaPharma_KamaaEye_SY_MSG_SALES_CBO_011226_C01_ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** how wide the page is against the phone, and the first element that sticks out on the far side */
async function widthOf(page) {
  return page.evaluate(() => {
    const cw = document.documentElement.clientWidth;
    const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    let who = "";
    if (sw > cw) {
      const out = (e) => {
        const r = e.getBoundingClientRect();
        if (!(r.width > 0 && (r.right > cw + 1 || r.left < -1))) return false;
        // the bars are fixed to the screen (they do not widen the page), and a row that scrolls sideways on purpose is its own business
        for (let a = e; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).position === "fixed") return false;
        return !e.closest("nav");
      };
      // the innermost element that sticks out: it is the one that cannot shrink
      for (const e of document.body.querySelectorAll("*")) {
        if (out(e) && ![...e.children].some(out)) {
          who = `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)} ${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)}`;
          break;
        }
      }
    }
    return { sw, cw, who };
  });
}

/** page.goto that waits for the page to settle first and tries once more when an earlier navigation of the site was still running (ERR_ABORTED) */
async function visit(page, url, waitUntil) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  try {
    await page.goto(url, { waitUntil });
  } catch (e) {
    if (!/ERR_ABORTED/.test(String(e))) throw e;
    await page.waitForTimeout(500);
    await page.goto(url, { waitUntil });
  }
}

async function runAt(browser, width) {
  console.log(`\n— ${width}px —`);
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: PIXEL_UA, locale: "ar" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 160)}`));
  page.on("requestfailed", (r) => {
    // a request the page itself cancelled by moving on (ERR_ABORTED) is not a failure
    if (r.url().startsWith(BASE) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? "") && !/_rsc=|\/api\/(notifications|presence)/.test(r.url())) errors.push(`request failed: ${r.url().replace(BASE, "")}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(BASE) && r.status() >= 500) errors.push(`${r.status()}: ${r.url().replace(BASE, "")}`);
  });

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator("input[type=email]").first().fill(EMAIL);
  await page.locator("input[type=password]").first().fill(PASSWORD);
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle", timeout: 30_000 }).catch(() => undefined), page.locator("button[type=submit]").first().click()]);
  say(!page.url().includes("/login"), `signed in (${width}px)`);

  // 1) «المزيد» → «الإعدادات»: a tap on a link inside a sheet must change the page
  await visit(page, `${BASE}/office`, "networkidle");
  await page.getByRole("button", { name: "المزيد" }).tap();
  await page.locator("[role=dialog]").waitFor({ timeout: 5000 }).catch(() => undefined);
  await page.locator("[role=dialog] >> text=الإعدادات").first().tap({ timeout: 8000 }).catch(() => undefined);
  await page.waitForURL(/\/settings/, { timeout: 8000 }).catch(() => undefined);
  say(/\/settings/.test(page.url()), "the settings open from «المزيد»");
  say((await page.locator("[role=dialog]").count()) === 0, "the sheet is closed after the tap");
  // Back goes to where we were, once (the sheet left no extra stop)
  await page.goBack({ waitUntil: "networkidle" }).catch(() => undefined);
  say(/\/office/.test(page.url()), "Back from the settings returns to the office");

  // 2) the bell sheet opens and closes by a tap (it uses the same sheet)
  await page.getByRole("button", { name: /^الإشعارات/ }).tap();
  await page.locator("[role=dialog]").waitFor({ timeout: 5000 }).catch(() => undefined);
  say((await page.locator("[role=dialog]").count()) > 0, "the bell opens its sheet");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  // 3) «القواعد»: the content arrives (no loading cards left), and its main button answers
  await visit(page, `${BASE}/rules`, "domcontentloaded");
  const loaded = await page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && (document.querySelector("main")?.textContent ?? "").trim().length > 80, null, { timeout: 15_000 }).then(() => true, () => false);
  say(loaded, "«القواعد» shows its content (no loading cards)");
  const newRule = page.getByRole("button", { name: /قاعدة جديدة/ }).first();
  if (await newRule.count()) {
    await newRule.tap({ timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(600);
    say((await page.locator("[role=dialog], textarea, input:visible").count()) > 0, "«قاعدة جديدة» opens something");
  } else say(false, "«قاعدة جديدة» is on the page");

  // 4) «الإعدادات»: the first line opens
  await visit(page, `${BASE}/settings`, "networkidle");
  const line = page.locator("main a[href^='/settings/']").first();
  if (await line.count()) {
    const href = await line.getAttribute("href");
    await line.tap({ timeout: 5000 }).catch(() => undefined);
    await page.waitForURL(/\/settings\/.+/, { timeout: 8000 }).catch(() => undefined);
    say(page.url().includes(href ?? "/settings/"), `a line of the settings opens (${href})`);
  } else say(false, "the settings page has lines");

  // 5) the bottom bar: every place can be tapped (nothing sits on top of it)
  await visit(page, `${BASE}/office`, "networkidle");
  const covered = await page.evaluate(() => {
    const bad = [];
    for (const a of document.querySelectorAll("nav a[href], nav button")) {
      const r = a.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || getComputedStyle(a).display === "none" || r.top > innerHeight) continue;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && top !== a && !a.contains(top) && !top.contains(a)) bad.push((a.textContent || a.getAttribute("aria-label") || "").trim().slice(0, 20));
    }
    return bad;
  });
  say(covered.length === 0, `no bar button is covered${covered.length ? `: ${covered.join(", ")}` : ""}`);
  // 6) D199: nothing is wider than the phone — as it is, and with a long campaign name in the text
  for (const url of WIDTH_PAGES) {
    await visit(page, `${BASE}${url}`, "networkidle");
    await page.waitForTimeout(300);
    const plain = await widthOf(page);
    say(plain.sw <= plain.cw, `${url}: not wider than the phone (${width}px)${plain.sw > plain.cw ? ` — ${plain.sw}px, first: ${plain.who}` : ""}`);
    await page.evaluate((name) => {
      // a piece of text that is allowed to wrap: a label that is single-line on purpose (`white-space: nowrap`, or `shrink-0`) or sits in a row that scrolls sideways is left alone
      const scrolls = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
      const leaves = [...document.querySelectorAll("main span, main a, main b, main p, main li, main td, main h2, main h3")].filter((e) => e.children.length === 0 && (e.textContent || "").trim().length > 2 && !e.closest("[aria-hidden=true]") && getComputedStyle(e).whiteSpace !== "nowrap" && !e.classList.contains("shrink-0") && !scrolls(e));
      for (const e of leaves.slice(0, 40)) e.textContent = name;
    }, LONG_NAME);
    const long = await widthOf(page);
    say(long.sw <= long.cw, `${url}: not wider than the phone with a long campaign name (${width}px)${long.sw > long.cw ? ` — ${long.sw}px, first: ${long.who}` : ""}`);
  }
  say(errors.length === 0, `no page error or failed request${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await ctx.close();
}

main().catch((e) => {
  console.error(`mobile check could not run: ${e instanceof Error ? e.message : e}`);
  process.exit(2);
});
