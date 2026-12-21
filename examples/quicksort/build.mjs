import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, INPUT } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function reference(input) {
  const a = [...input];
  let comps = 0;
  let swaps = 0;
  const sort = (lo, hi) => {
    if (lo >= hi) return;
    const pivot = a[hi];
    let i = lo;
    for (let j = lo; j < hi; j++) {
      comps++;
      if (a[j] <= pivot) {
        if (i !== j) {
          const t = a[i];
          a[i] = a[j];
          a[j] = t;
          swaps++;
        }
        i++;
      }
    }
    if (i !== hi) {
      const t = a[i];
      a[i] = a[hi];
      a[hi] = t;
      swaps++;
    }
    sort(lo, i - 1);
    sort(i + 1, hi);
  };
  sort(0, a.length - 1);
  return { a, comps, swaps };
}

const key = (a) => [...a].sort((x, y) => x - y).join();

function invariants(r) {
  const bad = [];
  const want = [...r.input].sort((x, y) => x - y);
  const n = want.length;
  for (const [k, e] of r.events.entries()) {
    for (const st of [e.before, e.after]) {
      if (key(st.a) !== key(r.input)) bad.push(`event ${k + 1}: not a permutation of the input`);
      if (!st.a.every(Number.isFinite)) bad.push(`event ${k + 1}: a value is not finite`);
      for (const d of st.done) if (st.a[d] !== want[d]) bad.push(`event ${k + 1}: a[${d}] is marked final but is not its sorted value`);
      const cover = new Array(n).fill(0);
      for (const s of st.stack) for (let x = s.lo; x <= s.hi; x++) cover[x]++;
      if (st.range) for (let x = st.range.lo; x <= st.range.hi; x++) if (!st.done.includes(x)) cover[x]++;
      for (let x = 0; x < n; x++) if (cover[x] + (st.done.includes(x) ? 1 : 0) !== 1) bad.push(`event ${k + 1}: index ${x} is not in exactly one of final, active, stack`);
      const g = st.range;
      if (!g) continue;
      if (st.j === g.hi && st.done.includes(st.i)) {
        if (st.a[st.i] !== g.pivot) bad.push(`event ${k + 1}: the placed pivot is not at i`);
        for (let x = g.lo; x <= g.hi; x++) {
          if (x < st.i && st.a[x] > g.pivot) bad.push(`event ${k + 1}: a value left of the placed pivot is bigger`);
          if (x > st.i && st.a[x] <= g.pivot) bad.push(`event ${k + 1}: a value right of the placed pivot is not bigger`);
        }
        continue;
      }
      if (st.a[g.hi] !== g.pivot) bad.push(`event ${k + 1}: the pivot left a[hi] before the loop ended`);
      for (let x = g.lo; x < st.i; x++) if (st.a[x] > g.pivot) bad.push(`event ${k + 1}: a[lo..i−1] holds a value > pivot`);
      for (let x = st.i; x < st.j; x++) if (st.a[x] <= g.pivot) bad.push(`event ${k + 1}: a[i..j−1] holds a value ≤ pivot`);
      if (!(g.lo <= st.i && st.i <= st.j && st.j <= g.hi)) bad.push(`event ${k + 1}: lo ≤ i ≤ j ≤ hi fails`);
    }
  }
  if (r.events.filter((e) => e.kind === "compare").length !== r.comps) bad.push("one compare event per comparison");
  return bad;
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const r = run(INPUT);
  const ref = reference(INPUT);
  const want = [...INPUT].sort((x, y) => x - y);
  if (new Set(INPUT).size !== INPUT.length) fail("the input values are not distinct");
  if (r.sorted.join() !== want.join()) fail("output is not the sorted input");
  if (r.sorted.some((v, k) => k && v < r.sorted[k - 1])) fail("output is not sorted");
  if (key(r.sorted) !== key(INPUT)) fail("output is not a permutation of the input");
  console.log(`sorted: [${r.sorted.join(", ")}] is in order and a permutation of the input [${INPUT.join(", ")}]`);
  if (r.comps !== ref.comps || r.swaps !== ref.swaps || ref.a.join() !== r.sorted.join()) fail("counts differ from the recursive reference");
  console.log(`counts: ${r.comps} comparisons and ${r.swaps} swaps, equal to a plain recursive Lomuto quicksort`);
  const bad = invariants(r);
  for (const b of bad) fail(b);
  console.log(`invariant: a[lo..i−1] ≤ pivot < a[i..j−1], final values in their sorted place, every index final, active or on the stack exactly once, before and after all ${r.events.length} events`);

  const rand = mulberry32(7);
  let total = 0;
  for (let t = 0; t < 200; t++) {
    const len = Math.floor(rand() * 41);
    const arr = Array.from({ length: len }, () => Math.floor(rand() * 50));
    total += len;
    const rr = run(arr);
    const rf = reference(arr);
    const sorted = [...arr].sort((x, y) => x - y);
    if (rr.sorted.join() !== sorted.join()) fail(`random array ${t + 1}: differs from Array.prototype.sort`);
    if (rr.comps !== rf.comps || rr.swaps !== rf.swaps) fail(`random array ${t + 1}: counts differ from the reference`);
    for (const b of invariants(rr)) fail(`random array ${t + 1}: ${b}`);
  }
  console.log(`random: 200 arrays of 0 to 40 values (${total.toLocaleString("en")} in all, with duplicates) equal Array.prototype.sort, with the reference's counts and every invariant`);

  const same = JSON.stringify(run(INPUT)) === JSON.stringify(run(INPUT));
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
  ["stack ← [ [0, n−1] ]", 0],
  ["while stack:  [lo, hi] ← pop(stack)", 0],
  ["pivot ← a[hi];  i ← lo", 1],
  ["for j ← lo … hi−1:  is a[j] ≤ pivot?", 1],
  ["if so:  swap a[i], a[j];  i ← i + 1", 2],
  ["swap a[i], a[hi]          (the pivot is final at i)", 1],
  ["push [i+1, hi], then [lo, i−1], if 2 or more values", 1],
];

const body = `<div class="qs">
  <div class="sw-panel bars-panel"><svg id="bars" viewBox="0 0 640 370" role="img" aria-label="Quicksort on an array of ${INPUT.length} values, drawn as bars"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel stack-panel"><span class="sw-plabel">partitioning now</span>
    <div id="now" class="now"></div>
    <div class="qlabel">partition invariant</div>
    <div id="parts">
      <div class="part le"><i></i><span class="nm">≤ pivot</span><span class="rg"></span><span class="vs"></span></div>
      <div class="part gt"><i></i><span class="nm">&gt; pivot</span><span class="rg"></span><span class="vs"></span></div>
      <div class="part un"><i></i><span class="nm">not seen</span><span class="rg"></span><span class="vs"></span></div>
    </div>
    <div class="qlabel">stack, top first</div>
    <ol id="stack"></ol>
  </div>
  <div class="sw-panel code-panel"><span class="sw-plabel">quicksort(a) · Lomuto partition</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.qs { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); grid-template-areas: "bars stack" "code code"; gap: 14px; }
.bars-panel { grid-area: bars; } .stack-panel { grid-area: stack; padding: 34px 12px 12px; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
#bars text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#bars .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); }
.shade { fill: color-mix(in srgb, var(--hl) 65%, var(--card)); }
.guide { stroke: var(--ink); stroke-opacity: 0; stroke-width: 1; }
.bar { stroke: var(--ink); stroke-opacity: .35; stroke-width: 1; transition: fill .3s; }
.bar.idle { stroke-opacity: .18; }
.bar.pivot { stroke-opacity: .9; }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.6; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
#bars .val { font-size: 13px; font-weight: 700; }
#bars .val.dim { fill: var(--muted); }
.level { stroke: var(--ink); stroke-opacity: .55; stroke-width: 1.3; stroke-dasharray: 5 4; }
#bars .ptag { font-size: 12px; font-weight: 600; fill: var(--ink); }
#bars .idx { font-size: 12px; fill: var(--muted); }
#bars .idx.fin { fill: var(--ink); font-weight: 700; }
#bars .ptr { font-size: 14px; font-weight: 700; fill: var(--muted); }
#bars .ptr.on { fill: var(--ink); text-decoration: underline; }
#bars .sw-callout-text { text-anchor: start; }
.now { font: 600 13px/1.3 ui-monospace, "SF Mono", Menlo, monospace; padding: 7px 9px; border: 1px solid var(--line); border-radius: 7px; color: var(--muted); }
.now.on { color: var(--ink); background: var(--hl); }
.qlabel { margin: 16px 2px 6px; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
#parts { display: grid; gap: 4px; font: 12.5px/1.25 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
.part { display: grid; grid-template-columns: 10px 8.5ch 9ch minmax(0, 1fr); align-items: baseline; gap: 6px; padding: 5px 8px; border-radius: 6px; transition: background .25s; }
.part i { width: 10px; height: 10px; border-radius: 3px; align-self: center; border: 1px solid var(--line); }
.part.le i { background: color-mix(in srgb, var(--neg) 50%, var(--card)); }
.part.gt i { background: color-mix(in srgb, var(--pos) 55%, var(--card)); }
.part.un i { background: color-mix(in srgb, var(--ink) 12%, var(--card)); }
.part .nm { color: var(--muted); }
.part .rg { font-weight: 700; }
.part .vs { color: var(--ink); overflow-wrap: anywhere; }
.part.grew { background: var(--hl); }
.part.off .rg { color: var(--muted); font-weight: 400; }
#stack { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#stack li { display: flex; justify-content: space-between; gap: 10px; border: 1px solid var(--line); border-radius: 6px; padding: 6px 9px; }
#stack .rg { font-weight: 700; }
#stack .dp { color: var(--muted); }
#stack li.top { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
#stack li.fresh { background: var(--hl); }
#stack li.empty { color: var(--muted); border-style: dashed; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-fast .bar, .sw-fast .ring { transition: none; }
@media (max-width: 820px) {
  .qs { grid-template-columns: minmax(0, 1fr); grid-template-areas: "bars" "stack" "code"; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
  #bars .phase, #bars .val, #bars .idx, #bars .ptr, #bars .sw-callout-text { font-size: 20px; }
  #bars .ptag { display: none; }
}
`;

const checks = checked(check);
const R = run();
const W = run([...INPUT].sort((x, y) => x - y));
const count = (kind) => R.events.filter((e) => e.kind === kind).length;
const depthOf = (e) => R.events.find((f) => f.kind === "pop" && f.lo === e.lo && f.hi === e.hi).depth;
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Quicksort",
  fig: "Fig 4",
  heading: "Quicksort with Lomuto partition, one comparison at a time",
  intro: { title: "Quicksort sorting 12 values in place.", text: "Each range is split around its last value, the pivot: blue bars are ≤ pivot, orange bars are > pivot. Watch the pivot land in its final place, then each side get the same treatment." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole event · drag to scrub",
  legend: [
    { color: "var(--neg)", label: "≤ pivot: a[lo..i−1]" },
    { color: "var(--pos)", label: "> pivot: a[i..j−1]" },
    { color: "var(--ink)", label: "pivot · grey: final" },
    { color: "var(--accent)", label: "the value compared or moved" },
    { color: "var(--hl)", label: "the range being partitioned" },
  ],
  caption: `Quicksort with Lomuto's partition scheme on the ${INPUT.length} distinct integers [${INPUT.join(", ")}]: the pivot is the last value of each range, values ≤ pivot are swapped to the front, and an explicit stack of [lo, hi] ranges replaces the recursion (right side pushed first, so the left side is sorted first). Ranges of 0 or 1 values are never pushed. Each event is one of: pop a range and pick its pivot, compare one value with the pivot (and swap it if it is ≤), swap the pivot into place, or push the two sides; each has two phases. A swap of a value with itself is not counted. <code>build.mjs --check</code> checks that the output is sorted and a permutation of the input; that the comparison and swap counts equal a plain recursive Lomuto quicksort written separately; that the partition invariant a[lo..i−1] ≤ pivot < a[i..j−1] holds before and after every event, every value marked final is in its sorted place, and every index is final, active or on the stack exactly once; that the same holds for 200 seeded random arrays with duplicates, whose output equals <code>Array.prototype.sort</code>; and that two runs are identical.`,
  about: {
    lead: `Quicksort sorts ${INPUT.length} values in place by splitting each range around a pivot, one comparison at a time. Lomuto's scheme takes the last value of the range as the pivot, sweeps the smaller values to the front, and drops the pivot between the two sides, where it stays for good.`,
    proof: `<p><code>build.mjs --check</code> checks that the output is sorted and a permutation of the input, and that the ${R.comps} comparisons and ${R.swaps} swaps equal a plain recursive Lomuto quicksort written separately. Before and after every one of the ${R.events.length} events it checks the partition invariant a[lo..i−1] ≤ pivot &lt; a[i..j−1], that every value marked final is in its sorted place, and that every index is final, active or on the stack exactly once. It repeats all of this on 200 seeded random arrays with duplicates, whose output must equal <code>Array.prototype.sort</code>.</p>`,
    facts: [
      ["input", `${INPUT.length} distinct integers`],
      ["pivot", "last value of each range"],
      ["events", `${R.events.length} · ${count("pop")} ranges partitioned`],
      ["comparisons", `${R.comps} · sorted input: ${W.comps}`],
      ["swaps", `${R.swaps}, not counting a value with itself`],
      ["deepest range", `depth ${R.maxDepth} · sorted input: ${W.maxDepth}`],
    ],
    phases: [
      ["Pop a range, pick the pivot", "Take the top range [lo, hi] off the stack. Its last value a[hi] is the pivot; i and j both start at lo."],
      ["Compare with the pivot", "Is a[j] ≤ pivot? If so, swap it to position i and move i on, so a[lo..i−1] stays ≤ pivot and a[i..j−1] stays > pivot."],
      ["Place the pivot", "Swap the pivot into a[i], between the two sides. That is its sorted position, and it never moves again."],
      ["Push the sides", "Push the right side, then the left, so the left is sorted first. A side of 0 or 1 values is already sorted and is not pushed."],
    ],
    read: ["The bars are the array; the shaded band is the range being partitioned, and i and j are the pointers under it.", "The panel on the right shows the active range, what each part of it holds against the pivot, and the stack of ranges still to sort."],
    sections: [
      { title: "The ranges", html: `<p>Input [${INPUT.join(", ")}]. Each range in the order it was partitioned:</p><pre>${R.events.filter((e) => e.kind === "place").map((e) => `${`${"  ".repeat(depthOf(e))}a[${e.lo}..${e.hi}]`.padEnd(15)} pivot ${String(e.pivot).padStart(2)} → a[${e.p}]`).join("\n")}</pre><p>Sorted: [${R.sorted.join(", ")}].</p>` },
      { title: "Why the pivot is final", note: true, html: "<p>After the sweep every value to the pivot's left is ≤ it and every value to its right is greater. So exactly as many values come before it as in the sorted array, and its position is already the right one. The two sides never need to exchange a value, so each can be sorted on its own, and the work halves when the pivot lands near the middle.</p>" },
      { title: "When the pivot is a bad guess", html: `<p>Taking the last value as the pivot works well on this shuffled input. On the same ${INPUT.length} values already sorted, every pivot is the largest of its range, one side is always empty, and the cost rises to ${W.comps} comparisons, n(n − 1)/2, with ranges ${W.maxDepth} deep. A random or median-of-three pivot avoids this in practice.</p>` },
      { title: "What is left out", html: '<ul class="sw-list"><li>An explicit stack replaces the recursion; real implementations recurse into the smaller side first to bound the stack at O(log n).</li><li>No insertion sort for small ranges and no three-way partition for many equal values.</li><li>The pivot is always the last value, never random or median-of-three.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "quicksort.html"), html);
console.log(`wrote quicksort.html (${(html.length / 1024).toFixed(1)} KB)`);
