import { readFileSync } from "node:fs";

export const THEME_CSS = `
:root {
  --bg: #f4f2ec; --card: #fbfaf6; --ink: #1d1c19; --muted: #5f5b53; --faint: #b9b4a8;
  --line: #dcd8cd; --grid: #ebe8df; --pos: #d9692b; --neg: #2f6fd0; --mid: #e9e5da;
  --accent: #0f9d77; --code: #f1eee6; --hl: #fff3c7;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #121315; --card: #1a1b1e; --ink: #ecebe6; --muted: #aaa79f; --faint: #5b5953;
    --line: #2d2e32; --grid: #232428; --pos: #f08a4b; --neg: #5b95ea; --mid: #2a2b2f;
    --accent: #3cc79b; --code: #202125; --hl: #3a3420;
    color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #121315; --card: #1a1b1e; --ink: #ecebe6; --muted: #aaa79f; --faint: #5b5953;
  --line: #2d2e32; --grid: #232428; --pos: #f08a4b; --neg: #5b95ea; --mid: #2a2b2f;
  --accent: #3cc79b; --code: #202125; --hl: #3a3420;
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--ink); }
body {
  font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  padding: 40px 16px 56px; overflow-x: hidden;
}
.sw-wrap { max-width: 1080px; margin: 0 auto; }
.sw-card {
  background: var(--card); border: 1px solid var(--line); border-radius: 14px;
  padding: 18px 22px 14px; position: relative;
}
.sw-head, .sw-foot { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
.sw-head { margin-bottom: 14px; align-items: center; }
.sw-tabs { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 9px; margin-right: auto; margin-left: 10px; }
.sw-tabs [role="tab"] { font: 600 12.5px/1 ui-sans-serif, system-ui, -apple-system, sans-serif; color: var(--muted); background: transparent; border: 0; border-radius: 6px; height: 28px; padding: 0 12px; cursor: pointer; }
.sw-tabs [role="tab"][aria-selected="true"] { background: var(--ink); color: var(--card); }
.sw-tabs [role="tab"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.sw-doc { max-width: 74ch; padding: 6px 4px 10px; font-size: 15px; line-height: 1.6; }
.sw-doc p { margin: 0 0 12px; }
.sw-doc code { font: 13.5px ui-monospace, "SF Mono", Menlo, monospace; }
.sw-checks { margin: 0 0 14px; padding: 0; list-style: none; font: 13.5px/1.5 ui-monospace, "SF Mono", Menlo, monospace; }
.sw-checks li { padding: 7px 0 7px 24px; border-bottom: 1px solid var(--line); position: relative; }
.sw-checks li::before { content: "✓"; position: absolute; left: 4px; color: var(--accent); font-weight: 700; }
.sw-muted { color: var(--muted); }
.sw-fig { font: 600 12px/1 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.sw-title { font-size: 15px; font-weight: 600; text-align: right; }
.sw-foot { margin-top: 12px; font-size: 12.5px; color: var(--muted); }
.sw-readout { font: 12.5px/1.4 ui-monospace, "SF Mono", Menlo, monospace; color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; }
.sw-hint kbd { font: 11px ui-monospace, Menlo, monospace; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; color: var(--ink); }
.sw-legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 12px 0 2px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
.sw-legend span { display: inline-flex; align-items: center; gap: 7px; }
.sw-legend i { display: inline-block; width: 18px; height: 4px; border-radius: 2px; }
.sw-caption { margin: 4px 4px 0; font-size: 13.5px; color: var(--muted); max-width: 78ch; }
.sw-controls { display: flex; align-items: center; gap: 10px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
.sw-controls button {
  font: 600 12px/1 ui-monospace, Menlo, monospace; color: var(--ink); background: transparent;
  border: 1px solid var(--line); border-radius: 7px; height: 30px; min-width: 30px; padding: 0 9px; cursor: pointer;
}
.sw-controls button:hover { border-color: var(--faint); }
.sw-controls button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
.sw-controls input[type=range] { flex: 1; min-width: 60px; accent-color: var(--accent); }
.sw-speeds { display: inline-flex; gap: 4px; }
.sw-theme { margin-left: 2px; }
.sw-controls input[type=range] { height: 28px; }
.sw-panel { border: 1px solid var(--line); border-radius: 10px; position: relative; min-width: 0; }
.sw-plabel { position: absolute; top: 9px; left: 12px; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); z-index: 1; }
.sw-say { margin: 0; padding: 10px 14px 12px; border-top: 1px solid var(--line); font-size: 14px; line-height: 1.5; min-height: 5.2em; }
.sw-what { color: var(--ink); }
.sw-why { display: block; margin-top: 3px; color: var(--muted); }
.sw-term { border-bottom: 1px dotted currentColor; cursor: help; position: relative; outline: none; }
.sw-term:hover::after, .sw-term:focus::after {
  content: attr(data-def); position: absolute; left: 0; top: calc(100% + 6px); width: max-content; max-width: min(280px, 70vw);
  background: var(--ink); color: var(--card); font-size: 12.5px; line-height: 1.4; padding: 7px 9px; border-radius: 7px; z-index: 10; white-space: normal;
}
.sw-changed { animation: sw-flash 1.4s ease-out; border-radius: 4px; }
@keyframes sw-flash { 0%, 35% { background: var(--hl); } 100% { background: transparent; } }
.sw-intro {
  position: absolute; left: 50%; top: 64px; transform: translateX(-50%); width: min(520px, calc(100% - 32px));
  background: var(--ink); color: var(--card); padding: 12px 16px; border-radius: 10px; font-size: 14px; line-height: 1.45;
  box-shadow: 0 10px 30px rgba(0, 0, 0, .18); z-index: 5; transition: opacity .4s, visibility .4s;
}
.sw-intro { animation: sw-intro-out .6s ease 5.5s forwards; }
@keyframes sw-intro-out { to { opacity: 0; visibility: hidden; } }
.sw-intro b { display: block; margin-bottom: 3px; }
.sw-touched .sw-intro { opacity: 0; visibility: hidden; pointer-events: none; }
.sw-callout-plate { fill: var(--card); stroke: var(--accent); stroke-width: 1.3; }
.sw-callout-text { font: 600 12.5px ui-monospace, "SF Mono", Menlo, monospace; fill: var(--ink); }
.ink-dark { fill: #1d1c19; } .ink-light { fill: #faf9f5; }
[data-nowrap] { white-space: nowrap; }
.sw-hint-touch { display: none; }
@media (hover: none), (max-width: 640px) { .sw-hint-keys { display: none; } .sw-hint-touch { display: inline; } }
@media (max-width: 640px) {
  body { padding: 16px 16px 40px; }
  .sw-card { padding: 14px 12px 12px; }
  .sw-head, .sw-foot { flex-direction: column; align-items: flex-start; gap: 4px; }
  .sw-title, .sw-readout { text-align: left; }
  .sw-head { align-items: flex-start; }
  .sw-tabs { margin-left: 0; order: 3; }
  .sw-controls { flex-wrap: wrap; gap: 6px; }
  .sw-controls button { padding: 0 7px; height: 32px; min-width: 32px; }
  .sw-controls input[type=range] { order: 9; flex-basis: 100%; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

export function inline(files) {
  return files
    .map((f) => readFileSync(f, "utf8"))
    .map((src) => src.replace(/^import[^;]+;\s*$/gm, "").replace(/^export (default )?/gm, ""))
    .join("\n");
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function controls(speeds) {
  return `<div class="sw-controls">
  <button data-act="play" aria-label="Play">▶</button>
  <button data-act="prev" aria-label="Previous phase">◀</button>
  <button data-act="next" aria-label="Next phase">▶︎|</button>
  <input data-act="scrub" type="range" min="0" max="0" value="0" aria-label="Training step">
  <span class="sw-speeds">${speeds.map((s, k) => `<button data-speed="${k}" aria-pressed="false">${esc(s.label)}</button>`).join("")}</span>
  <button class="sw-theme" data-act="theme" aria-label="Toggle theme">◐</button>
</div>`;
}

export function checked(check) {
  const lines = [];
  const log = console.log;
  console.log = (...a) => lines.push(a.join(" "));
  let ok = false;
  try {
    ok = check() === true;
  } finally {
    console.log = log;
  }
  const only = process.argv.includes("--check");
  if (only || !ok) {
    for (const l of lines) console.log(l);
    if (!ok && !only) console.log("not building the page: the check failed");
    process.exit(ok ? 0 : 1);
  }
  return lines.filter((l) => l !== "check passed");
}

const TAB_SCRIPT = `(() => {
  const tabs = [...document.querySelectorAll('.sw-tabs [role="tab"]')];
  const anim = document.getElementById("sw-tab-animation");
  const show = (name, focus) => {
    if (!anim.hidden && anim.offsetHeight) {
      for (const p of document.querySelectorAll(".sw-doc")) p.style.minHeight = anim.offsetHeight + "px";
    }
    for (const t of tabs) {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById("sw-tab-" + t.dataset.tab).hidden = !on;
      if (on && focus) t.focus();
    }
  };
  tabs.forEach((t, k) => {
    t.addEventListener("click", () => show(t.dataset.tab));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      show(tabs[(k + d + tabs.length) % tabs.length].dataset.tab, true);
    });
  });
  const want = new URLSearchParams(location.hash.slice(1)).get("tab");
  if (want && tabs.some((t) => t.dataset.tab === want)) show(want);
})();`;

export function page({ title, fig, heading, hint, hintTouch = "tap ▶ to play, ◀ ▶︎| to step, drag to scrub", intro, legend = [], caption = "", about = "", checks = [], body, css = "", script, speeds }) {
  const tabs = [["animation", "Animation"], ["about", "About"], ...(checks.length ? [["checks", "Checks"]] : [])];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${THEME_CSS}${css}</style>
</head>
<body>
<main class="sw-wrap">
<figure class="sw-card" style="margin:0">
  <div class="sw-head">
    <span class="sw-fig">${esc(fig)}</span>
    <span class="sw-tabs" role="tablist" aria-label="Views">${tabs.map(([k, label], i) => `<button role="tab" id="sw-tabbtn-${k}" data-tab="${k}" aria-controls="sw-tab-${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${label}</button>`).join("")}</span>
    <span class="sw-title">${esc(heading)}</span>
  </div>
  <div class="sw-tab" id="sw-tab-animation" role="tabpanel" aria-labelledby="sw-tabbtn-animation">
    ${intro ? `<div class="sw-intro" role="note"><b>${esc(intro.title)}</b>${esc(intro.text)}</div>` : ""}
    ${body}
    ${speeds ? controls(speeds) : ""}
    <div class="sw-foot"><span class="sw-hint"><span class="sw-hint-keys">${hint}</span><span class="sw-hint-touch">${esc(hintTouch)}</span></span><span class="sw-readout" id="readout"></span></div>
    <div class="sw-legend">${legend.map((l) => `<span><i style="background:${l.color}"></i>${esc(l.label)}</span>`).join("")}</div>
  </div>
  <div class="sw-tab sw-doc" id="sw-tab-about" role="tabpanel" aria-labelledby="sw-tabbtn-about" hidden>
    <p>${caption}</p>
    ${about}
  </div>
  ${checks.length ? `<div class="sw-tab sw-doc" id="sw-tab-checks" role="tabpanel" aria-labelledby="sw-tabbtn-checks" hidden>
    <p>Before this page was built, <code>build.mjs --check</code> tested the model that drives it. The build refuses to write the page if any of these fail.</p>
    <ul class="sw-checks">${checks.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
    <p class="sw-muted">Reproduce with <code>node build.mjs --check</code> next to this page's source.</p>
  </div>` : ""}
</figure>
</main>
<script>
${TAB_SCRIPT}
(() => {
${script}
})();
</script>
</body>
</html>
`;
}
