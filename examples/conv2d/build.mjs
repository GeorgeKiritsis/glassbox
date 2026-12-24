import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked, codePanel } from "../../kit/figure.mjs";
import { run, makeImage, outSize, CONV, KERNELS } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");
const NAMES = Object.keys(KERNELS);
const { n, k, stride } = CONV;
const m = outSize(n, k, stride);

// Reference 1: im2col. Unroll every window into a row of 9, then one matrix-vector product.
function im2col(X, K, b) {
  const rows = [];
  for (let i = 0; i + k <= n; i += stride) for (let j = 0; j + k <= n; j += stride) {
    const row = [];
    for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) row.push(X[i + u][j + v]);
    rows.push(row);
  }
  const w = K.flat();
  const z = rows.map((r) => r.reduce((s, x, t) => s + x * w[t], b));
  return Array.from({ length: m }, (_, i) => z.slice(i * m, (i + 1) * m));
}

// Reference 2: the textbook convolution (X * F)[p, q] = Σ X[p − u][q − v] F[u][v],
// with F = K rotated by 180°, read off at the positions where F lies fully inside X.
function textbook(X, K) {
  const F = K.map((row) => [...row].reverse()).reverse();
  const out = [];
  for (let p = k - 1; p < n; p++) {
    const row = [];
    for (let q = k - 1; q < n; q++) {
      let s = 0;
      for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) s += X[p - u][q - v] * F[u][v];
      row.push(s);
    }
    out.push(row);
  }
  return out;
}

const same = (A, B) => A.length === B.length && A.every((row, i) => row.length === B[i].length && row.every((v, j) => v === B[i][j]));
const where = (Y) => Y.flatMap((row, i) => row.flatMap((v, j) => (v > 0 ? [`(${i + 1},${j + 1})`] : [])));

function check() {
  const fails = [];
  const X = makeImage();
  const R = Object.fromEntries(NAMES.map((name) => [name, run(name)]));

  const ok1 = NAMES.every((name) => same(R[name].Z, im2col(X, R[name].K, R[name].b)));
  console.log(`im2col: unrolling the ${m * m} windows into a ${m * m}×${k * k} matrix and multiplying by K gives the same z map, exactly, for all ${NAMES.length} kernels`);
  if (!ok1) fails.push("im2col");

  const ok2 = NAMES.every((name) => same(R[name].Z.map((row) => row.map((z) => z - R[name].b)), textbook(X, R[name].K)));
  console.log(`cross-correlation: the textbook convolution Σ X[p−u][q−v]·F[u][v] with F = K rotated 180° gives the same sums, exactly, for all ${NAMES.length} kernels`);
  if (!ok2) fails.push("textbook convolution");

  const ok3 = m === (n - k) / stride + 1 && NAMES.every((name) => R[name].steps.length === m * m && R[name].Z.length === m);
  console.log(`size: a ${k}×${k} window with stride ${stride} fits (${n} − ${k}) / ${stride} + 1 = ${m} times across and down a ${n}×${n} image: ${m * m} steps, a ${m}×${m} map`);
  if (!ok3) fails.push("size");

  const shifted = X.map((row) => [0, ...row.slice(0, n - 1)]);
  let moved = 0;
  const ok4 = NAMES.every((name) => {
    const Z2 = run(name, CONV, shifted).Z;
    return R[name].Z.every((row, i) => row.every((z, j) => j + 1 >= m || (moved++, Z2[i][j + 1] === z)));
  });
  console.log(`translation: shifting the image one pixel right shifts z one cell right (${moved / NAMES.length} cells that stay in frame, all ${NAMES.length} kernels)`);
  if (!ok4) fails.push("translation equivariance");

  let calcs = 0;
  const ok5 = NAMES.every((name) => {
    const r = R[name];
    return r.steps.every((s) => {
      calcs += 11;
      const prods = s.P.every((row, u) => row.every((p, v) => Number.isInteger(p) && p === X[s.r0 + u][s.c0 + v] * r.K[u][v]));
      return prods && s.sum === s.P.flat().reduce((a, p) => a + p, 0) && s.z === s.sum + r.b && s.y === (s.z > 0 ? s.z : 0);
    });
  });
  console.log(`by hand: every pixel, weight and bias is a whole number, so all ${calcs} printed products, sums and ReLUs come out the same on a calculator`);
  if (!ok5) fails.push("by hand");

  for (const name of NAMES) {
    const at = where(R[name].Y);
    console.log(`${KERNELS[name].label}: Y > 0 at ${at.length} of ${m * m} positions, ${at.join(" ")}`);
  }
  const okV = where(R.vertical.Y).every((p) => p.endsWith(",1)")) && where(R.horizontal.Y).every((p) => p.startsWith("(1,"));
  console.log(`features: the vertical-edge filter fires only in column 1 (the shape's left edge), the horizontal-edge filter only in row 1 (its top edge)`);
  if (!okV) fails.push("features");

  console.log(`weight sharing: ${k * k} weights + 1 bias = ${k * k + 1} parameters reused at all ${m * m} positions; a dense layer from ${n * n} pixels to ${m * m} outputs needs ${n * n * m * m + m * m}`);

  const again = JSON.stringify(NAMES.map((name) => run(name)));
  const det = again === JSON.stringify(NAMES.map((name) => R[name]));
  console.log(`determinism: ${det ? "two runs identical" : "runs differ"} (image seed ${CONV.seed})`);
  if (!det) fails.push("determinism");

  if (!NAMES.every((name) => [...R[name].X.flat(), ...R[name].Z.flat(), ...R[name].Y.flat()].every(Number.isFinite))) fails.push("finite values");

  if (fails.length) {
    console.log(`check failed: ${fails.join(", ")}`);
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  [`for i in 1..${m}, j in 1..${m}:`, 0],
  [`patch ← X[i..i+${k - 1}, j..j+${k - 1}]`, 1],
  ["P ← patch ⊙ K", 1],
  ["z[i,j] ← ΣP + b", 1],
  ["Y[i,j] ← max(0, z[i,j])", 1],
];

const R0 = run("vertical");
const dense = n * n * m * m + m * m;

const body = `<div class="cv-grid">
  <div class="sw-panel main-panel"><svg id="conv" viewBox="0 0 1010 432" role="img" aria-label="A 3×3 kernel sliding over a 7×7 input, the 9 products, the sum z and the ReLU output Y"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  ${codePanel("one filter, one output cell per step", CODE)}
  <div class="sw-panel side-panel"><span class="sw-plabel">which pattern the filter looks for</span>
    <div class="kern" role="group" aria-label="Kernel">${NAMES.map((name) => `<button data-kernel="${name}" data-scenario="${name}" aria-pressed="${name === "vertical"}">${KERNELS[name].label}</button>`).join("")}</div>
    <p class="kdesc" id="kdesc"></p>
    <dl class="nums">
      <div><dt>output size: (input − kernel) / stride + 1</dt><dd>(${n} − ${k}) / ${stride} + 1 = ${m}</dd></div>
      <div><dt>parameters of this filter</dt><dd>${k * k} weights + 1 bias = ${k * k + 1}</dd></div>
      <div><dt>dense layer, ${n * n} pixels → ${m * m} outputs: weights + biases</dt><dd>${n * n} × ${m * m} + ${m * m} = ${dense.toLocaleString("en-US")}</dd></div>
      <div><dt>Y &gt; 0 so far</dt><dd id="n-active"></dd></div>
    </dl>
  </div>
</div>`;

const css = `
.cv-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); grid-template-areas: "main main" "code side"; gap: 14px; }
.main-panel { grid-area: main; } .code-panel { grid-area: code; } .side-panel { grid-area: side; padding: 34px 14px 14px; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
#conv { padding: 6px 8px 4px; }
#conv text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#conv .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); letter-spacing: .02em; }
#conv .cv { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
#conv .idx { font-size: 12px; fill: var(--muted); }
#conv .gname { font-size: 13px; fill: var(--ink); font-weight: 600; }
#conv .gsub { font-size: 12px; fill: var(--muted); }
#conv .sw-callout-text { text-anchor: start; font-size: 13px; }
.cell { transition: fill .3s; }
.win { fill: none; stroke: var(--accent); stroke-width: 3; }
.win.ghost { stroke-dasharray: 5 4; stroke-width: 2; }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.4; }
.kern { display: flex; flex-wrap: wrap; gap: 6px; }
.kern button { font: 600 12.5px/1 ui-monospace, Menlo, monospace; color: var(--ink); background: transparent; border: 1px solid var(--line); border-radius: 7px; height: 30px; padding: 0 10px; cursor: pointer; }
.kern button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
.kdesc { margin: 10px 2px 12px; font-size: 14px; line-height: 1.45; color: var(--muted); }
.kdesc b { color: var(--ink); font-weight: 600; }
.nums { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; }
.nums div { border: 1px solid var(--line); border-radius: 8px; padding: 7px 10px; background: var(--bg); }
.nums dt { font-size: 12.5px; color: var(--muted); margin: 0 0 2px; }
.nums dd { margin: 0; font: 600 13px/1.35 ui-monospace, "SF Mono", Menlo, monospace; color: var(--ink); font-variant-numeric: tabular-nums; }
.sw-fast .cell { transition: none; }
@media (max-width: 820px) {
  .cv-grid { grid-template-columns: minmax(0, 1fr); grid-template-areas: "main" "code" "side"; }
  .nums { grid-template-columns: 1fr; }
  #conv { padding: 4px 0 0; }
  #conv .phase, #conv .cv, #conv .gname, #conv .sw-callout-text { font-size: 17px; }
  #conv .idx, #conv .gsub { font-size: 16px; }
}
`;

const checks = checked(check);
const script = inline([join(kit, "rng.mjs"), join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "2D convolution in a CNN",
  fig: "Fig 13",
  heading: "A 2D convolution, one output cell at a time",
  intro: { title: "One filter of a convolutional layer, sliding over a 7×7 image.", text: "At every position the 3×3 kernel multiplies the pixels under it, adds them up with a bias, and ReLU keeps the positive part. Watch the feature map Y fill in." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole position · drag to scrub",
  legend: [
    { color: "var(--pos)", label: "positive value (deeper = larger, scaled per grid)" },
    { color: "var(--neg)", label: "negative value" },
    { color: "var(--mid)", label: "zero (blank: not computed yet)" },
    { color: "var(--accent)", label: "window and what is computed now" },
  ],
  caption: `One filter of a 2D convolutional layer applied to a ${n}×${n} single-channel image with whole-number pixels (a Γ of values 7–9 on a background of 0–1, seed ${CONV.seed}). The ${k}×${k} kernel K and bias b are hand-set, not learned; three are offered. Stride ${stride}, no padding, so the output is ${m}×${m}, and ReLU follows. Every number comes from <code>model.mjs</code>, which <code>build.mjs --check</code> compares with an im2col matrix product and with the textbook convolution of the 180°-rotated kernel, exactly.`,
  about: {
    lead: `A convolutional layer does not look at the whole image at once. It slides a small grid of weights, the kernel, over it, and at every position computes one number: the sum of pixel × weight under the window, plus a bias. Here one ${k}×${k} kernel slides over a ${n}×${n} image, ${m * m} positions in all, and ReLU turns the ${m}×${m} map of sums into a feature map.`,
    proof: `<p><code>build.mjs --check</code> recomputes every map two other ways: as one matrix product after unrolling the ${m * m} windows (im2col, how many libraries actually do it), and with the textbook formula for convolution, Σ X[p−u][q−v]·F[u][v], using the kernel rotated 180°. Both agree exactly with the window-by-window loop the figure runs, for all three kernels. It also checks that shifting the image one pixel shifts the map one cell, that every printed calculation is in whole numbers, and that two runs are identical.</p>`,
    facts: [
      ["input X", `${n}×${n}, 1 channel, whole numbers 0–9`],
      ["kernel K", `${k}×${k} weights + bias b`],
      ["stride, padding", `${stride}, none`],
      ["output", `${m}×${m} = ${m * m} cells, one per step`],
      ["parameters", `${k * k + 1}, shared by all ${m * m} positions`],
      ["dense equivalent", `${dense.toLocaleString("en-US")} parameters`],
    ],
    phases: [
      ["Slide the window", `Move the ${k}×${k} window to the next position, one column right, or back to column 1 of the next row. Position (i, j) makes output cell (i, j).`],
      ["Multiply", "Multiply every pixel under the window by the kernel weight in the same place: 9 products P = patch ⊙ K."],
      ["Sum and add the bias", "z = ΣP + b, one number. It is large when the patch looks like the kernel's pattern."],
      ["ReLU", "Y = max(0, z): keep positive responses, set the rest to 0. Y is the feature map."],
    ],
    read: [
      "Left to right: the input X, the kernel K above the 9 products P, the map of sums z, and the feature map Y after ReLU.",
      "The green frame is the window on X; the dashed frame is the output cell it will produce. A thinner ring marks the one product the callout works out.",
      "Small numbers along the edges are row and column indices, counted from 1.",
    ],
    sections: [
      { title: "The three kernels", html: `<ul class="sw-list">${NAMES.map((name) => { const K = KERNELS[name]; return `<li><b>${K.label}</b>, rows ${K.K.map((r) => `[${r.join(" ")}]`).join(" ").replace(/-/g, "−")}, b = ${String(K.b).replace("-", "−")}: looks for ${K.pattern}, so it fires at ${K.fires}.</li>`; }).join("")}</ul><p>A trained CNN learns its kernels by gradient descent; the first layer of an image network typically ends up with edge detectors much like the first two.</p>` },
      { title: "Convolution or cross-correlation?", note: true, html: `<p>Deep-learning libraries slide the kernel as it is, without flipping it. Mathematicians call that cross-correlation; a true convolution rotates the kernel 180° first. For a layer whose kernel is learned it makes no difference, since it would just learn the rotated kernel, so the name "convolution" stuck. The check confirms that the textbook convolution with the rotated kernel gives the same sums.</p>` },
      { title: "What a real layer adds", html: `<ul class="sw-list"><li><b>Channels.</b> A colour image has 3 channels, and later layers have dozens. The kernel then has one ${k}×${k} slice per input channel, and z sums the products over all of them: still one number per position.</li><li><b>Many filters.</b> A layer runs many kernels side by side, say 64; each gives its own feature map, and together they are the next layer's channels.</li><li><b>Padding and stride.</b> Zero padding around X keeps the output the same size as the input; a stride of 2 skips every other position and halves it. In general the size is (n + 2p − k) / s + 1.</li><li><b>Learning.</b> K and b are trained, not hand-set, and the layer is usually followed by pooling or more convolutions.</li></ul>` },
      { title: "Why this beats a dense layer", html: `<p>The same ${k * k + 1} parameters are used at every position (weight sharing), and each output depends only on the ${k * k} pixels under its window (local connectivity). A dense layer from the ${n * n} pixels to ${m * m} outputs would need ${dense.toLocaleString("en-US")} parameters, and it would have to learn the same edge detector separately at every place in the image. Sharing also makes the layer translation-equivariant: move the image one pixel and the feature map moves one cell, which the check confirms.</p>` },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "conv2d.html"), html);
console.log(`wrote conv2d.html (${(html.length / 1024).toFixed(1)} KB)`);
