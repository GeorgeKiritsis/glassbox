import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const USAGE = `usage: node scripts/capture.mjs page.html --shot name:width[:hash] [--shot ...] [--out dir] [--scale 2] [--wait 900]

  --shot desktop:1280                       the page as it loads (the idle tour is running)
  --shot step:1280:step=40&phase=4          paused at step 40, phase 4
  --shot phone-light:390:step=40&theme=light

Writes <out>/<name>.png and prints console errors, page errors and horizontal overflow.
Exits 1 if any shot has one. Set CHROME_PATH to use another Chrome or Chromium.`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const fixed = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  ];
  for (const p of fixed) if (existsSync(p)) return p;
  const caches = [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")];
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      for (const sub of ["chrome-mac-arm64", "chrome-mac", "chrome-mac-x64"]) {
        for (const app of ["Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "Chromium.app/Contents/MacOS/Chromium"]) {
          const p = join(cache, dir, sub, app);
          if (existsSync(p)) return p;
        }
      }
      const linux = join(cache, dir, "chrome-linux", "chrome");
      if (existsSync(linux)) return linux;
    }
  }
  return null;
}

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

function launch(chrome) {
  const profile = mkdtempSync(join(tmpdir(), "glassbox-chrome-"));
  const proc = spawn(chrome, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  return new Promise((ok, fail) => {
    let err = "";
    const timer = setTimeout(() => fail(new Error("Chrome did not start:\n" + err)), 15000);
    proc.stderr.on("data", (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        ok({ proc, ws: m[1], profile });
      }
    });
    proc.on("exit", () => fail(new Error("Chrome exited:\n" + err)));
  });
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(msg.error.message));
      else ok(msg.result);
    } else for (const l of listeners) l(msg);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      pending.set(++id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return new Promise((ok) => ws.addEventListener("open", () => ok({ send, on: (l) => listeners.add(l), close: () => ws.close() })));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shoot(cdp, url, shot, args) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const problems = [];
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") problems.push("page error: " + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") problems.push("console error: " + msg.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await s("Runtime.enable");
  await s("Page.enable");
  const mobile = shot.width < 600;
  await s("Emulation.setDeviceMetricsOverride", { width: shot.width, height: 900, deviceScaleFactor: args.scale, mobile });
  await s("Page.navigate", { url: url + (shot.hash ? "#" + shot.hash : "") });
  const evalJs = async (expression) => (await s("Runtime.evaluate", { expression, returnByValue: true })).result.value;
  for (let t = 0; t < 100 && !(await evalJs("document.body && document.body.dataset.ready === '1'")); t++) await sleep(50);
  if (!(await evalJs("document.body && document.body.dataset.ready === '1'"))) problems.push("page never set body[data-ready]");
  await sleep(args.wait);
  const overflow = await evalJs("document.documentElement.scrollWidth - window.innerWidth");
  if (overflow > 0) problems.push(`horizontal overflow: ${overflow}px`);
  const height = await evalJs("Math.ceil(document.documentElement.scrollHeight)");
  await s("Emulation.setDeviceMetricsOverride", { width: shot.width, height, deviceScaleFactor: args.scale, mobile });
  await sleep(150);
  const { data } = await s("Page.captureScreenshot", { format: "png" });
  const file = join(args.out, shot.name + ".png");
  writeFileSync(file, Buffer.from(data, "base64"));
  await cdp.send("Target.closeTarget", { targetId });
  return { file, problems };
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.page || !args.shots.length) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}
const chrome = findChrome();
if (!chrome) {
  console.error("No Chrome or Chromium found. Install one, or set CHROME_PATH.");
  process.exit(2);
}
mkdirSync(resolve(args.out), { recursive: true });
const url = pathToFileURL(resolve(args.page)).href;
const { proc, ws, profile } = await launch(chrome);
let failed = false;
try {
  const cdp = await connect(ws);
  for (const shot of args.shots) {
    const { file, problems } = await shoot(cdp, url, shot, args);
    console.log(`${problems.length ? "✗" : "✓"} ${file}`);
    for (const p of problems) console.log("    " + p);
    failed ||= problems.length > 0;
  }
  cdp.close();
} finally {
  proc.kill();
  await sleep(200);
  rmSync(profile, { recursive: true, force: true });
}
mkdirSync(dirname(resolve(args.out)), { recursive: true });
process.exit(failed ? 1 : 0);
