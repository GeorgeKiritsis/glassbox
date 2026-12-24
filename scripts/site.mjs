import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { THEME_CSS, ICONS } from "../kit/figure.mjs";
import { findChrome, launch, connect, openPage, sleep } from "./cdp.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] || join(root, "site"));
const REPO = "https://github.com/GeorgeKiritsis/glassbox";
const INSTALL = "npx skills add GeorgeKiritsis/glassbox -g -a claude-code";

const SECTIONS = [
  {
    title: "Algorithms",
    items: [
      { name: "dijkstra", title: "Dijkstra's algorithm", line: "Shortest paths on a weighted graph, one edge at a time. Click any node to start from it.", proof: "Bellman-Ford and a brute force over every simple path, from all 10 sources", shot: "step=8&phase=0&theme=light", prompt: "show how Dijkstra's algorithm finds shortest paths, step by step" },
      { name: "quicksort", title: "Quicksort", line: "Lomuto partition with the invariant live beside the bars, and an explicit stack.", proof: "Array.prototype.sort on 200 random arrays, with identical counts", shot: "step=9&phase=1&theme=light", prompt: "quicksort with Lomuto partition, show the invariant" },
      { name: "hash-table", title: "Hash table", line: "Linear probing: the hash arithmetic, collisions, probe chains and a tombstone.", proof: "an independent table on 200 random sequences of inserts, lookups and deletes", shot: "step=12&phase=1&theme=light", prompt: "a hash table with linear probing, including a delete" },
      { name: "edit-distance", title: "Edit distance", line: "The Levenshtein table filled cell by cell, then the traceback and the alignment.", proof: "a brute force on all 961 pairs of short words, and 300 random pairs", shot: "step=20&phase=1&theme=light", prompt: "edit distance between two words, fill the DP table and trace back" },
      { name: "min-heap", title: "Binary min-heap", line: "Inserts sift up, extract-min sifts down, in the tree and its array at once.", proof: "a separately written recursive heap and a sorted list on 300 random sequences", shot: "step=8&phase=0&theme=light", prompt: "show how a binary min-heap works: inserts, then extract-min, step by step" },
    ],
  },
  {
    title: "Machine learning",
    items: [
      { name: "backprop-mlp", title: "Backpropagation", line: "A 2-4-1 network learning XOR one sample at a time, with the error flowing back.", proof: "a gradient check against central differences, relative error 6e-10", shot: "step=0&phase=4&theme=light", prompt: "explain backpropagation in a tiny network learning XOR" },
      { name: "gradient-descent", title: "Gradient descent and momentum", line: "Two optimisers on one curved valley, with every vector drawn to scale.", proof: "a gradient check at 221 points, and convergence to the known minimum", shot: "step=6&phase=1&theme=light", prompt: "gradient descent vs momentum on the Rosenbrock function" },
      { name: "k-means", title: "k-means", line: "Lloyd's algorithm from a bad start: centroids travel and inertia never rises.", proof: "an independent loop, and inertia non-increasing across all 18 phases", shot: "step=3&phase=1&theme=light", prompt: "k-means clustering, show why inertia never goes up" },
      { name: "attention", title: "Self-attention", line: "Scaled dot-product attention, one query at a time, with and without ÷√d.", proof: "the matrix form softmax(QKᵀ/√d)·V to 1e-16", shot: "step=2&phase=2&theme=light", prompt: "scaled dot-product attention on a short sentence" },
      { name: "conv2d", title: "2D convolution", line: "A 3×3 filter slides over an image: products, sum, bias, ReLU, one output cell at a time.", proof: "independent implementations of the same layer, value by value", shot: "step=7&phase=1&theme=light", prompt: "explain what a 2D convolution does in a CNN, step by step" },
    ],
  },
  {
    title: "Computer architecture",
    items: [
      { name: "cache", title: "Set-associative cache", line: "Move one array and watch 75% hits turn into a miss on every access.", proof: "an independent simulator, hit by hit, for both memory layouts", shot: "step=4&phase=3&theme=light", prompt: "a 2-way set-associative cache running a loop over three arrays" },
      { name: "pipeline", title: "Five-stage pipeline", line: "A load-use stall and forwarding paths, with forwarding on or off.", proof: "an ISA-level interpreter, and the cycle counts the hazards predict", shot: "step=4&phase=1&theme=light", prompt: "a 5-stage RISC pipeline with a load-use hazard and forwarding" },
      { name: "tlb", title: "TLB and page table", line: "Virtual to physical addresses through a 4-entry TLB, including a page fault.", proof: "direct page-table translation of every access, and an independent LRU list", shot: "step=7&phase=2&theme=light", prompt: "virtual memory translation through a TLB with a page fault" },
      { name: "branch-predictor", title: "2-bit branch predictor", line: "Two nested loops train a table of counters. Switch to 1-bit and count the extra misses.", proof: "a separate version of the loop and the predictor, branch by branch", shot: "step=9&phase=3&theme=light", prompt: "how does a 2-bit branch predictor work?" },
    ],
  },
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `
html { scroll-behavior: smooth; }
#hero { scroll-margin-top: 16px; }
body { padding: 0 16px 64px; }
.typed { display: grid; }
.typed > span { grid-area: 1 / 1; }
.typed .ghost { visibility: hidden; }
.typed .caret { display: inline-block; width: .08em; height: .9em; margin-left: .04em; vertical-align: -.06em; background: var(--accent); animation: caret 1s steps(1) infinite; }
@keyframes caret { 50% { opacity: 0; } }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.js .reveal { opacity: 0; transform: translateY(18px); transition: opacity .6s ease, transform .6s cubic-bezier(.2, .7, .2, 1); transition-delay: var(--d, 0ms); }
.js .reveal.in { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  .js .reveal { transform: none; transition: opacity .5s ease; transition-delay: var(--d, 0ms); }
}
.wrap { max-width: 1120px; margin: 0 auto; }
header.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 22px 0; }
.brand { display: inline-flex; align-items: center; gap: 8px; font: 700 18px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: -.01em; color: var(--ink); text-decoration: none; }
.links { display: flex; align-items: center; gap: 16px; font-size: 14px; }
.links a { color: var(--ink); }
.hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 40px; align-items: center; padding: 40px 0 56px; }
.hero h1 { font-size: clamp(34px, 5vw, 54px); line-height: 1.05; letter-spacing: -.02em; margin: 0 0 18px; }
.hero p { font-size: 18px; color: var(--muted); margin: 0 0 22px; max-width: 46ch; }
.install { display: flex; align-items: center; gap: 8px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 8px 8px 8px 14px; max-width: 520px; }
.install code { flex: 1; font: 13.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; overflow-wrap: anywhere; }
.install button, .copy { font: 600 12.5px ui-sans-serif, system-ui, sans-serif; border: 1px solid var(--line); background: var(--ink); color: var(--card); border-radius: 7px; height: 32px; padding: 0 12px; cursor: pointer; flex: none; }
.then { font-size: 14px; color: var(--muted); margin-top: 12px; }
.then code { font: 13px ui-monospace, Menlo, monospace; color: var(--ink); }
.hero video, .hero img { width: 100%; border-radius: 14px; border: 1px solid var(--line); display: block; background: var(--card); }
.pillars { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin: 0 0 56px; }
.pillars div { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px; }
.pillars b { display: block; margin-bottom: 6px; }
.pillars span { color: var(--muted); font-size: 14.5px; }
h2 { font-size: 13px; font-family: ui-monospace, Menlo, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 40px 0 14px; }
.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
.card > a.shot { display: block; aspect-ratio: 16 / 10; overflow: hidden; border-bottom: 1px solid var(--line); background: var(--bg); }
.card > a.shot img { width: 100%; height: 100%; object-fit: cover; object-position: top left; display: block; transition: transform .35s ease; }
.card:hover > a.shot img { transform: scale(1.03); }
.card .body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
.card h3 { margin: 0; font-size: 16.5px; }
.card h3 a { color: var(--ink); text-decoration: none; }
.card p { margin: 0; color: var(--muted); font-size: 14px; }
.proof { font-size: 13px; color: var(--ink); display: flex; gap: 6px; align-items: flex-start; }
.proof svg { width: 16px; height: 16px; flex: none; color: var(--accent); margin-top: 1px; }
.prompt { margin-top: auto; display: flex; gap: 6px; align-items: center; background: var(--code); border-radius: 8px; padding: 6px 6px 6px 10px; }
.prompt code { flex: 1; font: 12px/1.4 ui-monospace, Menlo, monospace; color: var(--ink); }
.prompt .copy { height: 28px; padding: 0 9px; background: transparent; color: var(--ink); }
footer { margin-top: 64px; padding-top: 20px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
footer a { color: var(--ink); }
.sw-switch { position: relative; }
@media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 860px) {
  .hero { grid-template-columns: minmax(0, 1fr); padding-top: 16px; gap: 24px; }
  .pillars { grid-template-columns: minmax(0, 1fr); }
  .grid { grid-template-columns: minmax(0, 1fr); }
}
`;

function index(hero) {
  const cards = SECTIONS.map((sec) => `<h2>${esc(sec.title)}</h2><div class="grid">${sec.items
    .map((it, k) => `<article class="card reveal" style="--d:${k * 80}ms">
  <a class="shot" href="${it.name}.html" aria-label="Open ${esc(it.title)}"><img src="shots/${it.name}.jpg" alt="${esc(it.title)}: ${esc(it.line)}" loading="lazy"></a>
  <div class="body">
    <h3><a href="${it.name}.html">${esc(it.title)}</a></h3>
    <p>${esc(it.line)}</p>
    <div class="proof">${ICONS.checks}<span>Checked against ${esc(it.proof)}.</span></div>
    <div class="prompt"><code>/glassbox ${esc(it.prompt)}</code><button class="copy" data-copy="/glassbox ${esc(it.prompt)}">Copy</button></div>
  </div>
</article>`)
    .join("")}</div>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>glassbox</title>
<link rel="icon" href="glassbox.svg" type="image/svg+xml">
<meta name="description" content="A Claude Code skill that explains algorithms, machine learning and computer architecture by running them: step-through figures where every number comes from the real computation.">
<style>${THEME_CSS}${CSS}</style>
</head>
<body>
<div class="wrap">
<header class="top">
  <a class="brand" href="#hero"><img src="glassbox.svg" width="28" height="28" alt="">glassbox</a>
  <nav class="links"><a href="#gallery">Gallery</a><a href="${REPO}">GitHub</a><button class="sw-switch" id="theme" role="switch" aria-checked="false" aria-label="Dark mode"><span class="sw-knob"><span class="i-sun">${ICONS.sun}</span><span class="i-moon">${ICONS.moon}</span></span></button></nav>
</header>
<section class="hero" id="hero">
  <div>
    <h1><span class="sr">Explain CS by running it.</span><span class="typed" aria-hidden="true"><span class="ghost">Explain CS by running it.</span><span id="typed">Explain CS by running it.</span></span></h1>
    <p>A Claude Code skill that turns an algorithm, a model or a piece of hardware into a step-through figure. The real computation runs in the page, every phase is narrated with its real numbers, and the build proves the model is right before the page exists.</p>
    <div class="install"><code>${esc(INSTALL)}</code><button data-copy="${esc(INSTALL)}">Copy</button></div>
    <div class="then">Then in Claude Code: <code>/glassbox show how Dijkstra's algorithm works</code></div>
  </div>
  ${hero ? `<video src="hero.mp4" autoplay muted loop playsinline aria-label="The pipeline, cache and backpropagation figures playing"></video>` : `<img src="shots/backprop-mlp.jpg" alt="The backpropagation figure">`}
</section>
<section class="pillars">
  <div class="reveal"><b>Every number is real</b><span>Each figure is a pure function of a small, seeded model. Pause anywhere, step back, scrub to step 1,500: the picture, the pseudocode and the readout always agree.</span></div>
  <div class="reveal" style="--d:100ms"><b>Proved before it is drawn</b><span>Gradient checks, reference implementations, brute force, invariants. The build refuses to write the page if a check fails, and the page shows what passed.</span></div>
  <div class="reveal" style="--d:200ms"><b>Checked like a critic</b><span>Every phase, both themes, desktop and phone: overlapping labels, tiny text, low contrast and numbers that disagree with the model all fail the build.</span></div>
</section>
<main id="gallery">${cards}</main>
<footer><span>MIT licensed. Open source on <a href="${REPO}">GitHub</a>.</span><span>Made by <a href="https://github.com/GeorgeKiritsis">George Kiritsis</a>.</span></footer>
</div>
<script>
for (const b of document.querySelectorAll("[data-copy]")) {
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = "Select it"; }
    setTimeout(() => (b.textContent = "Copy"), 1600);
  });
}
const sw = document.getElementById("theme");
const dark = () => getComputedStyle(document.documentElement).colorScheme.includes("dark");
const sync = () => sw.setAttribute("aria-checked", String(dark()));
sw.addEventListener("click", () => { document.documentElement.dataset.theme = dark() ? "light" : "dark"; sync(); });
sync();
const video = document.querySelector(".hero video");
if (video) {
  video.muted = true;
  const play = () => video.play().catch(() => {});
  play();
  video.addEventListener("canplay", play, { once: true });
  document.addEventListener("visibilitychange", () => !document.hidden && play());
}
const typed = document.getElementById("typed");
const line = typed.textContent;
function type() {
  let n = 0;
  const caret = () => Object.assign(document.createElement("span"), { className: "caret" });
  typed.replaceChildren(caret());
  const tick = () => {
    n++;
    typed.replaceChildren(line.slice(0, n), caret());
    if (n < line.length) setTimeout(tick, line[n - 1] === " " ? 40 : 55 + Math.random() * 45);
  };
  setTimeout(tick, 250);
}
type();
setInterval(type, 15000);
document.documentElement.classList.add("js");
const reveals = document.querySelectorAll(".reveal");
if (!("IntersectionObserver" in window)) reveals.forEach((el) => el.classList.add("in"));
else {
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
  reveals.forEach((el) => seen.observe(el));
}
document.body.dataset.ready = "1";
</script>
</body>
</html>
`;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "shots"), { recursive: true });
const items = SECTIONS.flatMap((s) => s.items);
for (const it of items) copyFileSync(join(root, "examples", it.name, `${it.name}.html`), join(out, `${it.name}.html`));

const chrome = findChrome();
if (!chrome) {
  console.error("No Chrome or Chromium found for the thumbnails. Set CHROME_PATH.");
  process.exit(2);
}
const browser = await launch(chrome);
try {
  const cdp = await connect(browser.ws);
  for (const it of items) {
    const page = await openPage(cdp, pathToFileURL(join(out, `${it.name}.html`)).href + "#" + it.shot, { width: 1200 });
    await sleep(400);
    await page.fitHeight();
    const card = await page.evaluate("(() => { const r = document.querySelector('.sw-card').getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: Math.min(r.height, r.width * 0.625) }; })()");
    writeFileSync(join(out, "shots", `${it.name}.jpg`), await page.screenshot({ ...card, scale: 0.6 }, "jpeg"));
    if (page.errors.length) console.log(`  ${it.name}: ${page.errors.join("; ")}`);
    await page.close();
  }
  cdp.close();
} finally {
  await browser.close();
}
const hero = join(root, ".github", "assets", "hero.mp4");
if (existsSync(hero)) copyFileSync(hero, join(out, "hero.mp4"));
copyFileSync(join(root, ".github", "assets", "glassbox.svg"), join(out, "glassbox.svg"));
writeFileSync(join(out, "index.html"), index(existsSync(hero)));
writeFileSync(join(out, ".nojekyll"), "");
console.log(`wrote ${out}: index.html, ${items.length} figures, ${items.length} thumbnails${existsSync(hero) ? ", hero.mp4" : ""}`);
