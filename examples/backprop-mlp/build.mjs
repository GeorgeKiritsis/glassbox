import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline } from "../../kit/figure.mjs";
import { train, forward, backward, bce, MLP } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function check() {
  const fails = [];
  const run = train();

  const flat = (p) => [...p.W1.flat(), ...p.b1, ...p.w2, p.b2];
  const unflat = (v) => {
    const H = MLP.hidden;
    return {
      W1: Array.from({ length: H }, (_, j) => [v[2 * j], v[2 * j + 1]]),
      b1: v.slice(2 * H, 3 * H),
      w2: v.slice(3 * H, 4 * H),
      b2: v[4 * H],
    };
  };
  let worst = 0;
  for (const k of [0, 50, 400, 1200, run.steps.length - 1]) {
    const { before, x, t } = run.steps[k];
    const g = backward(before, x, t, forward(before, x));
    const analytic = [...g.gW1.flat(), ...g.gb1, ...g.gw2, g.gb2];
    const v = flat(before);
    const numeric = v.map((_, n) => {
      const h = 1e-5;
      const up = v.slice();
      const dn = v.slice();
      up[n] += h;
      dn[n] -= h;
      return (bce(forward(unflat(up), x).y, t) - bce(forward(unflat(dn), x).y, t)) / (2 * h);
    });
    const norm = (a) => Math.hypot(...a);
    const rel = norm(numeric.map((n, i) => n - analytic[i])) / (norm(numeric) + norm(analytic));
    worst = Math.max(worst, rel);
  }
  console.log(`gradient check: worst relative error ${worst.toExponential(2)}`);
  if (worst > 1e-6) fails.push("gradient check");

  const again = train();
  const same = JSON.stringify(again.steps) === JSON.stringify(run.steps);
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fails.push("determinism");

  const end = run.steps.at(-1);
  console.log(`convergence: loss ${run.start.loss.toFixed(4)} -> ${end.loss.toFixed(4)}, acc ${(end.acc * 100).toFixed(0)}%`);
  if (end.acc < 1 || end.loss > 0.05 * run.start.loss) fails.push("convergence");

  for (const s of run.steps) {
    if (![s.loss, s.L, s.f.y, s.g.d2].every(Number.isFinite)) {
      fails.push("finite values");
      break;
    }
  }

  if (fails.length) {
    console.log(`check failed: ${fails.join(", ")}`);
    process.exit(1);
  }
  console.log("check passed");
}

const CODE = [
  ["for (x, t) in shuffle(data):", 0],
  ["h = tanh(W₁x + b₁)", 1],
  ["ŷ = σ(w₂·h + b₂);  L = bce(ŷ, t)", 1],
  ["δ₂ = ŷ − t;  ∇w₂ = δ₂h", 1],
  ["δ₁ = w₂δ₂ ⊙ (1 − h²);  ∇W₁ = δ₁xᵀ", 1],
  ["θ ← θ − η∇θ", 1],
];

const body = `<div class="bp">
  <div class="sw-panel net-panel"><svg id="net" viewBox="0 0 540 400" role="img" aria-label="A network with 2 inputs, 4 hidden units and 1 output"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel space-panel"><span class="sw-plabel">input space · ŷ</span><div class="space-box"><canvas id="heat"></canvas><svg id="space" viewBox="0 0 340 340" role="img" aria-label="The 48 training points and the network's decision boundary"></svg></div><p class="space-key">The shading is the network's answer ŷ at every point of the plane. The black line is where it switches class (ŷ = 0.5); each dashed line is where one hidden unit is zero. Training bends the black line around the XOR clusters.</p></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">one SGD step</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
  <div class="sw-panel loss-panel"><span class="sw-plabel">mean loss over the 48 points</span><svg id="loss" viewBox="0 0 340 132" role="img" aria-label="Loss curve"></svg></div>
</div>`;

const css = `
.bp { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); grid-template-areas: "net space" "code loss"; gap: 14px; }
.net-panel { grid-area: net; } .space-panel { grid-area: space; } .code-panel { grid-area: code; } .loss-panel { grid-area: loss; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
#net text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#net .phase { text-anchor: start; font-size: 12.5px; font-weight: 600; fill: var(--ink); letter-spacing: .02em; }
#net .lbl { font-size: 12px; fill: var(--muted); }
#net .lbl.delta { fill: var(--ink); font-weight: 700; }
#net .val { font-size: 12.5px; font-weight: 600; }
#net .pill { font-size: 12.5px; fill: var(--ink); }
#net .sw-callout-text { text-anchor: start; }
.node { stroke: var(--ink); stroke-opacity: .55; stroke-width: 1.2; transition: fill .3s; }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.2; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
.edge { stroke-linecap: round; transition: opacity .3s; }
.flow { stroke: var(--ink); stroke-linecap: round; stroke-dasharray: 2 10; opacity: 0; transition: opacity .3s; }
.flow.fwd { opacity: .55; animation: sw-fwd .7s linear infinite; }
.flow.back { stroke: var(--accent); opacity: .95; animation: sw-back .7s linear infinite; }
@keyframes sw-fwd { to { stroke-dashoffset: -12; } }
@keyframes sw-back { to { stroke-dashoffset: 12; } }
.sw-fast .node, .sw-fast .edge, .sw-fast .ring { transition: none; }
.space-box { position: relative; aspect-ratio: 1; margin: 32px 12px 12px; }
.space-box canvas, .space-box svg { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 6px; }
.space-key { margin: 0 14px 14px; font-size: 13px; line-height: 1.5; color: var(--muted); }
.axis { stroke: var(--ink); stroke-opacity: .12; stroke-width: 1; }
.hline { stroke: var(--ink); stroke-opacity: .16; stroke-width: 1; stroke-dasharray: 4 4; transition: stroke-opacity .3s; }
.hline.on { stroke-opacity: .55; }
.boundary { fill: none; stroke: var(--ink); stroke-width: 1.8; stroke-linecap: round; }
.pt { stroke: var(--card); stroke-width: 1.4; }
.sample { fill: none; stroke: var(--accent); stroke-width: 2.4; transition: cx .35s, cy .35s; }
.sw-fast .sample { transition: none; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
#loss { margin-top: 28px; padding: 0 6px 6px; }
#loss .tick { font: 11.5px ui-monospace, Menlo, monospace; fill: var(--muted); }
#loss .tick.end { text-anchor: end; } #loss .tick.mid { text-anchor: middle; }
.curve { fill: none; stroke: var(--ink); stroke-width: 1.6; stroke-linejoin: round; }
.cursor { stroke: var(--accent); stroke-width: 1.2; }
.dot { fill: var(--accent); }
@media (max-width: 820px) {
  .bp { grid-template-columns: minmax(0, 1fr); grid-template-areas: "net" "space" "code" "loss"; }
  .row { flex-direction: column; gap: 0; }
  .row .v { white-space: normal; }
  #net .phase, #net .lbl, #net .pill, #net .val, #net .sw-callout-text { font-size: 17.5px; }
  #loss .tick { font-size: 12.5px; }
}
`;

if (process.argv.includes("--check")) {
  check();
} else {
  const script = inline([join(kit, "rng.mjs"), join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
  const html = page({
    title: "Backpropagation",
    fig: "Fig 1",
    heading: "Backpropagation, one sample at a time",
    intro: { title: "A tiny network learning XOR, one point at a time.", text: "Each training step runs in six phases. Follow the green: it marks what changes now, and the error flowing backwards. Press space or ▶ to take over." },
    hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole step · drag to scrub",
    legend: [
      { color: "var(--pos)", label: "positive weight · class 1" },
      { color: "var(--neg)", label: "negative weight · class 0" },
      { color: "var(--accent)", label: "gradient flowing back" },
      { color: "var(--ink)", label: "decision boundary ŷ = 0.5" },
    ],
    caption: `A 2-${MLP.hidden}-1 network (tanh hidden units, sigmoid output) learns XOR from 48 points with plain SGD, one sample per step, η = ${MLP.lr}, binary cross-entropy. Dashed lines are where each hidden unit is zero. Every number on the page is computed live by the same <code>model.mjs</code> that <code>build.mjs --check</code> gradient-checks.`,
    body,
    css,
    script,
    speeds: [{ label: "explain" }, { label: "20×" }, { label: "100×" }],
  });
  writeFileSync(join(here, "backprop-mlp.html"), html);
  console.log(`wrote backprop-mlp.html (${(html.length / 1024).toFixed(1)} KB)`);
}
