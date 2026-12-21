import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, assign, means, inertia, KM } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function reference(points, k, seed) {
  const rand = mulberry32(seed);
  const order = points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let C = order.slice(0, k).map((i) => [...points[i]]);
  let labels = null;
  const history = [];
  for (;;) {
    const next = points.map(([x, y]) => {
      const d = C.map(([cx, cy]) => Math.hypot(x - cx, y - cy));
      return d.indexOf(Math.min(...d));
    });
    const sum = C.map(() => [0, 0, 0]);
    next.forEach((j, i) => {
      sum[j][0] += points[i][0];
      sum[j][1] += points[i][1];
      sum[j][2] += 1;
    });
    C = sum.map(([x, y, n], j) => (n ? [x / n, y / n] : C[j]));
    history.push({ labels: next, C });
    if (labels && labels.every((l, i) => l === next[i])) break;
    labels = next;
  }
  return history;
}

function check() {
  const fails = [];
  const r = run();
  const { data, steps } = r;

  const J = steps.flatMap((s) => [s.Jassign, s.Jupdate]);
  const rises = J.filter((v, n) => n && v > J[n - 1] + 1e-12).length;
  console.log(`inertia: never increases across all ${J.length} phases, ${J[0].toFixed(3)} → ${J.at(-1).toFixed(3)} (${rises} rises)`);
  if (rises) fails.push("inertia increased");
  for (const s of steps) {
    const again = inertia(data, s.A, s.before);
    if (Math.abs(again - s.Jassign) > 1e-12) fails.push("inertia recomputed");
  }

  const { C, A } = r.final;
  const A2 = assign(data, C);
  const C2 = means(data, A2, C);
  const fixed = A2.every((a, i) => a === A[i]) && C2.every((c, j) => c[0] === C[j][0] && c[1] === C[j][1]);
  console.log(`fixed point: one more round gives the same assignment and the same centroids, after ${steps.length} rounds`);
  if (!fixed) fails.push("fixed point");

  const ref = reference(data.map((d) => d.x), KM.k, KM.initSeed);
  let worst = 0;
  let sameLabels = ref.length === steps.length;
  ref.forEach((h, t) => {
    const s = steps[t];
    if (!s) return;
    if (h.labels.some((l, i) => l !== s.A[i])) sameLabels = false;
    h.C.forEach((c, j) => (worst = Math.max(worst, Math.abs(c[0] - s.after[j][0]), Math.abs(c[1] - s.after[j][1]))));
  });
  console.log(`reference: an independent Lloyd's loop gives the same ${ref.length} rounds, the same assignments, centroids within ${worst.toExponential(1)}`);
  if (!sameLabels || worst > 1e-12) fails.push("reference implementation");

  const pure = Array.from({ length: KM.k }, (_, j) => new Set(data.filter((_, i) => A[i] === j).map((d) => d.blob)));
  const recovered = pure.every((b) => b.size === 1) && new Set(pure.map((b) => [...b][0])).size === KM.k;
  console.log(`result: each of the ${KM.k} clusters is exactly one of the ${KM.k} blobs of ${KM.perBlob} points, despite a start with no centroid in the top blob`);
  if (!recovered) fails.push("blobs recovered");

  const same = JSON.stringify(run()) === JSON.stringify(r);
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fails.push("determinism");

  if (!steps.every((s) => [s.Jassign, s.Jupdate, ...s.after.flat(), ...s.dists.flat()].every(Number.isFinite))) fails.push("finite values");

  if (fails.length) {
    console.log(`check failed: ${fails.join(", ")}`);
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  ["c₁, c₂, c₃ ← 3 random points", 0],
  ["repeat:", 0],
  ["a[i] ← argmin_j ‖x_i − c_j‖²", 1],
  ["c_j ← mean of { x_i : a[i] = j }", 1],
  ["until no a[i] changed", 0],
];

const N = KM.k * KM.perBlob;
const R = run();

const body = `<div class="km">
  <div class="sw-panel plot-panel"><span class="sw-plabel">${N} points · k = ${KM.k}</span><div class="phase" id="phase"></div><div class="plot-box"><canvas id="shade"></canvas><svg id="plot" viewBox="0 0 340 340" role="img" aria-label="${N} points in three blobs and three centroids"></svg></div><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">lloyd's algorithm</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
  <div class="sw-panel cent-panel"><span class="sw-plabel">centroids</span><table id="cents"><thead><tr><th></th><th>position (x, y)</th><th>points</th></tr></thead><tbody></tbody></table></div>
  <div class="sw-panel curve-panel"><span class="sw-plabel">inertia J by round · log scale</span><svg id="curve" viewBox="0 0 340 190" role="img" aria-label="Inertia after each phase"></svg></div>
</div>`;

const css = `
:root { --k3: #8a55c9; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --k3: #b48ef0; } }
:root[data-theme="dark"] { --k3: #b48ef0; }
.km { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); grid-template-rows: auto auto 1fr; grid-template-areas: "plot code" "plot cent" "plot curve"; gap: 14px; }
.plot-panel { grid-area: plot; } .code-panel { grid-area: code; } .cent-panel { grid-area: cent; } .curve-panel { grid-area: curve; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
.phase { margin: 30px 14px 0; font: 600 12.5px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: .02em; }
.plot-box { position: relative; aspect-ratio: 1; margin: 10px 14px 14px; }
.plot-box canvas, .plot-box svg { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 6px; }
.axis { stroke: var(--ink); stroke-opacity: .12; stroke-width: 1; }
.pt { stroke: var(--card); stroke-width: 1.3; transition: fill .3s; }
.pt.changed { stroke: var(--accent); stroke-width: 2; }
.trail { fill: none; stroke-width: 2.2; stroke-dasharray: .1 5; stroke-linecap: round; }
.crumb { stroke: var(--card); stroke-width: 1; }
.spoke { stroke-width: 1; opacity: .45; }
.probe { stroke: var(--ink); stroke-opacity: .4; stroke-width: 1.2; }
.probe.win { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.4; stroke-dasharray: none; }
.sample { fill: none; stroke: var(--accent); stroke-width: 2.4; }
.cent { stroke: var(--ink); stroke-width: 2.2; }
.cent.on { stroke: var(--accent); stroke-width: 3.2; }
#plot .clbl { font: 700 12.5px ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#plot .sw-callout-text { text-anchor: start; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.cent-panel { padding: 30px 12px 10px; }
#cents { width: 100%; border-collapse: collapse; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#cents th, #cents td { text-align: left; padding: 6px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
#cents thead th { color: var(--muted); font-weight: 600; }
#cents td.n { text-align: right; }
#cents .sw { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 7px; vertical-align: -1px; }
#cents tr.changed { background: var(--hl); }
#cents tr.changed td.pos { font-weight: 700; }
#curve { margin-top: 28px; padding: 0 6px 6px; }
#curve .tick { font: 11.5px ui-monospace, Menlo, monospace; fill: var(--muted); }
#curve .tick.end { text-anchor: end; } #curve .tick.mid { text-anchor: middle; }
.curve { fill: none; stroke: var(--ink); stroke-width: 1.6; stroke-linejoin: round; }
.jdot { fill: var(--card); stroke: var(--ink); stroke-width: 1.2; }
.jdot.upd { fill: var(--ink); }
.cursor { stroke: var(--accent); stroke-width: 1.2; }
.dot { fill: var(--accent); }
.sw-fast .pt { transition: none; }
@media (max-width: 820px) {
  .km { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-template-areas: "plot" "code" "cent" "curve"; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
  #cents th, #cents td { padding: 6px 3px; font-size: 12px; }
  #curve .tick { font-size: 12.5px; }
}
`;

const checks = checked(check);
const script = inline([join(kit, "rng.mjs"), join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "k-means clustering",
  fig: "Fig 8",
  heading: "k-means, one round at a time",
  intro: { title: `Lloyd's k-means on ${N} points, k = ${KM.k}.`, text: "No centroid starts in the top blob. Each round assigns every point to its nearest centroid, then moves each centroid to the mean of its points. Watch them travel." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole round · drag to scrub",
  legend: [
    { color: "var(--neg)", label: "cluster 1" },
    { color: "var(--pos)", label: "cluster 2" },
    { color: "var(--k3)", label: "cluster 3" },
    { color: "var(--accent)", label: "what changes now: the point being assigned, points that switched, centroids moving" },
  ],
  caption: `Lloyd's algorithm for k-means with k = ${KM.k} on ${N} points drawn from three Gaussian blobs (${KM.perBlob} each, standard deviation ${KM.spread}, seed ${KM.seed}). The centroids start at three data points drawn at random (Forgy initialisation, seed ${KM.initSeed}); that seed was picked because it is a poor start, with no centroid in the top blob, so the run needs ${run().steps.length} rounds. A round is: assign every point to its nearest centroid (squared Euclidean distance, ties to the lower index), move each centroid to the mean of its points, stop if no assignment changed. The shading shows which centroid is nearest at every point of the plane; the dashed trails show where each centroid has been. Every number on the page comes from the same <code>model.mjs</code> that <code>build.mjs --check</code> tests: inertia never increases across any phase, the final state is a fixed point, an independent implementation reproduces every round, and two runs are identical.`,
  about: {
    lead: `Lloyd's algorithm clusters ${N} points into k = ${KM.k} groups by alternating two steps: assign every point to its nearest centroid, then move each centroid to the mean of its points. The start is deliberately poor, with no centroid in the top blob, so it takes ${R.steps.length} rounds for one centroid to cross over and settle there.`,
    proof: `<p><code>build.mjs --check</code> checks that the inertia J never increases across any of the ${2 * R.steps.length} phases, and that one more round from the final state gives the same assignment and the same centroids. It reruns the whole clustering with an independent implementation of Lloyd's loop (its own shuffle, <code>Math.hypot</code> distances, sums by cluster) and compares every round's assignment and centroids, and it checks that each final cluster is exactly one of the ${KM.k} blobs.</p>`,
    facts: [
      ["points", `${N}, from ${KM.k} Gaussian blobs of ${KM.perBlob}`],
      ["clusters", `k = ${KM.k}`],
      ["start", `${KM.k} random data points (Forgy)`],
      ["distance", "squared Euclidean · ties to the lower index"],
      ["rounds", `${R.steps.length}, until no point changes`],
      ["inertia J", `${R.steps[0].Jassign.toFixed(2)} → ${R.steps.at(-1).Jupdate.toFixed(2)}`],
    ],
    phases: [
      ["Assign each point to its nearest centroid", "Measure the distance from every point to each centroid and give the point the nearest one's colour. The ringed point shows its three distances."],
      ["Move each centroid to the mean of its points", "Each centroid jumps to the average position of the points assigned to it, and its dashed trail grows by one segment."],
      ["Check for convergence", "If no point changed cluster this round, the centroids did not move either and the loop stops. Otherwise repeat."],
    ],
    read: ["The shading shows which centroid is nearest at every point of the plane, so its borders are where a point would switch cluster.", "The inertia curve plots J after every phase on a log scale; it only ever steps down or stays level."],
    sections: [
      { title: "The data and the start", html: `<p>${N} points, ${KM.perBlob} around each of (${KM.blobs.map((b) => b.join(", ")).join("), (")}) with standard deviation ${KM.spread} (seed ${KM.seed}). The centroids start at ${KM.k} data points picked at random (seed ${KM.initSeed}): ${R.init.map((c) => `(${c[0].toFixed(2)}, ${c[1].toFixed(2)})`).join(", ")}, all in the two lower blobs.</p><p>Cluster sizes after each round: ${R.steps.map((s) => s.sizes.join("/")).join(", ")}.</p>` },
      { title: "Why it always stops", note: true, html: `<p>Both phases can only lower J or leave it equal: assigning moves a point only to a closer centroid, and the mean is the one place with the smallest total squared distance to a set of points. There are only finitely many ways to split ${N} points into ${KM.k} groups, and a round that changes the split lowers J, so no split can come back: the loop must reach a round where nothing changes.</p>` },
      { title: "A local minimum, not the best one", html: `<p>Stopping proves only that no single step can improve the clustering. Here the run ends on the three blobs with J = ${R.steps.at(-1).Jupdate.toFixed(3)}, but a different start can settle on a worse split. In practice k-means is run from several starts, or seeded with k-means++, and the lowest J is kept.</p>` },
      { title: "What is left out", html: `<ul class="sw-list"><li>Choosing k: the figure is told there are ${KM.k} clusters.</li><li>k-means++ and other smarter starts, and multiple restarts.</li><li>Two dimensions and ${N} points; real data has far more of both, and its features usually need scaling first.</li></ul>` },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "k-means.html"), html);
console.log(`wrote k-means.html (${(html.length / 1024).toFixed(1)} KB)`);
