import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, f, grad, GD, BOX } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function check() {
  const fails = [];
  const r = run();

  const rand = mulberry32(17);
  const points = [...Array.from({ length: 200 }, () => [BOX.x[0] + rand() * (BOX.x[1] - BOX.x[0]), BOX.y[0] + rand() * (BOX.y[1] - BOX.y[0])]), ...r.steps.filter((_, k) => k % 20 === 0).flatMap((s) => [s.plain.x, s.mom.x])];
  let worst = 0;
  let tested = 0;
  for (const p of points) {
    const g = grad(p);
    if (Math.hypot(...g) < 1e-3) continue;
    const h = 1e-5;
    const num = [(f([p[0] + h, p[1]]) - f([p[0] - h, p[1]])) / (2 * h), (f([p[0], p[1] + h]) - f([p[0], p[1] - h])) / (2 * h)];
    const rel = Math.hypot(num[0] - g[0], num[1] - g[1]) / (Math.hypot(...num) + Math.hypot(...g));
    worst = Math.max(worst, rel);
    tested++;
  }
  console.log(`gradient check: ${tested} points, worst relative error against central differences ${worst.toExponential(2)}`);
  if (worst > 1e-6) fails.push("gradient check");

  const g0 = grad(GD.min);
  console.log(`minimum: f(1, 1) = ${f(GD.min)}, ∇f(1, 1) = (${g0[0]}, ${g0[1]})`);
  if (f(GD.min) !== 0 || g0[0] !== 0 || g0[1] !== 0) fails.push("minimum");

  const first = r.steps[0];
  const last = r.steps.at(-1);
  for (const [key, name] of [["plain", "plain GD"], ["mom", "momentum"]]) {
    const end = last[key].next;
    const off = Math.hypot(end[0] - 1, end[1] - 1);
    console.log(`${name}: f ${first[key].f.toFixed(3)} → ${last[key].fNext.toExponential(1)} in ${r.steps.length} steps, first within ${GD.tol} of (1, 1) at step ${r.arrive[key]}, ends ${off.toExponential(1)} away`);
    if (!(last[key].fNext < first[key].f) || r.arrive[key] < 0 || off >= GD.tol) fails.push(`${name} convergence`);
  }
  if (!(r.arrive.mom * 3 < r.arrive.plain)) fails.push("momentum is not clearly faster");
  const ups = r.steps.filter((s) => s.mom.fNext > s.mom.f).length;
  const early = r.steps.slice(0, r.arrive.mom).filter((s) => s.mom.fNext > s.mom.f).length;
  const plainUps = r.steps.filter((s) => s.plain.fNext > s.plain.f).length;
  const flips = r.steps.slice(1).filter((s, k) => s.plain.d[0] * r.steps[k].plain.d[0] + s.plain.d[1] * r.steps[k].plain.d[1] < 0).length;
  console.log(`behaviour: plain GD never raises f (${plainUps} uphill steps) and reverses direction ${flips} times; momentum raises f on ${ups} steps (${early} before it reaches the minimum, the rest while it spirals in)`);
  if (plainUps) fails.push("plain GD went uphill");

  for (const s of r.steps) {
    const v = s.mom.vNext;
    const want = [GD.beta * s.mom.v[0] - GD.lr * s.mom.g[0], GD.beta * s.mom.v[1] - GD.lr * s.mom.g[1]];
    if (v[0] !== want[0] || v[1] !== want[1]) {
      fails.push("velocity update");
      break;
    }
    if (![s.plain.f, s.mom.f, ...s.plain.next, ...s.mom.next].every(Number.isFinite)) {
      fails.push("finite values");
      break;
    }
  }

  const same = JSON.stringify(run()) === JSON.stringify(r);
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fails.push("determinism");

  if (fails.length) {
    console.log(`check failed: ${fails.join(", ")}`);
    return false;
  }
  console.log("check passed");
  return true;
}

const PLAIN = [["g ← ∇f(x)", 1], ["x ← x − η·g", 1]];
const MOM = [["g ← ∇f(x)", 1], ["v ← β·v − η·g", 1], ["x ← x + v", 1]];
const rows = (list) => list.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("");

const r = run();
const body = `<div class="gd">
  <div class="sw-panel plot-panel"><svg id="plot" viewBox="0 0 460 424" role="img" aria-label="Contours of the Rosenbrock function with the paths of plain gradient descent and gradient descent with momentum"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">one step of each</span><div id="code">
    <div class="bh"><i class="neg"></i>plain gradient descent</div>${rows(PLAIN)}
    <div class="bh"><i class="pos"></i>with momentum, v starts at 0</div>${rows(MOM)}
  </div></div>
  <div class="sw-panel loss-panel"><span class="sw-plabel">f at each step, log scale</span><svg id="loss" viewBox="0 0 340 160" role="img" aria-label="f against the step for both methods"></svg></div>
</div>`;

const css = `
.gd { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); grid-template-areas: "plot code" "plot loss"; grid-template-rows: auto 1fr; gap: 14px; }
.plot-panel { grid-area: plot; } .code-panel { grid-area: code; } .loss-panel { grid-area: loss; }
svg { display: block; width: 100%; height: auto; }
#plot text { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
#plot .phase { font-size: 13px; font-weight: 600; fill: var(--ink); }
.level { fill: none; stroke: var(--ink); stroke-opacity: .2; stroke-width: 1; }
.frame { fill: none; stroke: var(--line); }
.tickmark { stroke: var(--muted); stroke-width: 1; }
#plot .tick, #loss .tick { font: 11.5px ui-monospace, Menlo, monospace; fill: var(--muted); }
#plot .tick.end, #loss .tick.end { text-anchor: end; } #plot .tick.mid, #loss .tick.mid { text-anchor: middle; }
.trail { fill: none; stroke-width: 1.5; stroke-linejoin: round; stroke-opacity: .75; }
.dots { fill: none; stroke-width: 4.6; stroke-linecap: round; }
.trail.neg, .dots.neg { stroke: var(--neg); } .trail.pos, .dots.pos { stroke: var(--pos); }
.pt { stroke: var(--card); stroke-width: 2; }
.pt.neg { fill: var(--neg); } .pt.pos { fill: var(--pos); }
.goal { fill: var(--ink); }
.arrow { stroke-width: 2.6; stroke-linecap: round; }
.arrow.accent { stroke: var(--accent); } .arrow.pos { stroke: var(--pos); } .arrow.neg { stroke: var(--neg); }
.arrow.thin { stroke-width: 1.8; }
.arrow.kept { stroke-dasharray: 4 3; }
.head.accent { fill: var(--accent); } .head.pos { fill: var(--pos); } .head.neg { fill: var(--neg); }
.plate { fill: var(--card); stroke: var(--line); }
#plot .lab { font-size: 12px; fill: var(--ink); }
#plot .lab.mid { text-anchor: middle; }
#plot .sw-callout-text { text-anchor: start; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.bh { display: flex; align-items: center; gap: 8px; margin: 6px 8px 2px; font: 600 12px ui-sans-serif, system-ui, sans-serif; color: var(--muted); }
.bh i { width: 16px; height: 4px; border-radius: 2px; } .bh i.neg { background: var(--neg); } .bh i.pos { background: var(--pos); }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
#loss { margin-top: 28px; padding: 0 6px 6px; }
.axis { stroke: var(--ink); stroke-opacity: .12; stroke-width: 1; }
.curve { fill: none; stroke-width: 1.6; stroke-linejoin: round; }
.curve.neg { stroke: var(--neg); } .curve.pos { stroke: var(--pos); }
.cursor { stroke: var(--accent); stroke-width: 1.2; }
.ldot.neg { fill: var(--neg); } .ldot.pos { fill: var(--pos); }
@media (max-width: 820px) {
  .gd { grid-template-columns: minmax(0, 1fr); grid-template-areas: "plot" "code" "loss"; grid-template-rows: auto; }
  .row { flex-direction: column; gap: 0; }
  .row .v { white-space: normal; }
  #plot .phase, #plot .lab, #plot .sw-callout-text, #plot .tick { font-size: 15px; }
  #loss .tick { font-size: 12.5px; }
}
`;

const upMom = r.steps.filter((s) => s.mom.fNext > s.mom.f).length;
const upPlain = r.steps.filter((s) => s.plain.fNext > s.plain.f).length;
const flips = r.steps.slice(1).filter((s, k) => s.plain.d[0] * r.steps[k].plain.d[0] + s.plain.d[1] * r.steps[k].plain.d[1] < 0).length;
const fmt = (v) => (v >= 1e-3 ? v.toFixed(3) : v.toExponential(1).replace("e-", "e−"));
const checks = checked(check);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Gradient descent with momentum",
  fig: "Fig 7",
  heading: "Gradient descent with and without momentum",
  intro: { title: "Two ways down a narrow, curved valley.", text: "Blue is plain gradient descent, orange adds momentum. Same start, same step size. Watch blue bounce between the walls and orange carry its speed along the floor." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole step · drag to scrub",
  legend: [
    { color: "var(--neg)", label: "plain gradient descent" },
    { color: "var(--pos)", label: "with momentum" },
    { color: "var(--accent)", label: "the vector computed in this phase" },
    { color: "var(--ink)", label: "contour lines of f" },
  ],
  caption: `Both methods minimise the Rosenbrock function f(x, y) = (1 − x)² + ${GD.b}(y − x²)², whose minimum is f = 0 at (1, 1), starting from (${GD.start.join(", ")}) with the same learning rate η = ${GD.lr}. Plain gradient descent steps x ← x − η∇f(x). Momentum keeps a velocity, v ← βv − η∇f(x) with β = ${GD.beta} and v = 0 at the start, then steps x ← x + v. Both run ${GD.steps} steps; momentum first gets within ${GD.tol} of the minimum at step ${r.arrive.mom}, plain gradient descent at step ${r.arrive.plain}. Arrows are drawn to scale, except the gradient-direction arrows in the first phase, which only show direction. The loss plot is clipped at 1e−8. <code>build.mjs --check</code> compares the analytic gradient with central differences, confirms both runs end within ${GD.tol} of (1, 1) with a lower f than they started, checks every velocity update against the formula, and runs everything twice to confirm it is deterministic.`,
  about: {
    lead: `Plain gradient descent and gradient descent with momentum race down the Rosenbrock function, a narrow curved valley with its minimum at (1, 1). Same start, same learning rate: plain gradient descent bounces between the walls and crawls along the floor, while momentum builds up speed along it and arrives about ${Math.round(r.arrive.plain / r.arrive.mom)} times sooner.`,
    proof: `<p><code>build.mjs --check</code> compares the analytic gradient with central finite differences at 200 random points and along both paths, and checks that f and its gradient are exactly zero at (1, 1). It confirms both runs end within ${GD.tol} of the minimum with a lower f than they started, that momentum gets there at least three times sooner, that plain gradient descent never goes uphill, and that every velocity update equals βv − η∇f exactly. It runs everything twice to confirm it is deterministic.</p>`,
    facts: [
      ["function", `f(x, y) = (1 − x)² + ${GD.b}(y − x²)²`],
      ["start · minimum", `(${GD.start.join(", ")}) · f = 0 at (1, 1)`],
      ["step size", `η = ${GD.lr} · β = ${GD.beta}`],
      ["steps", `${GD.steps} each`],
      [`plain GD · within ${GD.tol}`, `step ${r.arrive.plain} · final f ${fmt(r.steps.at(-1).plain.fNext)}`],
      [`momentum · within ${GD.tol}`, `step ${r.arrive.mom} · final f ${fmt(r.steps.at(-1).mom.fNext)}`],
    ],
    phases: [
      ["Compute the gradient", "Each method takes ∇f where it stands. −∇f points straight downhill, which in this valley is mostly across it, toward the opposite wall."],
      ["Update the velocity", `Momentum keeps β = ${GD.beta} of its old velocity and adds −η∇f. Plain gradient descent has no velocity: its step is just −η∇f.`],
      ["Take the step", "Plain gradient descent moves by −η∇f, momentum by its new velocity. The f plot adds one point for each."],
    ],
    read: ["The contour plot shows f as shading and level lines, with both paths drawn so far; the arrows are to scale except the gradient-direction arrows in the first phase, which only show direction.", "The f plot below uses a log scale, clipped at 1e−8: blue for plain gradient descent, orange for momentum."],
    sections: [
      { title: "The valley", html: `<p>The floor of the valley is the parabola y = x², where the second term is zero. That term carries a weight of ${GD.b}, so the walls on either side are steep while the floor slopes only gently down to (1, 1). Both methods start at (${GD.start.join(", ")}), on the left arm of the valley just above the floor, where f = ${r.steps[0].plain.f.toFixed(3)}. The velocity starts at zero, so the first step of both is the same.</p>` },
      { title: "Why momentum is faster here", note: true, html: `<p>The velocity is a running sum of past gradients, each weighted by a power of β. Across the valley the gradient keeps flipping sign as the point crosses the floor, so those parts cancel and the bouncing dies down. Along the floor it keeps pointing the same way, so those parts add up, to as much as 1/(1 − β) = ${(1 / (1 - GD.beta)).toFixed(0)} times the plain step. Momentum can afford a long stride in the direction that is flat without a larger learning rate, which would make the steep direction diverge.</p>` },
      { title: "Downhill on the whole, not at every step", html: `<p>Plain gradient descent never raises f (${upPlain} uphill steps), but it reverses direction ${flips} times as it bounces between the walls. Momentum raises f on ${upMom} of its ${GD.steps} steps, when its speed carries it past the floor and while it spirals in around the minimum, and still ends far closer.</p>` },
      { title: "What is left out", html: '<ul class="sw-list"><li>One fixed learning rate and β, chosen so both converge; no line search or schedule.</li><li>Exact gradients of a two-variable function, with no noise from sampling data.</li><li>Only classical momentum: no Nesterov look-ahead and no adaptive methods such as Adam.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "10×" }, { label: "40×" }],
});
writeFileSync(join(here, "gradient-descent.html"), html);
console.log(`wrote gradient-descent.html (${(html.length / 1024).toFixed(1)} KB)`);
