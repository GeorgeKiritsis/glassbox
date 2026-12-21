import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { findChrome, launch, connect, openPage, sleep } from "./cdp.mjs";

const USAGE = `usage: node scripts/capture.mjs page.html --shot name:width[:hash] [--shot ...] [--out dir] [--scale 2] [--wait 900]

  --shot desktop:1280                       the page as it loads (the idle tour is running)
  --shot step:1280:step=40&phase=4          paused at step 40, phase 4
  --shot phone-light:390:step=40&theme=light

Writes <out>/<name>.png and prints console errors, page errors and horizontal overflow.
Exits 1 if any shot has one. Set CHROME_PATH to use another Chrome or Chromium.
For layout, contrast and text checks across every phase, use scripts/check-ui.mjs.`;

function parseArgs(argv) {
  const args = { shots: [], out: "shots", scale: 2, wait: 900, page: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--shot") {
      const [name, width, ...rest] = argv[++i].split(":");
      args.shots.push({ name, width: Number(width) || 1280, hash: rest.join(":") });
    } else if (a === "--out") args.out = argv[++i];
    else if (a === "--scale") args.scale = Number(argv[++i]);
    else if (a === "--wait") args.wait = Number(argv[++i]);
    else if (a === "-h" || a === "--help") args.help = true;
    else args.page = a;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.page || !args.shots.length) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}
const chrome = findChrome();
if (!chrome) {
  console.error("No Chrome or Chromium found, so no screenshots were taken. Install one, or set CHROME_PATH.");
  process.exit(2);
}
mkdirSync(resolve(args.out), { recursive: true });
const url = pathToFileURL(resolve(args.page)).href;
const browser = await launch(chrome);
let failed = false;
try {
  const cdp = await connect(browser.ws);
  for (const shot of args.shots) {
    const page = await openPage(cdp, url + (shot.hash ? "#" + shot.hash : ""), { width: shot.width, scale: args.scale });
    await sleep(args.wait);
    const problems = [...page.errors];
    const overflow = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth");
    if (overflow > 0) problems.push(`horizontal overflow: ${overflow}px`);
    await page.fitHeight();
    const file = join(args.out, shot.name + ".png");
    writeFileSync(file, await page.screenshot());
    await page.close();
    console.log(`${problems.length ? "✗" : "✓"} ${file}`);
    for (const p of problems) console.log("    " + p);
    failed ||= problems.length > 0;
  }
  cdp.close();
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
