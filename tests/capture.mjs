import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findChromium } from "./browser-path.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "screenshots");
fs.mkdirSync(out, { recursive: true });
const executablePath = findChromium();
if (!executablePath) throw new Error("No Chromium executable found. Set CHROME_PATH.");
const base = process.env.BASE_URL || "http://127.0.0.1:4173/";

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const issues = [];
page.on("console", (message) => {
  if (["error", "warning"].includes(message.type())) issues.push(`console.${message.type()}: ${message.text()}`);
});
page.on("pageerror", (error) => issues.push(`pageerror: ${error.message}`));
await page.goto(base, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1100);

async function snap(name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`captured ${name}`);
}
async function jump(id, ratio = 0) {
  await page.evaluate(({ id, ratio }) => {
    const el = document.getElementById(id);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const y = id === "descent" || id === "loop" || id === "arrival"
      ? top + (el.offsetHeight - innerHeight) * ratio
      : top - 70;
    window.scrollTo({ top: Math.max(0, y), behavior: "instant" });
  }, { id, ratio });
  await page.waitForTimeout(550);
}

await snap("01-hero");
await jump("why");
await snap("02-why");
await jump("tonight");
await snap("03-tonight");
await jump("cabin");
await page.evaluate(() => document.querySelector("#cabinShell").scrollIntoView({ block: "center", behavior: "instant" }));
await page.evaluate(() => document.querySelector("#toast").classList.remove("is-on"));
await snap("04-cabin-front");
await page.click("#cam-tab-rear");
await page.waitForTimeout(850);
await page.evaluate(() => document.querySelector("#toast").classList.remove("is-on"));
await snap("05-cabin-rear");
await page.click("#cam-tab-driver");
await page.waitForTimeout(650);
await snap("06-cabin-driver");
await jump("voices");
await snap("07-voices");
await jump("numbers", 0);
await page.evaluate(() => document.querySelector(".numbers").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1600);
await snap("08-numbers");
await jump("plans");
await snap("09-plans");
await jump("faq");
await snap("10-faq");

const progress = async (id, ratio) => {
  await page.evaluate(({ id, ratio }) => {
    const el = document.getElementById(id);
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (el.offsetHeight - innerHeight) * ratio, behavior: "instant" });
  }, { id, ratio });
  await page.waitForTimeout(600);
};

await progress("descent", 0.18);
await snap("11-descent-a");
await progress("descent", 0.78);
await snap("12-descent-b");
await progress("loop", 0.28);
await snap("13-loop-a");
await progress("loop", 0.8);
await snap("14-loop-b");
await progress("arrival", 0.25);
await snap("15-arrival-a");
await progress("arrival", 0.82);
await page.waitForTimeout(200);
await snap("16-scare");
await page.waitForTimeout(1600);
await snap("17-ending");

console.log("issues:", issues.length ? issues : "none");
await browser.close();
