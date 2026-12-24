import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked, codePanel } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, OPS, INSERTS, EXTRACTS, parent } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

// An independent min-heap written the textbook way (recursive heapify), counting the same comparisons.
class RefHeap {
  constructor() {
    this.h = [];
    this.comps = 0;
    this.swaps = 0;
  }
  push(x) {
    const h = this.h;
    h.push(x);
    const up = (i) => {
      if (i === 0) return;
      const p = (i - 1) >> 1;
      this.comps++;
      if (h[i] < h[p]) {
        [h[i], h[p]] = [h[p], h[i]];
        this.swaps++;
        up(p);
      }
    };
    up(h.length - 1);
  }
  pop() {
    const h = this.h;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      const down = (i) => {
        const l = 2 * i + 1;
        const r = l + 1;
        if (l >= h.length) return;
        let c = l;
        if (r < h.length) {
          this.comps++;
          if (h[r] < h[l]) c = r;
        }
        this.comps++;
        if (h[c] < h[i]) {
          [h[c], h[i]] = [h[i], h[c]];
          this.swaps++;
          down(c);
        }
      };
      down(0);
    }
    return top;
  }
}

function reference(ops) {
  const h = new RefHeap();
  const out = [];
  for (const o of ops) {
    if (o.op === "insert") h.push(o.x);
    else if (h.h.length) out.push(h.pop());
  }
  return { heap: h.h, out, comps: h.comps, swaps: h.swaps };
}

// Heap order on every edge, except the edges touching the value still being sifted.
function invariants(r) {
  const bad = [];
  for (const [k, e] of r.events.entries()) {
    for (const st of [e.before, e.after]) {
      const a = st.a;
      if (!a.every(Number.isFinite)) bad.push(`event ${k + 1}: a value is not finite`);
      const sifting = r.ops[st.op]?.op;
      for (let c = 1; c < a.length; c++) {
        const p = parent(c);
        const exempt = st.pos >= 0 && (sifting === "insert" ? c === st.pos : p === st.pos);
        if (!exempt && a[p] > a[c]) bad.push(`event ${k + 1}: a[${p}] = ${a[p]} > a[${c}] = ${a[c]} away from the sifted value`);
      }
      if (st.pos >= 0 && a[st.pos] !== e.x) bad.push(`event ${k + 1}: the sifted value is not at its recorded position`);
    }
    if (e.kind === "up" || e.kind === "down") {
      const moved = e.before.a.filter((v, i) => v !== e.after.a[i]).length;
      if (moved !== (e.swap ? 2 : 0)) bad.push(`event ${k + 1}: a step changed ${moved} cells, not ${e.swap ? 2 : 0}`);
    }
  }
  return bad;
}

const multiset = (a) => [...a].sort((x, y) => x - y).join();

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const r = run(OPS);
  const ref = reference(OPS);
  const want = [...INSERTS].sort((x, y) => x - y);
  if (new Set(INSERTS).size !== INSERTS.length) fail("the inserted values are not distinct");
  if (INSERTS.some((v) => v < 10 || v > 99)) fail("values must be two-digit so they never look like an index");
  if (r.out.join() !== want.slice(0, EXTRACTS).join()) fail("extracted values are not the smallest, in order");
  console.log(`extracts: ${EXTRACTS} × extractMin() returned ${r.out.join(", ")}, the ${EXTRACTS} smallest of the ${INSERTS.length} inserted values, in increasing order`);
  if (multiset([...r.heap, ...r.out]) !== multiset(INSERTS)) fail("values were lost or duplicated");
  if (r.heap.join() !== ref.heap.join() || r.out.join() !== ref.out.join()) fail("final array differs from the reference heap");
  if (r.comps !== ref.comps || r.swaps !== ref.swaps) fail("counts differ from the reference heap");
  console.log(`reference: final array [${r.heap.join(", ")}], ${r.comps} comparisons and ${r.swaps} swaps, equal to a separately written recursive heap`);
  for (const b of invariants(r)) fail(b);
  console.log(`heap property: parent ≤ child on every edge before and after all ${r.events.length} steps, except the edges between the value being sifted and its parent (insert) or children (extract)`);
  const ends = r.events.filter((e) => (e.kind === "up" || e.kind === "down") && !e.swap).length;
  const opsRun = OPS.length;
  if (ends !== opsRun) fail("every operation ends in exactly one stop step");
  console.log(`stops: each of the ${opsRun} operations ends with exactly one step where the sift stops, and the page shows the test that ended it`);

  const rand = mulberry32(11);
  let total = 0;
  for (let t = 0; t < 300; t++) {
    const len = Math.floor(rand() * 60);
    const ops = Array.from({ length: len }, () => (rand() < 0.6 ? { op: "insert", x: Math.floor(rand() * 30) } : { op: "extract" }));
    total += len;
    const rr = run(ops);
    const rf = reference(ops);
    // a sorted list as the simplest possible priority queue
    const list = [];
    const naive = [];
    for (const o of ops) {
      if (o.op === "insert") list.push(o.x);
      else if (list.length) {
        list.sort((x, y) => x - y);
        naive.push(list.shift());
      }
    }
    if (rr.out.join() !== naive.join()) fail(`random sequence ${t + 1}: extracts differ from a sorted list`);
    if (rr.heap.join() !== rf.heap.join() || rr.comps !== rf.comps || rr.swaps !== rf.swaps) fail(`random sequence ${t + 1}: differs from the reference heap`);
    for (const b of invariants(rr)) fail(`random sequence ${t + 1}: ${b}`);
  }
  console.log(`random: 300 seeded sequences (${total.toLocaleString("en")} inserts and extracts, with duplicates and extracts from an empty heap) return what a sorted list returns, match the reference heap, and keep the heap property`);

  const same = JSON.stringify(run(OPS)) === JSON.stringify(run(OPS));
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fail("determinism");

  if (fails.length) {
    for (const f of fails.slice(0, 20)) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  ["insert(x):  a[n] ← x;  i ← n;  n ← n + 1", 0],
  ["while i > 0 and a[i] < a[parent(i)]:", 1],
  ["swap a[i], a[parent(i)];  i ← parent(i)", 2],
  ["extractMin():  min ← a[0]", 0],
  ["a[0] ← a[n−1];  n ← n − 1;  i ← 0", 1],
  ["while i has a child c, the smaller one, and a[c] < a[i]:", 1],
  ["swap a[i], a[c];  i ← c", 2],
  ["return min", 1],
];

const body = `<div class="hp">
  <div class="sw-panel tree-panel"><svg id="tree" viewBox="0 0 640 432" role="img" aria-label="A binary min-heap drawn as a tree, with the array that stores it underneath"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel ops-panel"><span class="sw-plabel">operations, in order</span>
    <ol id="ops"></ol>
    <div class="qlabel">index arithmetic</div>
    <div class="arith">
      <div><span>parent(i)</span><code>⌊(i − 1) / 2⌋</code></div>
      <div><span>children(i)</span><code>2i + 1, 2i + 2</code></div>
    </div>
    <div id="now" class="now"></div>
  </div>
  ${codePanel("binary min-heap in an array a[0..n−1]", CODE)}
</div>`;

const css = `
.hp { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); grid-template-areas: "tree ops" "code code"; gap: 14px; }
.tree-panel { grid-area: tree; } .ops-panel { grid-area: ops; padding: 34px 12px 12px; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
#tree text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#tree .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); }
#tree .slabel { text-anchor: start; font-size: 11px; font-weight: 600; letter-spacing: .07em; fill: var(--muted); }
.edge { stroke: var(--faint); stroke-width: 2; }
.edge.bad { stroke: var(--pos); stroke-width: 3; stroke-dasharray: 6 4; }
.edge.off { stroke-opacity: 0; }
.slot { fill: none; stroke: var(--faint); stroke-width: 1.2; stroke-dasharray: 3 4; }
.node { stroke: var(--ink); stroke-opacity: .45; stroke-width: 1.3; transition: fill .3s; }
.ring { fill: none; stroke: var(--accent); stroke-width: 3; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
#tree .val { font-size: 15px; font-weight: 700; }
#tree .tidx { font-size: 12px; fill: var(--muted); }
.cell { stroke: var(--line); stroke-width: 1.2; }
.cell.empty { fill: none; stroke: var(--faint); stroke-dasharray: 3 4; }
#tree .aidx { font-size: 12px; fill: var(--muted); }
#tree .aidx.n { fill: var(--ink); font-weight: 700; }
.ghost { fill: none; stroke: var(--accent); stroke-width: 2.4; stroke-dasharray: 5 4; }
#tree .gval { font-size: 15px; font-weight: 700; fill: var(--ink); }
#tree .sw-callout-text { text-anchor: start; }
#ops { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 5px; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#ops li { border: 1px solid var(--line); border-radius: 6px; padding: 5px 7px; color: var(--muted); }
#ops li.done { color: var(--ink); }
#ops li.now { color: var(--ink); border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); background: var(--hl); }
#ops li b { font-weight: 700; }
.qlabel { margin: 16px 2px 6px; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
.arith { display: grid; gap: 4px; font: 12.5px/1.3 ui-monospace, "SF Mono", Menlo, monospace; }
.arith div { display: flex; justify-content: space-between; gap: 10px; padding: 4px 8px; border-radius: 6px; background: var(--code); }
.arith span { color: var(--muted); }
.arith code { font: inherit; color: var(--ink); }
.now { margin-top: 8px; font: 600 12.5px/1.4 ui-monospace, "SF Mono", Menlo, monospace; padding: 7px 9px; border: 1px solid var(--line); border-radius: 7px; color: var(--muted); min-height: 2.2em; }
.now.on { color: var(--ink); background: var(--hl); }
.sw-fast .node, .sw-fast .ring { transition: none; }
@media (max-width: 820px) {
  .hp { grid-template-columns: minmax(0, 1fr); grid-template-areas: "tree" "ops" "code"; }
  #tree .phase, #tree .val, #tree .gval, #tree .sw-callout-text { font-size: 20px; }
  #tree .tidx, #tree .aidx, #tree .slabel { font-size: 20px; }
}
`;

const checks = checked(check);
const R = run();
const count = (kind, f = () => true) => R.events.filter((e) => e.kind === kind && f(e)).length;
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Binary min-heap",
  fig: "Fig 12",
  heading: "A binary min-heap: inserts, then extract-min",
  intro: { title: `A min-heap of ${INSERTS.length} values, kept in an array.`, text: "Each insert drops the value into the next free slot and lets it climb past bigger parents; each extract takes the root, moves the last value up and lets it sink. Watch the orange edge: it is the only place the order is broken." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole step · drag to scrub",
  legend: [
    { color: "color-mix(in srgb, var(--accent) 35%, var(--card))", label: "fill: the value moving through the heap" },
    { color: "var(--accent)", label: "ring: values compared or swapped in this phase" },
    { color: "repeating-linear-gradient(90deg, var(--faint) 0 4px, transparent 4px 7px)", label: "dashed: free slot, index ≥ n" },
    { color: "var(--pos)", label: "edge where parent > child: heap order broken" },
    { color: "var(--faint)", label: "edge in order: parent ≤ child" },
  ],
  caption: `A binary min-heap stored in an array, a[0] the root and a[i]'s children at a[2i+1] and a[2i+2]. It inserts the ${INSERTS.length} distinct values ${INSERTS.join(", ")} in that order (append, then sift up), then calls extractMin() ${EXTRACTS} times (take the root, move the last value to the root, then sift down). Every step has two phases: look, then act. <code>build.mjs --check</code> checks the extracted values, the final array and the comparison and swap counts against a separately written heap, the heap property on every edge at every step, and 300 random operation sequences against a sorted list.`,
  about: {
    lead: `A min-heap answers one question fast: what is the smallest value? It keeps the values in a complete binary tree where every parent is ≤ its children, so the minimum is always the root. The tree is never stored as nodes and pointers: it lives in an array, level by level, and a parent and its children are found by index arithmetic.`,
    proof: `<p><code>build.mjs --check</code> runs the ${OPS.length} operations and compares the extracted values (${R.out.join(", ")}), the final array and the ${R.comps} comparisons and ${R.swaps} swaps with a separately written recursive heap. Before and after each of the ${R.events.length} steps it checks that every parent is ≤ its children, except on the edge touching the value being sifted, and that a step moves exactly two cells or none. It repeats this for 300 seeded random sequences of inserts and extracts, with duplicates, whose extracts must equal what a sorted list returns.</p>`,
    facts: [
      ["operations", `${INSERTS.length} inserts, then ${EXTRACTS} extractMin()`],
      ["steps", `${R.events.length}, two phases each`],
      ["comparisons", `${R.comps}`],
      ["swaps", `${R.swaps} · ${count("up", (e) => e.swap)} up, ${count("down", (e) => e.swap)} down`],
      ["extracted", R.out.join(", ")],
      ["final array", `[${R.heap.join(", ")}]`],
    ],
    phases: [
      ["Append", "insert(x) writes x into a[n], the first free slot. In the tree that is the next leaf, left to right."],
      ["Sift up", "Compare x with its parent. If x is smaller, swap them and repeat; stop at the root or at a parent ≤ x."],
      ["Take the root", "extractMin() returns a[0]. The last value moves into the root so the tree stays complete."],
      ["Sift down", "Compare the moved value with its smaller child. If the child is smaller, swap them and repeat; stop at a leaf or when both children are bigger."],
    ],
    read: ["The tree and the array are the same data: the small number under each node is its index in the array below.", "Dashed circles and cells are free slots. The right panel lists the operations; the current one is outlined."],
    sections: [
      { title: "Why it is fast", note: true, html: `<p>A complete tree of n values is ⌊log₂ n⌋ + 1 levels deep, here at most 4. Sifting moves one level per swap, so an insert or an extract costs O(log n) comparisons, while finding the minimum costs nothing: it is a[0].</p>` },
      { title: "What is left out", html: '<ul class="sw-list"><li>The array has a fixed capacity of 10 here; real heaps grow it.</li><li>No decrease-key, no building a heap from an array in O(n) (Floyd’s method), no heapsort.</li><li>Values are distinct for readability; the random checks include duplicates.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "min-heap.html"), html);
console.log(`wrote min-heap.html (${(html.length / 1024).toFixed(1)} KB)`);
