import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { findChromium } from "./browser-path.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, "screenshots");
fs.mkdirSync(shots, { recursive: true });
const base = process.env.BASE_URL || "http://127.0.0.1:4173/";
const executablePath = findChromium();
if (!executablePath) throw new Error("No Chromium executable found. Set CHROME_PATH.");

const report = [];
function pass(name) {
  report.push(`PASS  ${name}`);
  console.log(`PASS  ${name}`);
}

const browser = await chromium.launch({ executablePath, headless: true });
const allIssues = [];

function watch(page, label) {
  page.on("pageerror", (error) => allIssues.push(`[${label}] pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") allIssues.push(`[${label}] console.error: ${message.text()}`);
    if (message.type() === "warning") allIssues.push(`[${label}] console.warning: ${message.text()}`);
  });
}

async function scrollToY(page, y) {
  const result = await page.evaluate(async (top) => {
    window.scrollTo({ top, left: 0, behavior: "instant" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { requested: Math.round(top), actual: Math.round(window.scrollY) };
  }, y);
  await page.waitForTimeout(80);
  return result;
}

async function progressY(page, id, ratio) {
  return page.evaluate(({ id, ratio }) => {
    const element = document.getElementById(id);
    return element.getBoundingClientRect().top + window.scrollY + (element.offsetHeight - window.innerHeight) * ratio;
  }, { id, ratio });
}

async function goProgress(page, id, ratio) {
  const y = await progressY(page, id, ratio);
  await scrollToY(page, y);
}

async function noHorizontalOverflow(page, label) {
  const result = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    viewport: window.innerWidth,
  }));
  assert.ok(result.doc <= result.viewport + 1 && result.body <= result.viewport + 1, `${label} overflows horizontally: ${JSON.stringify(result)}`);
}

async function main() {
  /* ----------------------------- desktop ----------------------------- */
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  watch(page, "desktop");
  await page.addInitScript(() => {
    const NativeAudioContext = window.AudioContext;
    window.__probeAudioContexts = [];
    window.AudioContext = class ProbeAudioContext extends NativeAudioContext {
      constructor(...args) {
        super(...args);
        window.__probeAudioContexts.push(this);
      }
    };
  });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);

  assert.match(await page.title(), /归途 NIGHTLINE/);
  assert.match(await page.locator("h1").innerText(), /也带你/);
  assert.equal(await page.evaluate(() => document.fonts.check('400 16px "Guitu Display"')), true, "display font must load");
  assert.equal(await page.evaluate(() => document.fonts.check('400 16px "Guitu Sans"')), true, "sans font must load");
  assert.equal(await page.evaluate(() => document.fonts.check('400 16px "Guitu Serif"')), true, "serif font must load");
  await noHorizontalOverflow(page, "desktop");
  pass("desktop loads fonts, title and hero without console errors");

  /* route selection */
  await page.locator('[data-route="1"]').click();
  assert.equal(await page.locator("#etaTime").innerText(), "23:49");
  assert.equal(await page.locator('[data-route="1"]').getAttribute("aria-pressed"), "true");
  await page.locator('[data-route="2"]').click();
  assert.equal(await page.locator("#etaTime").innerText(), "— —");
  assert.equal(await page.locator("#heroDest").innerText(), "回去");
  await page.locator('[data-route="0"]').click();
  assert.equal(await page.locator("#heroDest").innerText(), "回家");
  assert.equal(await page.locator("#etaTime").innerText(), "23:47");
  pass("hero route selector updates route, ETA, destination and pressed state");

  /* tonight: seat picker */
  await page.locator("#tonight").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#seatValue").innerText(), "后排右侧");
  await page.locator('[data-seat-btn="left"]').click();
  assert.equal(await page.locator("#seatValue").innerText(), "后排左侧");
  assert.match(await page.locator("#seatNote").innerText(), /左侧已经有人/);
  assert.equal(await page.locator('[data-seat-btn="left"]').getAttribute("aria-pressed"), "true");
  await page.locator('[data-seat-btn="right"]').click();
  assert.equal(await page.locator("#seatValue").innerText(), "后排右侧");
  pass("tonight seat picker remembers a seat and changes the warning copy");

  /* cameras */
  await page.evaluate(() => document.querySelector("#cabinShell").scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#camStage").getAttribute("data-cam"), "front");
  assert.equal(await page.locator("#cam-front").isVisible(), true);
  await page.locator("#cam-tab-rear").click();
  assert.equal(await page.locator("#camStage").getAttribute("data-cam"), "rear");
  assert.equal(await page.locator("#cam-rear").isVisible(), true);
  assert.equal(await page.locator("#cam-front").isVisible(), false);
  assert.match(await page.locator("#camCaption").innerText(), /检测到 2 人/);
  assert.match(await page.locator("#camMotion").innerText(), /检测到呼吸 2 人/);
  await page.locator("#cam-tab-driver").click();
  assert.match(await page.locator("#camCaption").innerText(), /0 kg/);
  assert.equal(await page.locator("#cam-tab-driver").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#cam-tab-rear").getAttribute("aria-selected"), "false");
  await page.locator("#cam-tab-front").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#camStage").getAttribute("data-cam"), "driver");
  await page.keyboard.press("End");
  assert.equal(await page.locator("#camStage").getAttribute("data-cam"), "rear");
  await page.locator("#cam-tab-front").click();
  pass("three cabin cameras switch by click and arrow/Home/End keys with live copy");

  /* audio */
  await page.locator("#soundToggle").click();
  await page.waitForFunction(() => document.querySelector("#soundToggle").classList.contains("is-on"));
  await page.waitForFunction(() => window.__probeAudioContexts.some((context) => context.state === "running"));
  assert.equal(await page.locator("#soundToggle").getAttribute("aria-pressed"), "true");
  assert.match(await page.locator("#soundLabel").innerText(), /开/);
  assert.match(await page.locator("#heroRadioLabel").innerText(), /关闭/);
  await page.locator("#soundToggle").click();
  await page.waitForFunction(() => !document.querySelector("#soundToggle").classList.contains("is-on"));
  await page.waitForFunction(() => window.__probeAudioContexts.every((context) => context.state !== "running"), { timeout: 1500 });
  assert.match(await page.locator("#heroRadioLabel").innerText(), /打开/);
  await page.locator("#soundToggle").click();
  await page.waitForFunction(() => document.querySelector("#soundToggle").classList.contains("is-on"));
  await page.waitForFunction(() => window.__probeAudioContexts.some((context) => context.state === "running"));
  pass("night radio starts a running Web Audio context, stops it and toggles on again");

  /* numbers count-up + FAQ + screen note */
  await page.evaluate(() => document.querySelector("#numbers").scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(2100);
  assert.equal(await page.locator("#livesCount").innerText(), "2,412,096");
  const note = await page.locator("#screenNote").innerText();
  assert.match(note, /1440 × 900/);
  await page.locator("#faq").scrollIntoViewIfNeeded();
  await page.locator("#faq summary").first().click();
  assert.equal(await page.locator("#faq details").first().getAttribute("open"), "");
  assert.match(await page.locator("#faq details p").first().innerText(), /他没有嘴/);
  pass("numbers count to 2,412,096; FAQ opens; screen note reads the real viewport");

  /* plan CTA scrolls into replay */
  await page.locator("#plans").scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.locator('[data-plan="1"]').click();
  await page.waitForFunction(() => {
    const replay = document.getElementById("descent");
    return Math.abs(replay.getBoundingClientRect().top) < 80;
  }, { timeout: 7000 });
  pass("plan CTA shows its feedback toast and carries the visitor to trip replay");

  /* replay sequence */
  await goProgress(page, "descent", 0.51);
  assert.equal(await page.locator("#voicePrompt").innerText(), "新目的地：后排。");
  assert.match(await page.locator("#replayNote").innerText(), /实时画面|回放速度/);
  assert.ok(await page.locator(".log-line.is-on").count() >= 6);
  assert.equal(await page.locator("#replayDistance").innerText(), "1.8");
  await goProgress(page, "descent", 0.95);
  assert.equal(await page.locator("#replayDistance").innerText(), "0.0");
  assert.match(await page.locator("#voicePrompt").innerText(), /请下车/);
  assert.equal(await page.locator(".log-line.is-on").count(), await page.locator(".log-line").count());
  assert.equal(await page.locator("#replayClock").innerText(), "03:31");
  pass("scroll-driven trip replay changes prompt, distance, clock, notes and exposes every log line");

  /* loop */
  await goProgress(page, "loop", 0.3);
  assert.equal(await page.locator("#loopCount").innerText(), "第 2 圈");
  assert.equal(await page.locator("#loopSub").innerText(), "刚才也是 80 米。");
  assert.equal(await page.locator("#loopStamp").innerText(), "距家 80 m");
  await goProgress(page, "loop", 0.9);
  assert.equal(await page.locator("#loopCount").innerText(), "第 5 圈");
  assert.equal(await page.locator("#loopSub").innerText(), "你已到达。请下车。");
  assert.equal(await page.locator("#loopSub").evaluate((element) => element.classList.contains("is-danger")), true);
  assert.equal(await page.locator("#loopStamp").innerText(), "已到达");
  assert.equal(await page.locator("#loopMapWrap").evaluate((element) => element.classList.contains("is-arrived")), true);
  pass("loop map cycles through laps and lands on the arrived state");

  /* arrival */
  await goProgress(page, "arrival", 0.25);
  assert.equal(await page.locator("#arrivalHeadline").innerText(), "司机已经离开。");
  assert.equal(await page.locator("#distanceText").innerText(), "已到达");
  await goProgress(page, "arrival", 0.6);
  assert.equal(await page.locator("#arrivalHeadline").innerText(), "现在，上楼吧。");
  assert.equal(await page.locator("#behindValue").innerText(), "已关好");
  await page.evaluate(() => document.querySelector("#toast").classList.remove("is-on"));

  await goProgress(page, "arrival", 0.82);
  await page.waitForSelector("#scare.is-on", { timeout: 1500 });
  assert.equal(await page.locator("#scare").getAttribute("aria-hidden"), "false");
  assert.equal(await page.locator("html").evaluate((element) => element.classList.contains("is-scare")), true);
  await page.screenshot({ path: path.join(shots, "e2e-scare.png") });
  await page.waitForFunction(() => document.body.classList.contains("inside"), { timeout: 2500 });
  assert.equal(await page.locator("#scare").getAttribute("aria-hidden"), "true");
  assert.equal(await page.locator("#distanceText").innerText(), "已到家");
  assert.equal(await page.locator("#arrivalEnd").isVisible(), true);
  assert.equal(await page.title(), "归途 NIGHTLINE · 别回头");
  assert.equal(await page.locator("html").evaluate((element) => element.classList.contains("is-scare")), false);
  await page.screenshot({ path: path.join(shots, "e2e-ending.png") });
  pass("arrival reveals the behind-you row, triggers the jumpscare once and resolves to the ending");

  /* restart: must jump to top instantly without immediately retriggering the scare */
  await page.locator("#replayBtn").click();
  await page.waitForTimeout(350);
  const afterReplay = await page.evaluate(() => ({
    y: window.scrollY,
    inside: document.body.classList.contains("inside"),
    scare: document.getElementById("scare").classList.contains("is-on"),
    title: document.title,
  }));
  assert.ok(afterReplay.y < 20, `replay should reach top, got ${afterReplay.y}`);
  assert.equal(afterReplay.inside, false);
  assert.equal(afterReplay.scare, false);
  assert.match(afterReplay.title, /夜再深/);
  pass("replay resets the trip to the top without accidentally retriggering the scare");

  /* second pass: go straight to arrival via CTA button + Escape skip */
  await goProgress(page, "arrival", 0.66);
  await page.locator("#goUp").click();
  await page.waitForSelector("#scare.is-on", { timeout: 1200 });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.body.classList.contains("inside"), { timeout: 1200 });
  assert.equal(await page.locator("#scare").getAttribute("aria-hidden"), "true");
  pass("the on-screen door button triggers the scare and Escape resolves it accessibly");
  await desktop.close();

  /* ------------------------------ mobile ------------------------------ */
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const phone = await mobile.newPage();
  watch(phone, "mobile");
  await phone.goto(base, { waitUntil: "networkidle" });
  await phone.evaluate(() => document.fonts.ready);
  await phone.waitForTimeout(1050);
  await noHorizontalOverflow(phone, "mobile");
  await phone.screenshot({ path: path.join(shots, "m01-hero.png") });

  const heroBox = await phone.locator(".hero-title").boundingBox();
  assert.ok(heroBox && heroBox.x >= 0 && heroBox.x + heroBox.width <= 391, "hero title must fit the phone viewport");
  assert.equal(await phone.locator(".main-nav").isVisible(), false);
  await phone.locator('[data-route="2"]').tap();
  assert.equal(await phone.locator("#heroDest").innerText(), "回去");
  await phone.locator('[data-route="0"]').tap();
  pass("mobile hero fits 390px with route selector still interactive");

  await phone.locator("#tonight").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(350);
  await phone.evaluate(() => window.scrollBy({ top: 240, behavior: "instant" }));
  await phone.waitForTimeout(250);
  await phone.screenshot({ path: path.join(shots, "m02-tonight.png") });
  await phone.locator('[data-seat-btn="left"]').tap();
  assert.equal(await phone.locator("#seatValue").innerText(), "后排左侧");
  await phone.locator('[data-seat-btn="right"]').tap();

  await phone.evaluate(() => document.querySelector("#cabinShell").scrollIntoView({ block: "center", behavior: "instant" }));
  await phone.waitForTimeout(300);
  await phone.locator("#cam-tab-rear").tap();
  await phone.waitForTimeout(800);
  await phone.evaluate(() => document.querySelector("#toast").classList.remove("is-on"));
  await phone.screenshot({ path: path.join(shots, "m03-cabin.png") });
  assert.equal(await phone.locator("#camStage").getAttribute("data-cam"), "rear");
  const camBox = await phone.locator("#camStage").boundingBox();
  assert.ok(camBox && camBox.x >= 0 && camBox.x + camBox.width <= 391, "mobile camera panel fits viewport");
  pass("mobile tonight seat picker and rear cabin camera fit within the viewport");

  await goProgress(phone, "descent", 0.52);
  await phone.screenshot({ path: path.join(shots, "m04-descent.png") });
  const descentFits = await phone.evaluate(() => {
    const wrap = document.querySelector("#descent .replay-wrap").getBoundingClientRect();
    const log = document.querySelector("#descent .trip-log").getBoundingClientRect();
    return { wrapTop: wrap.top, wrapBottom: wrap.bottom, logBottom: log.bottom, h: innerHeight, logTop: log.top };
  });
  assert.ok(descentFits.logBottom <= descentFits.h, `mobile replay log clipped: ${JSON.stringify(descentFits)}`);
  assert.ok(descentFits.wrapTop >= 64, `mobile replay starts under header: ${JSON.stringify(descentFits)}`);
  await phone.locator("#soundToggle").tap();
  await phone.waitForFunction(() => document.querySelector("#soundToggle").classList.contains("is-on"));
  pass("mobile replay section fits its sticky screen and the radio is tappable");

  await goProgress(phone, "loop", 0.74);
  await phone.screenshot({ path: path.join(shots, "m05-loop.png") });
  const loopFits = await phone.evaluate(() => {
    const map = document.querySelector(".loop-map").getBoundingClientRect();
    const copy = document.querySelector(".loop-copy").getBoundingClientRect();
    return { mapTop: map.top, mapBottom: map.bottom, mapLeft: map.left, mapRight: map.right, copyTop: copy.top, copyBottom: copy.bottom, h: innerHeight, w: innerWidth };
  });
  assert.ok(loopFits.mapBottom <= loopFits.h + 1, `mobile loop map clipped at bottom: ${JSON.stringify(loopFits)}`);
  assert.ok(loopFits.mapTop >= 64, `mobile loop map under header: ${JSON.stringify(loopFits)}`);
  assert.ok(loopFits.mapLeft >= 0 && loopFits.mapRight <= 391, `mobile loop map overflows: ${JSON.stringify(loopFits)}`);
  pass("mobile loop copy and map fit together on the sticky screen");

  await goProgress(phone, "arrival", 0.25);
  await phone.screenshot({ path: path.join(shots, "m06-arrival.png") });
  const arrivalFits = await phone.evaluate(() => {
    const inner = document.querySelector(".arrival-inner").getBoundingClientRect();
    const actions = document.querySelector(".arrival-actions").getBoundingClientRect();
    return { innerTop: inner.top, innerBottom: inner.bottom, actionsBottom: actions.bottom, h: innerHeight };
  });
  assert.ok(arrivalFits.actionsBottom <= arrivalFits.h, `mobile arrival actions below fold: ${JSON.stringify(arrivalFits)}`);

  await goProgress(phone, "arrival", 0.83);
  await phone.waitForSelector("#scare.is-on", { timeout: 1500 });
  await phone.screenshot({ path: path.join(shots, "m07-scare.png") });
  await phone.locator("#scareSkip").tap();
  await phone.waitForFunction(() => document.body.classList.contains("inside"), { timeout: 1200 });
  await phone.waitForTimeout(500);
  await phone.screenshot({ path: path.join(shots, "m08-ending.png") });
  await noHorizontalOverflow(phone, "mobile ending");
  await phone.locator("#replayBtn").tap();
  await phone.waitForTimeout(300);
  assert.ok((await phone.evaluate(() => window.scrollY)) < 20);
  assert.equal(await phone.locator("body").evaluate((element) => element.classList.contains("inside")), false);
  pass("mobile arrival fits, scare can be skipped by tap and the ending resets cleanly");
  await mobile.close();

  /* --------------------------- laptop 1366×768 --------------------------- */
  const laptop = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const small = await laptop.newPage();
  watch(small, "laptop");
  await small.goto(base, { waitUntil: "networkidle" });
  await small.evaluate(() => document.fonts.ready);
  await small.waitForTimeout(700);
  await noHorizontalOverflow(small, "laptop");
  await small.screenshot({ path: path.join(shots, "l01-hero.png") });
  await goProgress(small, "descent", 0.55);
  await small.screenshot({ path: path.join(shots, "l02-descent.png") });
  const laptopReplay = await small.evaluate(() => {
    const wrap = document.querySelector("#descent .replay-wrap");
    const log = document.querySelector("#descent .trip-log").getBoundingClientRect();
    return { scrollHeight: wrap.scrollHeight, clientHeight: wrap.clientHeight, logBottom: log.bottom, logTop: log.top, h: innerHeight };
  });
  assert.ok(laptopReplay.logBottom <= laptopReplay.h && laptopReplay.logTop >= 64, `laptop replay clips: ${JSON.stringify(laptopReplay)}`);
  await goProgress(small, "loop", 0.68);
  await small.screenshot({ path: path.join(shots, "l03-loop.png") });
  const laptopLoop = await small.evaluate(() => {
    const map = document.querySelector(".loop-map").getBoundingClientRect();
    return { top: map.top, bottom: map.bottom, h: innerHeight };
  });
  assert.ok(laptopLoop.top >= 64 && laptopLoop.bottom <= laptopLoop.h, `laptop loop clips: ${JSON.stringify(laptopLoop)}`);
  await goProgress(small, "arrival", 0.3);
  const laptopArrival = await small.evaluate(() => {
    const actions = document.querySelector(".arrival-actions").getBoundingClientRect();
    const sub = document.querySelector("#arrivalSub").getBoundingClientRect();
    return { actionsBottom: actions.bottom, subTop: sub.top, h: innerHeight };
  });
  assert.ok(laptopArrival.actionsBottom <= laptopArrival.h, `laptop arrival clips: ${JSON.stringify(laptopArrival)}`);
  await small.screenshot({ path: path.join(shots, "l04-arrival.png") });
  pass("1366×768 laptop viewport fits hero, replay, loop and arrival without clipping");
  await laptop.close();

  /* -------------------------- reduced motion -------------------------- */
  const reduced = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const calm = await reduced.newPage();
  watch(calm, "reduced-motion");
  await calm.goto(base, { waitUntil: "networkidle" });
  await calm.waitForTimeout(500);
  assert.equal(await calm.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches), true);
  await goProgress(calm, "arrival", 0.82);
  await calm.waitForSelector("#scare.is-on", { timeout: 1500 });
  const animationName = await calm.locator(".scare > svg").evaluate((element) => getComputedStyle(element).animationName);
  assert.match(animationName, /scare-fade/);
  await calm.waitForFunction(() => document.body.classList.contains("inside"), { timeout: 2000 });
  await calm.locator("#replayBtn").click();
  await calm.waitForTimeout(200);
  assert.equal(await calm.locator("body").evaluate((element) => element.classList.contains("inside")), false);
  pass("prefers-reduced-motion swaps the lunge for a fade and still completes the trip");
  await reduced.close();

  assert.deepEqual(allIssues, [], `browser reported issues:\n${allIssues.join("\n")}`);
  console.log(`\n${report.length} checks passed; 0 console errors or page errors.`);
  fs.writeFileSync(path.join(here, "last-run.json"), JSON.stringify({ ok: true, checks: report, issues: allIssues, at: new Date().toISOString() }, null, 2));
}

try {
  await main();
} catch (error) {
  console.error("\nE2E FAILED:", error.message);
  if (allIssues.length) console.error("Browser issues:\n" + allIssues.join("\n"));
  fs.writeFileSync(path.join(here, "last-run.json"), JSON.stringify({ ok: false, error: error.message, checks: report, issues: allIssues, at: new Date().toISOString() }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
