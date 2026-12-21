import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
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
    return false;
  }
  console.log("check passed");
  return true;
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

const tr = train();
const last = tr.steps.at(-1);
const solved = tr.steps.findIndex((s) => s.acc === 1);
const nParams = MLP.hidden * MLP.inputs + MLP.hidden + MLP.hidden + 1;
const pct = (a) => `${Math.round(a * 100)}%`;
const checks = checked(check);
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
  about: {
    lead: `A 2-${MLP.hidden}-1 network learns XOR from ${tr.data.length} points with stochastic gradient descent, one point per step. Each step runs forward to a prediction and a loss, sends the error back through the chain rule to get a gradient for every weight, and nudges all ${nParams} parameters against it.`,
    proof: `<p><code>build.mjs --check</code> compares the backpropagated gradient of all ${nParams} parameters with central finite differences of the loss at five points in training, and the worst relative error must stay below 1e−6. It trains twice to confirm the run is deterministic, requires every point to end up classified correctly with the mean loss below 5% of where it started, and checks that every loss, output and error stays finite.</p>`,
    facts: [
      ["network", `2 inputs · ${MLP.hidden} tanh · 1 sigmoid`],
      ["parameters", `${nParams} weights and biases`],
      ["data", `${tr.data.length} points · 4 XOR clusters`],
      ["training", `SGD · η = ${MLP.lr} · ${MLP.epochs} epochs · ${tr.steps.length.toLocaleString("en")} steps`],
      ["mean loss", `${tr.start.loss.toFixed(3)} → ${last.loss.toFixed(3)}`],
      ["accuracy", `${pct(tr.start.acc)} → ${pct(last.acc)} · first 100% at step ${solved + 1}`],
    ],
    phases: [
      ["Pick a sample", `Take the next point of a shuffled pass over the data: its position x and its class t. One pass over all ${tr.data.length} points is an epoch.`],
      ["Forward · hidden layer", "Each hidden unit computes a weighted sum of the two inputs plus a bias and squashes it with tanh: h = tanh(W₁x + b₁)."],
      ["Forward · output and loss", "The output unit combines h and a sigmoid turns the sum into ŷ, the probability of class 1. Binary cross-entropy scores it against t."],
      ["Backward · output error", "The error at the output is δ₂ = ŷ − t. Each output weight's gradient is δ₂ times the hidden value it multiplied."],
      ["Backward · hidden error", "Each hidden unit's error is its outgoing weight times δ₂ times the slope of tanh, 1 − h². Each input weight's gradient is that error times its input."],
      ["Update every weight", `Every weight and bias moves by η = ${MLP.lr} times its gradient, downhill. The loss curve adds the new mean loss over all points.`],
    ],
    read: ["In the network, an edge's colour is the sign of its weight and its thickness the size; during the backward phases the moving dashes are the gradient, thicker where it is larger.", "The input space shades the network's answer ŷ at every point: the black line is the decision boundary and each dashed line is where one hidden unit is zero."],
    sections: [
      { title: "The data", html: `<p>${MLP.perCluster} points around each corner of the square (±0.6, ±0.6), spread with a Gaussian of standard deviation ${MLP.spread}. The two clusters where x and y have the same sign are class 0, the other two class 1: XOR, which no single straight line can separate. The weights start from a seeded Glorot-uniform draw and the biases at zero, so the run is the same every time.</p>` },
      { title: "Why the output error is so simple", note: true, html: "<p>The sigmoid's slope is ŷ(1 − ŷ) and the cross-entropy's slope with respect to ŷ has exactly that factor in its denominator, so the two cancel and the gradient at the output's input is ŷ − t. Everything else is the chain rule run backwards: each layer's error is the next layer's error, weighted by the connections, times the local slope. That is why one backward pass costs about the same as one forward pass, however many weights there are.</p>" },
      { title: "Why the loss curve is noisy", html: "<p>Each step follows the gradient of one point's loss, not of the mean. A step that helps this point can make the average slightly worse, so the curve wiggles, but it falls on the whole.</p>" },
      { title: "What is left out", html: '<ul class="sw-list"><li>No mini-batches, momentum or adaptive step sizes: plain SGD with a fixed learning rate.</li><li>No regularisation and no held-out test set; accuracy is measured on the training points.</li><li>One tiny network on two-dimensional data, so every weight can be drawn.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "20×" }, { label: "100×" }],
});
writeFileSync(join(here, "backprop-mlp.html"), html);
console.log(`wrote backprop-mlp.html (${(html.length / 1024).toFixed(1)} KB)`);
