import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { run, softmax, ATT } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

const matmul = (A, B) => A.map((row) => B[0].map((_, c) => row.reduce((s, v, k) => s + v * B[k][c], 0)));
const transpose = (A) => A[0].map((_, c) => A.map((row) => row[c]));

function reference({ X, WQ, WK, WV }, dK) {
  const Q = matmul(X, WQ);
  const K = matmul(X, WK);
  const V = matmul(X, WV);
  const S = matmul(Q, transpose(K)).map((row) => row.map((v) => v / Math.sqrt(dK)));
  const A = S.map((row) => {
    const e = row.map(Math.exp);
    const z = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / z);
  });
  return { A, O: matmul(A, V) };
}

function check() {
  const fails = [];
  const r = run();
  const n = ATT.tokens.length;

  const worstSum = Math.max(...r.steps.map((s) => Math.abs(s.weights.reduce((a, b) => a + b, 0) - 1)));
  const positive = r.steps.every((s) => s.weights.every((w) => w > 0));
  console.log(`softmax rows: all ${n} rows sum to 1 within ${worstSum.toExponential(1)}, every weight positive`);
  if (worstSum > 1e-12 || !positive) fails.push("rows sum to 1");

  const ref = reference(r, ATT.dK);
  const dA = Math.max(...ref.A.flatMap((row, i) => row.map((v, j) => Math.abs(v - r.A[i][j]))));
  const dO = Math.max(...ref.O.flatMap((row, i) => row.map((v, j) => Math.abs(v - r.O[i][j]))));
  console.log(`matrix form: softmax(QKᵀ/√${ATT.dK})·V computed as whole matrices gives the same weights (within ${dA.toExponential(1)}) and outputs (within ${dO.toExponential(1)})`);
  if (dA > 1e-12 || dO > 1e-12) fails.push("matrix form");

  let worstShift = 0;
  for (const s of r.steps) {
    for (const c of [-7, -1.5, 0.25, 3, 40]) {
      const shifted = softmax(s.scores.map((v) => v + c));
      worstShift = Math.max(worstShift, ...shifted.map((v, j) => Math.abs(v - s.weights[j])));
    }
  }
  console.log(`shift invariance: adding any of −7, −1.5, 0.25, 3, 40 to a row of scores changes no weight by more than ${worstShift.toExponential(1)}`);
  if (worstShift > 1e-12) fails.push("shift invariance");

  const f2 = (v) => v.toFixed(2);
  const slips = r.steps.filter((s) => {
    const b = s.scores.indexOf(Math.max(...s.scores));
    const z = s.scores.reduce((t, v) => t + Math.exp(v), 0);
    return f2(f2(s.dots[b]) / Math.sqrt(ATT.dK)) !== f2(s.scores[b]) || f2(Math.exp(f2(s.scores[b])) / f2(z)) !== f2(s.weights[b]);
  });
  console.log(`by hand: every worked score and weight comes out the same from the rounded numbers printed beside it (${2 * n} calculations)`);
  if (slips.length) fails.push("by hand");

  const peak = (rows) => Math.max(...rows.map((a) => Math.max(...a)));
  console.log(`scaling: without ÷√${ATT.dK} the largest weight would be ${peak(r.steps.map((s) => s.raw)).toFixed(2)} instead of ${peak(r.A).toFixed(2)}`);

  const same = JSON.stringify(run()) === JSON.stringify(r);
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fails.push("determinism");

  if (![...r.Q.flat(), ...r.K.flat(), ...r.V.flat(), ...r.A.flat(), ...r.O.flat()].every(Number.isFinite)) fails.push("finite values");

  if (fails.length) {
    console.log(`check failed: ${fails.join(", ")}`);
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  ["Q, K, V ← XW_Q, XW_K, XW_V", 0],
  ["for each query i:", 0],
  ["s_j ← q_i·k_j / √d_k   for every key j", 1],
  ["a ← softmax(s)", 1],
  ["o_i ← Σ_j a_j v_j", 1],
];

const n = ATT.tokens.length;
const sentence = ATT.tokens.join(" ");
const R = run();
const peak = (rows) => Math.max(...rows.map((a) => Math.max(...a)));
const top = (st) => ATT.tokens[st.weights.indexOf(Math.max(...st.weights))];

const body = `<div class="at">
  <div class="sw-panel main-panel"><svg id="attn" viewBox="0 0 630 500" role="img" aria-label="Queries, keys, values, the attention weights and the outputs for the sentence ${sentence}"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel emb-panel"><span class="sw-plabel">embeddings x · d_model = ${ATT.dModel}</span><table id="emb"><tbody></tbody></table>
    <table id="wts"><thead><tr><th colspan="3">W_Q</th><th class="gap"></th><th colspan="3">W_K</th><th class="gap"></th><th colspan="3">W_V</th></tr></thead><tbody></tbody></table>
    <p class="emb-key">q = x·W_Q, k = x·W_K, v = x·W_V. A trained model learns these three matrices; here they are fixed random numbers.</p></div>
  <div class="sw-panel bars-panel"><span class="sw-plabel" id="bars-title"></span><svg id="bars" viewBox="0 0 340 170" role="img" aria-label="Attention weights of the current query"></svg><p class="bars-key">Filled: the weights. Dashed: what they would be without dividing by √${ATT.dK}, more peaked.</p></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">self-attention, one head</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.at { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); grid-template-rows: auto 1fr auto; grid-template-areas: "main emb" "main bars" "code code"; gap: 14px; }
.main-panel { grid-area: main; } .emb-panel { grid-area: emb; } .bars-panel { grid-area: bars; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
#attn { padding: 6px 8px 0; }
#attn text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#attn .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); letter-spacing: .02em; }
#attn .word { font-size: 13px; font-weight: 700; fill: var(--ink); }
#attn .end { text-anchor: end; }
#attn .mname { font-size: 12.5px; fill: var(--muted); font-weight: 600; }
#attn .cv { font-size: 12px; font-variant-numeric: tabular-nums; }
#attn .sw-callout-text { text-anchor: start; }
.cell { transition: fill .3s; }
.focus { fill: none; stroke: var(--accent); stroke-width: 2.6; }
.emb-panel { padding: 32px 12px 12px; }
#emb { width: 100%; border-collapse: separate; border-spacing: 3px; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#emb th { text-align: right; padding: 0 8px 0 0; color: var(--ink); font-weight: 700; border-radius: 5px; }
#emb td { text-align: center; padding: 6px 2px; border-radius: 5px; }
#emb td.dk { color: #1d1c19; } #emb td.lt { color: #faf9f5; }
#emb tr.on th { box-shadow: inset 0 0 0 2px var(--accent); }
#emb tr.on td { box-shadow: inset 0 0 0 2px var(--accent); }
#wts { width: 100%; margin-top: 10px; border-collapse: collapse; table-layout: fixed; font: 11px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; color: var(--muted); }
#wts th { padding: 0 0 4px; font-weight: 700; color: var(--ink); text-align: center; }
#wts td { padding: 3px 0; text-align: center; }
#wts .gap { width: 8px; }
.emb-key { margin: 8px 2px 0; font-size: 13px; line-height: 1.45; color: var(--muted); }
#bars { margin-top: 30px; padding: 0 6px; }
#bars text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#bars .bval { font-size: 12px; fill: var(--ink); font-weight: 600; }
#bars .rval { font-size: 12px; fill: var(--muted); }
#bars .bwait { font-size: 12.5px; fill: var(--muted); }
#bars .bword { font-size: 12.5px; fill: var(--ink); font-weight: 700; }
.base { stroke: var(--ink); stroke-opacity: .4; }
.bar { transition: y .3s, height .3s; }
.rawbar { fill: none; stroke: var(--ink); stroke-opacity: .55; stroke-width: 1.2; stroke-dasharray: 3 3; transition: y .3s, height .3s; }
.bars-key { margin: 6px 14px 12px; font-size: 13px; line-height: 1.45; color: var(--muted); }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-fast .cell, .sw-fast .bar, .sw-fast .rawbar { transition: none; }
@media (max-width: 820px) {
  .at { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-template-areas: "main" "emb" "bars" "code"; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
}
@media (max-width: 640px) {
  #attn { padding: 4px 0 0; }
  #attn .phase, #attn .word, #attn .mname, #attn .sw-callout-text { font-size: 19.5px; }
  #attn .cv { font-size: 19.5px; }
}
`;

const checks = checked(check);
const script = inline([join(kit, "rng.mjs"), join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Self-attention",
  fig: "Fig 9",
  heading: "Scaled dot-product attention, one query at a time",
  intro: { title: `One attention head reading "${sentence}".`, text: "Each word's query is scored against every key, softmax turns the scores into weights, and the weights mix the values. Watch the grid fill one row per word." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole query · drag to scrub",
  legend: [
    { color: "var(--pos)", label: "positive value · attention weight" },
    { color: "var(--neg)", label: "negative value" },
    { color: "var(--accent)", label: "what is used or computed now" },
  ],
  caption: `One head of scaled dot-product self-attention, softmax(QKᵀ / √d_k)·V, on the ${n} tokens "${sentence}", with no mask. Each token has a ${ATT.dModel}-number embedding x, and the three ${ATT.dModel}×${ATT.dK} matrices W_Q, W_K, W_V give its query, key and value (d_k = ${ATT.dK}). The embeddings and weights are Gaussian random numbers rounded to one decimal (seed ${ATT.seed}, weights scaled by ${ATT.scale}), not trained, so which word attends to which carries no linguistic meaning: the figure shows the mechanism, not a learned pattern. Every number on the page comes from the same <code>model.mjs</code> that <code>build.mjs --check</code> tests: each row of weights sums to 1 within 1e-12, an independent whole-matrix implementation gives the same weights and outputs within 1e-12, softmax ignores a constant added to a row, and two runs are identical.`,
  about: {
    lead: `One head of scaled dot-product self-attention reads the ${n} words "${sentence}". Each word's query is scored against every word's key, softmax turns the scores into weights that sum to 1, and the weights mix the values into that word's output.`,
    proof: `<p><code>build.mjs --check</code> recomputes the whole head as matrices, softmax(QKᵀ/√${ATT.dK})·V with its own matrix product and transpose, and compares every weight and every output with the per-query loop the figure runs, to within 1e-12. It checks that every row of weights is positive and sums to 1, and that adding a constant to a row of scores (from −7 to 40) changes no weight.</p>`,
    facts: [
      ["tokens", `${n} · "${sentence}"`],
      ["embedding", `d_model = ${ATT.dModel} numbers per word`],
      ["query, key, value", `d_k = ${ATT.dK} · three ${ATT.dModel}×${ATT.dK} matrices`],
      ["weights", `random, seed ${ATT.seed} · not trained`],
      ["attention grid", `${n}×${n} weights · each row sums to 1`],
      ["largest weight", `${peak(R.A).toFixed(2)}, or ${peak(R.steps.map((s) => s.raw)).toFixed(2)} without ÷√${ATT.dK}`],
    ],
    phases: [
      ["Take the next query", "Pick the next word's query q, its row of Q. On the first step, every word's x is projected to its q, k and v."],
      ["Score the query against every key", `Take the dot product of the query with each of the ${n} keys and divide by √${ATT.dK}. A large score means the two vectors point the same way.`],
      ["Softmax into weights", "Exponentiate the scores and divide by their sum: positive weights that add up to 1, in the same order as the scores."],
      ["Weighted sum of values", "Multiply each word's value by its weight and add them up. The result is this word's output o, one more row of the output."],
    ],
    read: ["Q runs down the left, one row per word. K, the scores, the weights and V share columns: each column belongs to one word.", "The bar chart shows the current row of weights; the dashed outlines are what it would be without dividing by √d_k."],
    sections: [
      { title: "The input", html: `<p>Each word has a ${ATT.dModel}-number embedding x, and W_Q, W_K and W_V are ${ATT.dModel}×${ATT.dK} matrices, all Gaussian random numbers rounded to one decimal (weights scaled by ${ATT.scale}). The seed, ${ATT.seed}, was picked so that every calculation written on the figure comes out the same when you redo it from the rounded numbers next to it. There is no mask, so every word attends to every word, itself included.</p><p>The word each query weights most: ${R.steps.map((s) => `${ATT.tokens[s.i]} → ${top(s)}`).join(", ")}. With random weights these pairs carry no linguistic meaning; the figure shows the mechanism, not a learned pattern.</p>` },
      { title: "Why divide by √d_k", note: true, html: `<p>A dot product of d_k terms grows with d_k: for vectors with independent unit-variance entries its standard deviation is √d_k. Large scores push softmax towards giving one key almost all the weight, where its gradients nearly vanish and training stalls. Dividing by √d_k cancels that growth whatever the dimension. Even at d_k = ${ATT.dK} it matters: the largest weight here is ${peak(R.A).toFixed(2)}, and would be ${peak(R.steps.map((s) => s.raw)).toFixed(2)} without it.</p>` },
      { title: "What the output is", html: `<p>Each output row is a weighted average of the same ${n} values, so it lies between them. This is how context moves between words: a word's output carries information from the words its query matched, and the next layer works on these mixed vectors instead of the original embeddings.</p>` },
      { title: "What is left out", html: `<ul class="sw-list"><li>Training: W_Q, W_K and W_V are random, not learned.</li><li>Multiple heads, the output projection, residual connections and layer norm.</li><li>Positional information and masking; real models use d_k of 64 or more and far longer sequences.</li></ul>` },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "attention.html"), html);
console.log(`wrote attention.html (${(html.length / 1024).toFixed(1)} KB)`);
