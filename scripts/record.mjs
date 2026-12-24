import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { findChrome, launch, connect, openPage, sleep } from "./cdp.mjs";

const USAGE = `usage: node scripts/record.mjs page.html --out name [--width 1280] [--seconds 12] [--hash 'theme=light'] [--scale 1.5] [--gif-width 960] [--card]

Plays the page in headless Chrome for --seconds and records it with ffmpeg (always with
reduced motion off, whatever the system says):
writes <name>.mp4 and <name>.gif. The idle tour plays unless the hash pauses it; add play=1 to the hash to play from a given
step, rate=1.5 to set the phases per second, scenario=name to press one of the figure's switches.
--card crops to the figure card. Needs ffmpeg on PATH.`;

const args = { width: 1280, seconds: 12, hash: "", scale: 1.5, gifWidth: 960, card: false, out: null, page: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--out") args.out = argv[++i];
  else if (a === "--width") args.width = Number(argv[++i]);
  else if (a === "--seconds") args.seconds = Number(argv[++i]);
  else if (a === "--hash") args.hash = argv[++i];
  else if (a === "--scale") args.scale = Number(argv[++i]);
  else if (a === "--gif-width") args.gifWidth = Number(argv[++i]);
  else if (a === "--card") args.card = true;
  else if (a === "-h" || a === "--help") args.help = true;
  else args.page = a;
}
if (args.help || !args.page || !args.out) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}
if (spawnSync("ffmpeg", ["-version"]).status !== 0) {
  console.error("ffmpeg not found on PATH.");
  process.exit(2);
}
const chrome = findChrome();
if (!chrome) {
  console.error("No Chrome or Chromium found. Install one, or set CHROME_PATH.");
  process.exit(2);
}

const frames = mkdtempSync(join(tmpdir(), "glassbox-rec-"));
const url = pathToFileURL(resolve(args.page)).href + (args.hash ? "#" + args.hash : "");
const browser = await launch(chrome);
const shots = [];
try {
  const cdp = await connect(browser.ws);
  const page = await openPage(cdp, url, { width: args.width, scale: args.scale, motion: "no-preference" });
  const h = await page.fitHeight();
  const clip = args.card
    ? await page.evaluate("(() => { const r = document.querySelector('.sw-card').getBoundingClientRect(); return { x: Math.floor(r.left) - 1, y: Math.floor(r.top) - 1, width: Math.ceil(r.width) + 2, height: Math.ceil(r.height) + 2 }; })()")
    : { x: 0, y: 0, width: args.width, height: h };
  const start = Date.now();
  while (Date.now() - start < args.seconds * 1000) {
    const t = Date.now() - start;
    const png = await page.screenshot({ ...clip, scale: args.scale });
    const file = join(frames, `f${String(shots.length).padStart(5, "0")}.png`);
    writeFileSync(file, png);
    shots.push({ file, t });
    await sleep(15);
  }
  await page.close();
  cdp.close();
} finally {
  await browser.close();
}

const list = shots.map((s, k) => {
  const next = k + 1 < shots.length ? shots[k + 1].t : s.t + 40;
  return `file '${s.file}'\nduration ${((next - s.t) / 1000).toFixed(3)}`;
});
const concat = join(frames, "frames.txt");
writeFileSync(concat, list.join("\n") + `\nfile '${shots.at(-1).file}'\n`);
mkdirSync(resolve(args.out, ".."), { recursive: true });
const ff = (a) => {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: "inherit" });
  if (r.status !== 0) process.exit(1);
};
ff(["-f", "concat", "-safe", "0", "-i", concat, "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out + ".mp4"]);
ff(["-i", args.out + ".mp4", "-vf", `fps=15,scale=${args.gifWidth}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, args.out + ".gif"]);
rmSync(frames, { recursive: true, force: true });
console.log(`recorded ${shots.length} frames in ${args.seconds}s (${(shots.length / args.seconds).toFixed(1)} fps) → ${args.out}.mp4, ${args.out}.gif`);
