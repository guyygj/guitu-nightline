import fs from "node:fs";
import path from "node:path";

/**
 * Locate a Chromium binary without hard-coding one machine's user directory.
 * CHROME_PATH wins; otherwise check Playwright's local browser cache and
 * a few common system locations.
 */
export function findChromium() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);

  if (process.env.LOCALAPPDATA) {
    const cache = path.join(process.env.LOCALAPPDATA, "ms-playwright");
    if (fs.existsSync(cache)) {
      const versions = fs.readdirSync(cache)
        .filter((name) => /^chromium-\d+$/.test(name))
        .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
      for (const version of versions) {
        for (const relative of [
          "chrome-win64/chrome.exe",
          "chrome-win/chrome.exe",
          "chrome-linux/chrome",
          "chrome-linux64/chrome",
          "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
        ]) {
          candidates.push(path.join(cache, version, relative));
        }
      }
    }
  }

  candidates.push(
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  );
  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}
