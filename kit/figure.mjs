import { readFileSync } from "node:fs";

export const THEME_CSS = `
:root {
  --bg: #f4f2ec; --card: #fbfaf6; --ink: #1d1c19; --muted: #5f5b53; --faint: #b9b4a8;
  --line: #dcd8cd; --grid: #ebe8df; --pos: #d9692b; --neg: #2f6fd0; --mid: #e9e5da;
  --accent: #0f9d77; --code: #f1eee6; --hl: #fff3c7; --c3: #8a55c9; --c4: #a77b0f;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #121315; --card: #1a1b1e; --ink: #ecebe6; --muted: #aaa79f; --faint: #5b5953;
    --line: #2d2e32; --grid: #232428; --pos: #f08a4b; --neg: #5b95ea; --mid: #2a2b2f;
    --accent: #3cc79b; --code: #202125; --hl: #3a3420; --c3: #b48ef0; --c4: #d8b04a;
    color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #121315; --card: #1a1b1e; --ink: #ecebe6; --muted: #aaa79f; --faint: #5b5953;
  --line: #2d2e32; --grid: #232428; --pos: #f08a4b; --neg: #5b95ea; --mid: #2a2b2f;
  --accent: #3cc79b; --code: #202125; --hl: #3a3420; --c3: #b48ef0; --c4: #d8b04a;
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
.sw-tabs [role="tab"] { display: inline-flex; align-items: center; gap: 6px; font: 600 12.5px/1 ui-sans-serif, system-ui, -apple-system, sans-serif; color: var(--muted); background: transparent; border: 0; border-radius: 6px; height: 28px; padding: 0 11px 0 9px; cursor: pointer; }
.sw-tabs [role="tab"][aria-selected="true"] { background: var(--ink); color: var(--card); }
.sw-tabs [role="tab"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.sw-doc { max-width: 74ch; padding: 6px 4px 10px; font-size: 15px; line-height: 1.6; }
.sw-doc p { margin: 0 0 12px; }
.sw-doc code { font: 13.5px ui-monospace, "SF Mono", Menlo, monospace; }
.sw-about { max-width: 860px; }
.sw-about .sw-lead { font-size: 16px; line-height: 1.6; color: var(--ink); margin: 0 0 20px; max-width: 74ch; }
.sw-about h3 { font: 600 11.5px/1 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin: 26px 0 12px; }
.sw-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin: 0; }
.sw-facts div { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; background: var(--bg); }
.sw-facts dt { font-size: 12.5px; color: var(--muted); margin: 0 0 3px; }
.sw-facts dd { margin: 0; font: 600 14px/1.35 ui-monospace, "SF Mono", Menlo, monospace; color: var(--ink); }
.sw-phases { list-style: none; counter-reset: ph; margin: 0; padding: 0; display: grid; gap: 8px; }
.sw-phases li { counter-increment: ph; display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 2px 12px; align-items: baseline; }
.sw-phases li::before { content: counter(ph); grid-row: span 2; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font: 600 12px ui-monospace, Menlo, monospace; background: var(--hl); color: var(--ink); align-self: start; }
.sw-phases b { font-weight: 600; }
.sw-phases span { color: var(--muted); font-size: 14.5px; }
.sw-key { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.sw-key li { display: flex; align-items: center; gap: 10px; font-size: 14.5px; }
.sw-key i { width: 22px; height: 6px; border-radius: 3px; flex: none; }
.sw-key li.sw-read { align-items: baseline; }
.sw-key li.sw-read::before { content: ""; width: 6px; height: 6px; margin: 0 8px; border-radius: 50%; background: var(--faint); flex: none; transform: translateY(-2px); }
.sw-about pre { font: 13px/1.55 ui-monospace, "SF Mono", Menlo, monospace; background: var(--code); border-radius: 10px; padding: 12px 14px; margin: 0 0 10px; overflow-x: auto; }
.sw-about ul.sw-list { margin: 0; padding-left: 20px; }
.sw-about ul.sw-list li { margin: 0 0 6px; }
.sw-note { border-left: 3px solid var(--accent); background: var(--bg); border-radius: 0 10px 10px 0; padding: 10px 14px; margin: 0 0 10px; }
.sw-note p:last-child { margin-bottom: 0; }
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
.sw-controls { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
#sw-tab-animation { position: relative; }
.sw-controls button {
  font: 600 12px/1 ui-monospace, Menlo, monospace; color: var(--ink); background: transparent;
  border: 1px solid var(--line); border-radius: 7px; height: 30px; min-width: 30px; padding: 0 9px; cursor: pointer;
}
.sw-controls button:hover { border-color: var(--faint); }
.sw-controls button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
.sw-controls input[type=range] { flex: 1; min-width: 60px; accent-color: var(--accent); }
.sw-speeds { display: inline-flex; gap: 4px; }
.sw-icon { display: inline-grid; place-items: center; padding: 0 !important; width: 34px; }
.sw-icon svg, .sw-tabs svg { width: 16px; height: 16px; display: block; }
.sw-icon .i-pause, .sw-icon[data-playing="true"] .i-play { display: none; }
.sw-icon[data-playing="true"] .i-pause { display: block; }
.sw-tools { display: inline-flex; align-items: center; gap: 14px; margin-left: auto; }
.sw-switch {
  position: relative; width: 52px; height: 28px; flex: none; border-radius: 999px; border: 1px solid var(--line);
  background: var(--code); cursor: pointer; padding: 0;
}
.sw-switch:focus-visible, .sw-icon:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sw-knob {
  position: absolute; top: 2px; left: 2px; width: 22px; height: 22px; border-radius: 50%; background: var(--card);
  border: 1px solid var(--line); display: grid; place-items: center; color: var(--ink); transition: transform .25s ease;
}
.sw-knob svg { width: 14px; height: 14px; display: block; }
.sw-switch[aria-checked="true"] .sw-knob { transform: translateX(24px); }
.sw-switch .i-moon, .sw-switch[aria-checked="true"] .i-sun { display: none; }
.sw-switch[aria-checked="true"] .i-moon { display: block; }
.sw-controls input[type=range] { height: 28px; }
.sw-panel { border: 1px solid var(--line); border-radius: 10px; position: relative; min-width: 0; }
.sw-plabel { position: absolute; top: 9px; left: 12px; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); z-index: 1; }
.sw-code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.sw-code .row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.sw-code .row.on { background: var(--hl); }
.sw-code .row.on .v { color: var(--ink); }
.sw-code .row code { font: inherit; white-space: pre; }
.sw-code .row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-code.stacked .row { flex-direction: column; gap: 0; }
.sw-code.stacked .row code { white-space: pre-wrap; }
.sw-code.stacked .row .v { white-space: normal; padding-left: 2ch; }
.sw-code.stacked .row .v:empty { display: none; }
@media (max-width: 820px) {
  .sw-code .row { flex-direction: column; gap: 0; }
  .sw-code .row code { white-space: pre-wrap; }
  .sw-code .row .v { white-space: normal; }
}
.sw-curve .axis { stroke: var(--ink); stroke-opacity: .12; stroke-width: 1; }
.sw-curve .tick { font: 11.5px ui-monospace, Menlo, monospace; fill: var(--muted); }
.sw-curve .tick.end { text-anchor: end; } .sw-curve .tick.mid { text-anchor: middle; }
.sw-curve .curve { fill: none; stroke: var(--ink); stroke-width: 1.6; stroke-linejoin: round; }
.sw-curve .curve.pos { stroke: var(--pos); } .sw-curve .curve.neg { stroke: var(--neg); }
.sw-curve .cursor { stroke: var(--accent); stroke-width: 1.2; }
.sw-curve .dot { fill: var(--accent); } .sw-curve .dot.pos { fill: var(--pos); } .sw-curve .dot.neg { fill: var(--neg); }
@media (max-width: 820px) { .sw-curve .tick { font-size: 12.5px; } }
.sw-iso { display: block; width: 100%; height: auto; }
.sw-iso text { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
.sw-iso .stitle { font-size: 13px; font-weight: 700; fill: var(--ink); }
.sw-iso .ftext { font-size: 15px; fill: var(--muted); text-anchor: middle; dominant-baseline: central; }
.sw-iso .ftext.value { fill: var(--ink); }
.sw-iso .ftext.strong { fill: var(--ink); font-weight: 700; }
.sw-iso .iso-text { font-size: 15px; font-weight: 600; text-anchor: middle; dominant-baseline: central; }
.sw-iso .tray { fill: color-mix(in srgb, var(--ink) 5%, var(--card)); stroke: var(--line); }
.sw-iso .iso-face { stroke: var(--card); stroke-width: .8; stroke-linejoin: round; }
.sw-iso .iso-box.on .iso-face { stroke: var(--accent); stroke-width: 2.3; }
.sw-iso .iso-box.on.plain .iso-face { stroke: var(--ink); stroke-width: 1.6; }
.sw-iso .trail { fill: none; stroke: var(--accent); stroke-width: 2.7; stroke-linejoin: round; }
.sw-iso .trail.plain { stroke: var(--muted); stroke-width: 2; }
.sw-iso .arrow { fill: var(--accent); } .sw-iso .arrow.plain { fill: var(--muted); }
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
  position: absolute; left: 50%; top: 62px; transform: translateX(-50%); width: min(520px, calc(100% - 32px));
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
  .sw-head { position: relative; }
  .sw-tools { margin-left: 0; }
  .sw-switch { position: absolute; top: -2px; right: 0; }
  .sw-title { padding-right: 60px; }
  .sw-icon { width: 36px; }
  .sw-controls { flex-wrap: wrap; gap: 6px; }
  .sw-controls button { padding: 0 7px; height: 32px; min-width: 32px; }
  .sw-controls input[type=range] { order: 9; flex-basis: 100%; }
  .sw-intro { top: 96px; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

export function inline(files) {
  const script = files
    .map((f) => readFileSync(f, "utf8"))
    .map((src) => src.replace(/^import[^;]+;\s*$/gm, "").replace(/^export (default )?/gm, ""))
    .join("\n");
  try {
    new Function(script);
  } catch (e) {
    throw new Error(`the inlined script does not parse: ${e.message}. The files share one scope, so top-level names must differ between them.`);
  }
  return script;
}

export const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5.5" width="2.6" height="13" rx="1" fill="currentColor"/><path d="M19 6.6v10.8a.9.9 0 0 1-1.38.76L9.9 13.3a.9.9 0 0 1 0-1.52l7.72-4.94A.9.9 0 0 1 19 6.6z" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="16.4" y="5.5" width="2.6" height="13" rx="1" fill="currentColor"/><path d="M5 6.6v10.8a.9.9 0 0 0 1.38.76l7.72-4.86a.9.9 0 0 0 0-1.52L6.38 6.84A.9.9 0 0 0 5 6.6z" fill="currentColor"/></svg>',
  animation: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.8v6.4a.6.6 0 0 0 .9.5l5-3.2a.6.6 0 0 0 0-1l-5-3.2a.6.6 0 0 0-.9.5z" fill="currentColor"/></svg>',
  about: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.3" fill="currentColor"/></svg>',
  checks: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.2 12.3l2.6 2.6 5-5.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z" fill="currentColor"/></svg>',
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function codeRows(lines) {
  return lines.map((l) => {
    const [code, indent] = Array.isArray(l) ? l : [l, 0];
    return `<div class="row"><code${indent ? ` style="padding-left:${indent * 2}ch"` : ""}>${code}</code><span class="v"></span></div>`;
  }).join("");
}

export function codePanel(label, lines, { stacked = false } = {}) {
  return `<div class="sw-panel code-panel"><span class="sw-plabel">${label}</span><div id="code" class="sw-code${stacked ? " stacked" : ""}">${typeof lines === "string" ? lines : codeRows(lines)}</div></div>`;
}

export function controls(speeds) {
  return `<div class="sw-controls">
  <button class="sw-icon" data-act="play" aria-label="Play"><span class="i-play">${ICONS.play}</span><span class="i-pause">${ICONS.pause}</span></button>
  <button class="sw-icon" data-act="prev" aria-label="Previous phase">${ICONS.prev}</button>
  <button class="sw-icon" data-act="next" aria-label="Next phase">${ICONS.next}</button>
  <input data-act="scrub" type="range" min="0" max="0" value="0" aria-label="Step">
  <span class="sw-speeds">${speeds.map((s, k) => `<button data-speed="${k}" aria-pressed="false">${esc(s.label)}</button>`).join("")}</span>
</div>`;
}

const themeSwitch = () => `<button class="sw-switch" data-act="theme" role="switch" aria-checked="false" aria-label="Dark mode"><span class="sw-knob"><span class="i-sun">${ICONS.sun}</span><span class="i-moon">${ICONS.moon}</span></span></button>`;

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

function aboutTab(caption, about, legend) {
  if (typeof about === "string") return `<p>${caption}</p>\n    ${about}`;
  const { lead, facts = [], phases = [], read = [], sections = [], proof } = about;
  const parts = [`<div class="sw-about"><p class="sw-lead">${lead || caption}</p>`];
  if (facts.length) parts.push(`<h3>At a glance</h3><dl class="sw-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`);
  if (phases.length) parts.push(`<h3>One step, phase by phase</h3><ol class="sw-phases">${phases.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join("")}</ol>`);
  if (legend.length || read.length) parts.push(`<h3>How to read the picture</h3><ul class="sw-key">${legend.map((l) => `<li><i style="background:${l.color}"></i>${esc(l.label)}</li>`).join("")}${read.map((r) => `<li class="sw-read">${r}</li>`).join("")}</ul>`);
  for (const sec of sections) parts.push(`<h3>${esc(sec.title)}</h3>${sec.note ? `<div class="sw-note">${sec.html}</div>` : sec.html}`);
  if (proof) parts.push(`<h3>What the check proves</h3><div class="sw-note">${proof}</div>`);
  parts.push("</div>");
  return parts.join("\n    ");
}

export function page({ title, fig, heading, hint, hintTouch = "tap play to start, the arrows to step, drag to scrub", intro, legend = [], caption = "", about = "", checks = [], body, css = "", script, speeds }) {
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
    <span class="sw-tabs" role="tablist" aria-label="Views">${tabs.map(([k, label], i) => `<button role="tab" id="sw-tabbtn-${k}" data-tab="${k}" aria-controls="sw-tab-${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${ICONS[k]}${label}</button>`).join("")}</span>
    <span class="sw-tools"><span class="sw-title">${esc(heading)}</span>${themeSwitch()}</span>
  </div>
  <div class="sw-tab" id="sw-tab-animation" role="tabpanel" aria-labelledby="sw-tabbtn-animation">
    ${speeds ? controls(speeds) : ""}
    ${intro ? `<div class="sw-intro" role="note"><b>${esc(intro.title)}</b>${esc(intro.text)}</div>` : ""}
    ${body}
    <div class="sw-foot"><span class="sw-hint"><span class="sw-hint-keys">${hint}</span><span class="sw-hint-touch">${esc(hintTouch)}</span></span><span class="sw-readout" id="readout"></span></div>
    <div class="sw-legend">${legend.map((l) => `<span><i style="background:${l.color}"></i>${esc(l.label)}</span>`).join("")}</div>
  </div>
  <div class="sw-tab sw-doc" id="sw-tab-about" role="tabpanel" aria-labelledby="sw-tabbtn-about" hidden>
    ${aboutTab(caption, about, legend)}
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
