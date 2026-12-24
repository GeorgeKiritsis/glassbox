import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { findChrome, launch, connect, openPage, decodePng, sleep } from "./cdp.mjs";

const USAGE = `usage: node scripts/check-ui.mjs page.html [--out shots] [--widths 1280,390] [--themes light,dark] [--steps 0,1,2]

Steps through the figure (every phase of the first steps, at least 18 frames, a middle and the last step, and one
frame at a fast speed) in each theme and width, and checks every frame for:
(Buttons marked data-scenario="name" are clicked in turn, and a shorter run is checked for each.)

  overlap    text on text, text cut by a line or a path, text half on a shape (slanted faces included)
  hidden     text covered by a solid shape drawn after it
  clipped    text outside its SVG or its panel
  font       text rendered smaller than 11 px (10 px on phones)
  contrast   text against what is actually behind it, below 4.5:1 (3:1 for large text)
  wrap       an element marked data-nowrap breaks onto a second line
  target     a control smaller than 28 px on a phone
  truth      render.facts(state) disagrees with the text on the page
  errors     console errors, page errors, horizontal overflow

Writes <out>/contact-<width>-<theme>.png: every frame, with problems boxed in red.
Exits 1 if any frame has a problem, 2 if no browser was found (the checks did not run).`;

function parseArgs(argv) {
  const args = { out: "shots", widths: [1280, 390], themes: ["light", "dark"], steps: null, page: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") args.out = argv[++i];
    else if (a === "--widths") args.widths = argv[++i].split(",").map(Number);
    else if (a === "--themes") args.themes = argv[++i].split(",");
    else if (a === "--steps") args.steps = argv[++i].split(",").map(Number);
    else if (a === "-h" || a === "--help") args.help = true;
    else args.page = a;
  }
  return args;
}

function measure({ minFont, phone }) {
  const problems = [];
  const texts = [];
  const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  const label = (el, s) => {
    const cls = typeof el.className === "string" ? el.className : el.className.baseVal;
    return `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${cls ? "." + cls.trim().split(/\s+/).join(".") : ""}${s ? ` "${s.slice(0, 28)}"` : ""}`;
  };
  const opacity = (el) => {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return 0;
      o *= Number(cs.opacity);
    }
    return o;
  };
  const scrolledAway = (el, r) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll|hidden)/.test(cs.overflowX + cs.overflowY)) {
        const c = n.getBoundingClientRect();
        if (r.y + r.h <= c.top + 1 || r.y >= c.bottom - 1 || r.x + r.w <= c.left + 1 || r.x >= c.right - 1) return true;
      }
    }
    return false;
  };
  const shrink = (r, d) => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d });
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const inside = (a, b, d = 1) => a.x >= b.x - d && a.y >= b.y - d && a.x + a.w <= b.x + b.w + d && a.y + a.h <= b.y + b.h + d;
  const toScreen = (svgEl, x, y) => {
    const m = svgEl.getScreenCTM();
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  };
  const segHitsRect = (p, q, r) => {
    const n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.5));
    for (let k = 0; k <= n; k++) {
      const x = p[0] + ((q[0] - p[0]) * k) / n;
      const y = p[1] + ((q[1] - p[1]) * k) / n;
      if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
    }
    return false;
  };

  for (const t of document.querySelectorAll("svg text")) {
    const s = t.textContent.trim();
    const o = opacity(t);
    if (!s || o < 0.05) continue;
    const r = t.getBoundingClientRect();
    if (!r.width) continue;
    const cs = getComputedStyle(t);
    const m = t.getScreenCTM();
    const fs = parseFloat(cs.fontSize) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    const bb = t.getBBox();
    const at = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
    const tilted = Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01;
    const quad = tilted ? [at(bb.x, bb.y), at(bb.x + bb.width, bb.y), at(bb.x + bb.width, bb.y + bb.height), at(bb.x, bb.y + bb.height)] : null;
    texts.push({ el: t, svg: t.ownerSVGElement, s, r: box(r), quad, fs, o, color: cs.fill, bold: Number(cs.fontWeight) >= 600 });
  }
  const walker = document.createTreeWalker(document.querySelector("main") || document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    const s = n.textContent.trim();
    if (!s || el.closest("svg") || el.closest("script,style")) continue;
    const o = opacity(el);
    if (o < 0.05) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!r.width) continue;
    if (scrolledAway(el, box(r))) continue;
    const cs = getComputedStyle(el);
    texts.push({ el, svg: null, s, r: box(r), fs: parseFloat(cs.fontSize), o, color: cs.color, bold: Number(cs.fontWeight) >= 600 });
  }

  const apart = (p, q) => [p, q].some((quad) => [0, 1].some((k) => {
    const n = [quad[k][1] - quad[k + 1][1], quad[k + 1][0] - quad[k][0]];
    const span = (pts) => pts.map(([x, y]) => x * n[0] + y * n[1]);
    const [a, b] = [span(p), span(q)];
    return Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a);
  }));

  const svgs = [...document.querySelectorAll("svg")];
  for (const svg of svgs) {
    const mine = texts.filter((t) => t.svg === svg);
    for (let i = 0; i < mine.length; i++) {
      for (let j = i + 1; j < mine.length; j++) {
        if (hit(shrink(mine[i].r, 1.5), shrink(mine[j].r, 1.5)) && !(mine[i].quad && mine[j].quad && apart(mine[i].quad, mine[j].quad))) {
          problems.push({ kind: "overlap", msg: `${label(mine[i].el, mine[i].s)} overlaps ${label(mine[j].el, mine[j].s)}`, rects: [mine[i].r, mine[j].r] });
        }
      }
    }
    const shapes = [...svg.querySelectorAll("circle,ellipse,rect,polygon")].filter((sh) => {
      const cs = getComputedStyle(sh);
      return cs.fill !== "none" && Number(cs.fillOpacity) * opacity(sh) > 0.3;
    });
    const strokes = [...svg.querySelectorAll("line,polyline,path")].filter((ln) => {
      const cs = getComputedStyle(ln);
      return cs.stroke !== "none" && parseFloat(cs.strokeWidth) > 0 && Number(cs.strokeOpacity) * opacity(ln) > 0.25;
    });
    const tag = (el) => el.closest("[data-on]")?.dataset.on;
    for (const t of mine) {
      const on = tag(t.el);
      const tr = shrink(t.r, 1);
      const quad = t.quad || [[tr.x, tr.y], [tr.x + tr.w, tr.y], [tr.x + tr.w, tr.y + tr.h], [tr.x, tr.y + tr.h]];
      const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      const mid = mix(mix(quad[0], quad[2], 0.5), mix(quad[1], quad[3], 0.5), 0.5);
      const core = quad.map((p) => mix(p, mid, 0.14));
      const inQuad = ([x, y]) => {
        const side = core.map((p, k) => (core[(k + 1) % 4][0] - p[0]) * (y - p[1]) - (core[(k + 1) % 4][1] - p[1]) * (x - p[0]));
        return side.every((v) => v > 0) || side.every((v) => v < 0);
      };
      const crosses = (p, q) => {
        if (!t.quad) return segHitsRect(p, q, tr);
        const n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.5));
        return Array.from({ length: n + 1 }, (_, k) => mix(p, q, k / n)).some(inQuad);
      };
      const inFill = (sh, [x, y]) => sh.isPointInFill(new DOMPoint(x, y).matrixTransform(sh.getScreenCTM().inverse()));
      const slanted = (sh) => sh.tagName === "polygon" || sh.tagName === "ellipse" || t.quad;
      const corners = [0.12, 0.88].flatMap((u) => [0.2, 0.8].map((v) => mix(mix(quad[0], quad[1], u), mix(quad[3], quad[2], u), v)));
      const touches = (sh) => {
        if (!hit(tr, box(sh.getBoundingClientRect()))) return false;
        if (!slanted(sh)) return true;
        for (let u = 0.1; u < 1; u += 0.1) for (const v of [0.25, 0.5, 0.75]) if (inFill(sh, mix(mix(quad[0], quad[1], u), mix(quad[3], quad[2], u), v))) return true;
        return false;
      };
      const holds = (sh) => {
        if (slanted(sh)) return corners.every((c) => inFill(sh, c));
        const sr = box(sh.getBoundingClientRect());
        if (sh.tagName !== "circle") return inside(tr, sr);
        const cx = sr.x + sr.w / 2;
        const cy = sr.y + sr.h / 2;
        return [[tr.x, tr.y], [tr.x + tr.w, tr.y], [tr.x, tr.y + tr.h], [tr.x + tr.w, tr.y + tr.h]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= sr.w / 2 + 0.5);
      };
      const solid = (sh) => Number(getComputedStyle(sh).fillOpacity) * opacity(sh) >= 0.9;
      const after = (sh) => Boolean(t.el.compareDocumentPosition(sh) & Node.DOCUMENT_POSITION_FOLLOWING);
      const plates = shapes.filter((sh) => solid(sh) && !after(sh) && holds(sh));
      const under = (n) => plates.some((pl) => pl !== n && pl.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING);
      for (const sh of shapes) {
        if ((on && (sh.id === on || tag(sh) === on)) || under(sh)) continue;
        const sr = box(sh.getBoundingClientRect());
        if (!touches(sh)) continue;
        if (after(sh) && solid(sh)) {
          problems.push({ kind: "hidden", msg: `${label(t.el, t.s)} is covered by ${label(sh)}`, rects: [t.r] });
          continue;
        }
        if (holds(sh)) continue;
        problems.push({ kind: "overlap", msg: `${label(t.el, t.s)} sits half on ${label(sh)}`, rects: [t.r, sr] });
      }
      for (const ln of strokes) {
        if ((on && (ln.id === on || tag(ln) === on)) || under(ln)) continue;
        let cut = false;
        if (ln.tagName === "line") {
          const p = toScreen(ln, ln.x1.baseVal.value, ln.y1.baseVal.value);
          const q = toScreen(ln, ln.x2.baseVal.value, ln.y2.baseVal.value);
          cut = crosses(p, q);
        } else if (typeof ln.getTotalLength === "function") {
          if (!hit(tr, box(ln.getBoundingClientRect()))) continue;
          const len = ln.getTotalLength();
          const n = Math.min(3000, Math.ceil(len / 1.5));
          let prev = null;
          for (let k = 0; k <= n && !cut; k++) {
            const pt = ln.getPointAtLength((len * k) / n);
            const sp = toScreen(ln, pt.x, pt.y);
            if (prev && Math.hypot(sp[0] - prev[0], sp[1] - prev[1]) < 6) cut = crosses(prev, sp);
            else cut = crosses(sp, sp);
            prev = sp;
          }
        }
        if (cut) problems.push({ kind: "overlap", msg: `${label(t.el, t.s)} is crossed by ${label(ln)}`, rects: [t.r] });
      }
    }
  }

  for (const t of texts) {
    const holders = [t.svg, t.el.closest(".panel"), t.el.closest(".sw-card")].filter(Boolean);
    for (const h of holders) {
      if (!inside(t.r, box(h.getBoundingClientRect()), 1)) {
        problems.push({ kind: "clipped", msg: `${label(t.el, t.s)} spills out of ${label(h)}`, rects: [t.r] });
        break;
      }
    }
    if (t.fs < minFont - 0.05) problems.push({ kind: "font", msg: `${label(t.el, t.s)} renders at ${t.fs.toFixed(1)} px`, rects: [t.r] });
  }

  for (const el of document.querySelectorAll("[data-nowrap]")) {
    if (opacity(el) < 0.05 || !el.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 3)));
    if (tops.size > 1) problems.push({ kind: "wrap", msg: `${label(el, el.textContent.trim())} wraps onto ${tops.size} lines`, rects: [box(el.getBoundingClientRect())] });
  }

  if (phone) {
    for (const el of document.querySelectorAll("button, input, a[href], [role=button]")) {
      if (opacity(el) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 28) problems.push({ kind: "target", msg: `${label(el, el.getAttribute("aria-label") || el.textContent.trim())} is ${Math.round(r.width)}×${Math.round(r.height)} px`, rects: [box(r)] });
    }
  }

  for (const msg of window.__sw?.check?.() || []) problems.push({ kind: "truth", msg, rects: [] });

  const overflow = document.documentElement.scrollWidth - window.innerWidth;
  if (overflow > 0) problems.push({ kind: "overflow", msg: `page is ${overflow}px wider than the window`, rects: [] });

  return {
    problems,
    texts: texts.map((t) => ({ label: label(t.el, t.s), r: t.r, color: t.color, o: t.o, fs: t.fs, bold: t.bold })),
  };
}

function parseColor(c) {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 };
}

const lum = ([r, g, b]) => {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

function contrastProblems(img, texts) {
  const out = [];
  for (const t of texts) {
    const c = parseColor(t.color);
    if (!c) continue;
    const x0 = Math.max(0, Math.floor(t.r.x));
    const y0 = Math.max(0, Math.floor(t.r.y));
    const x1 = Math.min(img.width, Math.ceil(t.r.x + t.r.w));
    const y1 = Math.min(img.height, Math.ceil(t.r.y + t.r.h));
    const bins = new Map();
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * img.width + x) * 4;
        const px = [img.data[o], img.data[o + 1], img.data[o + 2]];
        if (Math.hypot(px[0] - c.rgb[0], px[1] - c.rgb[1], px[2] - c.rgb[2]) < 60) continue;
        const key = (px[0] >> 3) * 1024 + (px[1] >> 3) * 32 + (px[2] >> 3);
        const b = bins.get(key) || { n: 0, s: [0, 0, 0] };
        b.n++;
        b.s[0] += px[0];
        b.s[1] += px[1];
        b.s[2] += px[2];
        bins.set(key, b);
      }
    }
    let best = null;
    for (const b of bins.values()) if (!best || b.n > best.n) best = b;
    if (!best) continue;
    const bg = best.s.map((v) => v / best.n);
    const a = c.a * t.o;
    const fg = c.rgb.map((v, i) => v * a + bg[i] * (1 - a));
    const need = t.fs >= 24 || (t.fs >= 18.66 && t.bold) ? 3 : 4.5;
    const got = ratio(fg, bg);
    if (got < need) out.push({ kind: "contrast", msg: `${t.label} has contrast ${got.toFixed(2)}:1 (needs ${need}:1)`, rects: [t.r] });
  }
  return out;
}

const OVERLAY = `(rects) => {
  document.getElementById('__ui_marks')?.remove();
  const g = document.createElement('div');
  g.id = '__ui_marks';
  g.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:99999';
  for (const r of rects) {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;outline:2px solid #ff1f3d;outline-offset:1px;background:rgba(255,31,61,.12)';
    Object.assign(d.style, { left: r.x + scrollX + 'px', top: r.y + scrollY + 'px', width: r.w + 'px', height: r.h + 'px' });
    g.appendChild(d);
  }
  document.body.appendChild(g);
}`;

function contactSheet(frames, cols) {
  const cells = frames
    .map((f) => `<figure><img src="data:image/png;base64,${f.png.toString("base64")}"><figcaption class="${f.problems.length ? "bad" : ""}">${f.name}${f.problems.length ? ` · ${f.problems.length} problem${f.problems.length > 1 ? "s" : ""}` : ""}</figcaption></figure>`)
    .join("");
  return `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:16px;background:#e8e6e0;font:12px ui-monospace,Menlo,monospace}
main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:12px;align-items:start}
figure{margin:0;background:#fff;padding:6px;border-radius:6px}
img{width:100%;display:block}
figcaption{padding-top:4px;color:#333}.bad{color:#d0021b;font-weight:700}
</style><main>${cells}</main>`;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.page) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}
const chrome = findChrome();
if (!chrome) {
  console.log("UI checks did not run: no Chrome or Chromium found. Install one or set CHROME_PATH.");
  console.log("Tell the user the figure's layout, contrast and text were not checked in a browser.");
  process.exit(2);
}

mkdirSync(resolve(args.out), { recursive: true });
const url = pathToFileURL(resolve(args.page)).href;
const browser = await launch(chrome);
let total = 0;
try {
  const cdp = await connect(browser.ws);
  for (const width of args.widths) {
    for (const theme of args.themes) {
      const phone = width < 600;
      const page = await openPage(cdp, `${url}#step=0&phase=0&theme=${theme}`, { width });
      await page.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.appendChild(s); })()`);
      if (!(await page.evaluate("Boolean(window.__sw && window.__sw.info)"))) {
        console.log("✗ the page has no window.__sw.info(); build it with kit/player.mjs");
        process.exit(1);
      }
      const scenarios = await page.evaluate(`[...document.querySelectorAll("[data-scenario]")].map((b) => b.dataset.scenario)`);
      const done = [];
      for (const [si, scenario] of (scenarios.length ? scenarios : [null]).entries()) {
        if (scenario !== null && si > 0) {
          await page.evaluate(`document.querySelector('[data-scenario="${scenario}"]').click()`);
          await sleep(50);
        }
        const { steps, phases, speeds } = await page.evaluate("window.__sw.info()");
        const lead = Math.max(3, Math.ceil(18 / phases));
        const firstSteps = (args.steps || Array.from({ length: si ? Math.max(1, Math.ceil(6 / phases)) : lead }, (_, k) => k)).filter((s) => s < steps);
        const frames = [];
        for (const s of firstSteps) for (let p = 0; p < phases; p++) frames.push({ step: s, phase: p, speed: 0 });
        const mid = Math.floor(steps / 2);
        frames.push({ step: mid, phase: phases - 1, speed: 0 }, { step: steps - 1, phase: phases - 1, speed: 0 });
        if (speeds > 1 && !si) frames.push({ step: mid, phase: phases - 1, speed: 1 });
        await page.fitHeight();
        for (const f of frames) {
          await page.evaluate(`window.__sw.speed(${f.speed}); window.__sw.seek(${f.step}, ${f.phase})`);
          await page.fitHeight();
          await sleep(30);
          const m = await page.evaluate(`(${measure})(${JSON.stringify({ minFont: phone ? 10 : 11, phone })})`);
          const shot = decodePng(await page.screenshot());
          const problems = [...m.problems, ...contrastProblems(shot, m.texts)];
          const name = `${scenario !== null && scenarios.length > 1 ? scenario + " · " : ""}step ${f.step + 1}${f.speed ? " fast" : ` phase ${f.phase + 1}`}`;
          await page.evaluate(`(${OVERLAY})(${JSON.stringify(problems.flatMap((p) => p.rects))})`);
          const card = await page.evaluate("(() => { const r = document.querySelector('main').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()");
          const png = await page.screenshot({ ...card, scale: (phone ? 220 : 480) / card.width });
          await page.evaluate("document.getElementById('__ui_marks')?.remove()");
          done.push({ name, problems, png });
        }
      }
      const tabNames = await page.evaluate(`[...document.querySelectorAll('.sw-tabs [role="tab"]')].map((t) => t.dataset.tab).filter((t) => t !== "animation")`);
      for (const tab of tabNames) {
        await page.evaluate(`document.querySelector('.sw-tabs [data-tab="${tab}"]').click()`);
        await page.fitHeight();
        await sleep(30);
        const m = await page.evaluate(`(${measure})(${JSON.stringify({ minFont: phone ? 10 : 11, phone })})`);
        const shot = decodePng(await page.screenshot());
        const problems = [...m.problems, ...contrastProblems(shot, m.texts)];
        await page.evaluate(`(${OVERLAY})(${JSON.stringify(problems.flatMap((p) => p.rects))})`);
        const card = await page.evaluate("(() => { const r = document.querySelector('main').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()");
        const png = await page.screenshot({ ...card, scale: (phone ? 220 : 480) / card.width });
        await page.evaluate("document.getElementById('__ui_marks')?.remove()");
        done.push({ name: `${tab} tab`, problems, png });
      }
      const errs = page.errors.map((msg) => ({ kind: "errors", msg, rects: [] }));
      if (errs.length) done[0].problems.push(...errs);
      await page.close();

      const sheet = await openPage(cdp, "about:blank", { width: phone ? 1400 : 1600, ready: false });
      await sheet.evaluate(`document.open(); document.write(${JSON.stringify(contactSheet(done, phone ? 6 : 3))}); document.close(); document.body.dataset.ready = '1'`);
      await sleep(300);
      await sheet.fitHeight();
      const file = join(args.out, `contact-${width}-${theme}.png`);
      writeFileSync(file, await sheet.screenshot());
      await sheet.close();

      const count = done.reduce((n, f) => n + f.problems.length, 0);
      total += count;
      console.log(`${count ? "✗" : "✓"} ${width}px ${theme}: ${done.length} frames, ${count} problem${count === 1 ? "" : "s"} → ${file}`);
      const groups = new Map();
      for (const f of done) for (const p of f.problems) {
        const key = p.kind + " " + p.msg.replace(/"[^"]*"/g, '"…"').replace(/[−-]?\d+(\.\d+)?/g, "#");
        if (!groups.has(key)) groups.set(key, { kind: p.kind, example: p.msg, n: 0, frames: new Set() });
        const g = groups.get(key);
        g.n++;
        g.frames.add(f.name);
      }
      for (const g of groups.values()) {
        const frames = [...g.frames];
        const where = frames.length > 3 ? `${frames.slice(0, 3).join(", ")} +${frames.length - 3} frames` : frames.join(", ");
        console.log(`    ${g.kind.padEnd(8)} ${g.example}${g.n > 1 ? `  (×${g.n})` : ""}  [${where}]`);
      }
    }
  }
  cdp.close();
} finally {
  await browser.close();
}
console.log(total ? `ui: ${total} problems` : "ui: 0 problems");
process.exit(total ? 1 : 0);
