import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, WORDS, OPS } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function brute(a, b, i = a.length, j = b.length) {
  if (i === 0) return j;
  if (j === 0) return i;
  return Math.min(brute(a, b, i - 1, j) + 1, brute(a, b, i, j - 1) + 1, brute(a, b, i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1));
}

function suffixes(a, b) {
  const memo = new Map();
  const go = (p, q) => {
    if (p === a.length) return b.length - q;
    if (q === b.length) return a.length - p;
    const key = p * 1000 + q;
    if (!memo.has(key)) {
      memo.set(key, a[p] === b[q] ? go(p + 1, q + 1) : 1 + Math.min(go(p + 1, q), go(p, q + 1), go(p + 1, q + 1)));
    }
    return memo.get(key);
  };
  return go(0, 0);
}

function apply(ops, a) {
  let p = 0;
  let out = "";
  for (const o of ops) {
    if (o.op === "match") {
      if (a[p] !== o.ca || o.ca !== o.cb) return null;
      out += a[p++];
    } else if (o.op === "sub") {
      if (a[p] !== o.ca || o.ca === o.cb) return null;
      out += o.cb;
      p++;
    } else if (o.op === "del") {
      if (a[p] !== o.ca) return null;
      p++;
    } else out += o.cb;
  }
  return p === a.length ? out : null;
}

function strings(alphabet, max) {
  const out = [""];
  for (let k = 0; out[k].length < max; k++) for (const c of alphabet) out.push(out[k] + c);
  return out;
}

function randomPairs(count) {
  const rand = mulberry32(2024);
  const pick = (s) => s[Math.floor(rand() * s.length)];
  const letters = "abcdeilnorst";
  const word = () => Array.from({ length: Math.floor(rand() * 11) }, () => pick(letters)).join("");
  const pairs = [];
  for (let k = 0; k < count; k++) {
    const a = word();
    if (k % 2) {
      pairs.push([a, word()]);
      continue;
    }
    let b = a;
    for (let e = Math.floor(rand() * 5); e > 0; e--) {
      const at = Math.floor(rand() * (b.length + 1));
      const r = rand();
      b = r < 0.33 ? b.slice(0, at) + pick(letters) + b.slice(at) : r < 0.66 ? b.slice(0, at) + b.slice(at + 1) : b.slice(0, at) + pick(letters) + b.slice(at + 1);
    }
    pairs.push([a, b]);
  }
  return pairs;
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const r = run();
  const { a, b, D } = r;
  let cells = 0;
  for (let i = 0; i <= a.length; i++) {
    for (let j = 0; j <= b.length; j++) {
      cells++;
      if (D[i][j] !== brute(a, b, i, j)) fail(`D[${i}][${j}] differs from the brute force`);
    }
  }
  console.log(`table: all ${cells} cells of ${a} → ${b} equal a memo-free recursive brute force; distance ${r.distance}`);

  const small = strings("ab", 4);
  let pairs = 0;
  for (const x of small) {
    for (const y of small) {
      const t = run(x, y);
      pairs++;
      for (let i = 0; i <= x.length; i++) for (let j = 0; j <= y.length; j++) if (t.D[i][j] !== brute(x, y, i, j)) fail(`table for ${x} → ${y} differs from the brute force`);
    }
  }
  console.log(`exhaustive: every cell equals the brute force for all ${pairs.toLocaleString("en")} pairs of a/b words up to 4 letters`);

  const random = randomPairs(300);
  let traced = 0;
  for (const [x, y] of [[a, b], ...small.flatMap((p) => small.map((q) => [p, q])), ...random]) {
    const t = run(x, y);
    const cost = t.ops.reduce((s, o) => s + OPS[o.op].cost, 0);
    if (apply(t.ops, x) !== y) fail(`traceback for ${x} → ${y} does not produce the target`);
    if (cost !== t.distance) fail(`traceback for ${x} → ${y} costs ${cost}, not ${t.distance}`);
    for (let i = 0; i <= x.length; i++) {
      for (let j = 0; j <= y.length; j++) {
        if (i && Math.abs(t.D[i][j] - t.D[i - 1][j]) > 1) fail("neighbouring cells differ by more than 1");
        if (j && Math.abs(t.D[i][j] - t.D[i][j - 1]) > 1) fail("neighbouring cells differ by more than 1");
      }
    }
    traced++;
  }
  let agree = 0;
  let sumLen = 0;
  for (const [x, y] of random) {
    sumLen += x.length + y.length;
    if (run(x, y).distance === suffixes(x, y)) agree++;
    else fail(`${x} → ${y} differs from the suffix recursion`);
  }
  console.log(`random: ${agree}/${random.length} random word pairs (0–10 letters, half of them near-copies) give the same distance as an independent top-down recursion over suffixes`);
  console.log(`traceback: for ${traced.toLocaleString("en")} pairs, applying its edits to the source gives the target, and they cost exactly the distance`);
  console.log("invariant: neighbouring cells never differ by more than 1");

  const same = JSON.stringify(run()) === JSON.stringify(run());
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fail("determinism");
  if (!r.steps.every((s) => s.kind === "init" || Number.isFinite(s.v))) fail("finite values");
  if (!sumLen) fail("random pairs are empty");

  if (fails.length) {
    for (const f of fails) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  ["for j in 0..n:  D[0][j] ← j", 0],
  ["for i in 0..m:  D[i][0] ← i", 0],
  ["for i in 1..m, j in 1..n:", 0],
  ["del ← D[i−1][j] + 1;  ins ← D[i][j−1] + 1", 1],
  ["sub ← D[i−1][j−1] + (a[i] ≠ b[j])", 1],
  ["D[i][j] ← min(del, ins, sub)", 1],
  ["from (m, n) back to (0, 0):", 0],
  ["step to a neighbour whose candidate = D[i][j]", 1],
  ["record match, sub, del or ins", 1],
];

const r = run();
const body = `<div class="ed">
  <div class="sw-panel grid-panel"><svg id="grid" viewBox="0 0 416 434" role="img" aria-label="The edit distance table from ${WORDS.a} to ${WORDS.b}"></svg>
    <div class="align-wrap"><div class="alabel">alignment</div><div class="arows"><span>${WORDS.a}</span><span>edit</span><span>${WORDS.b}</span></div><div id="align"></div><p id="align-empty">The traceback writes the alignment here, from right to left.</p></div>
    <p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel cand-panel"><span class="sw-plabel">the three ways to end</span>
    <div id="cands">${["up", "left", "diag"].map((d) => `<div class="cand" data-d="${d}"><span class="nm"></span><span class="ex"></span><span class="eq"></span></div>`).join("")}</div>
    <div id="cand-note"></div>
  </div>
  <div class="sw-panel code-panel"><span class="sw-plabel">edit distance(a, b)</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.ed { display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr); grid-template-areas: "grid cand" "grid code"; grid-template-rows: auto 1fr; gap: 14px; }
.grid-panel { grid-area: grid; } .cand-panel { grid-area: cand; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
#grid text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#grid .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); }
#grid .hdr { font-size: 16px; fill: var(--muted); }
#grid .hdr.on { fill: var(--ink); font-weight: 700; }
.cell { fill: var(--card); stroke: var(--line); stroke-width: 1; transition: fill .25s; }
.cell.filled { fill: var(--code); }
.cell.fresh { fill: var(--hl); }
.cell.path { fill: color-mix(in srgb, var(--accent) 20%, var(--card)); }
.cell.nb { stroke: var(--accent); stroke-width: 1.4; }
.cell.pick { fill: color-mix(in srgb, var(--accent) 26%, var(--card)); stroke: var(--accent); stroke-width: 2; }
.cell.cur { stroke: var(--accent); stroke-width: 3; }
.cell.cur.done { fill: var(--hl); }
#grid .val { font-size: 17px; font-weight: 600; fill: var(--ink); }
#grid .val.q { fill: var(--muted); }
#grid .add { font-size: 11.5px; font-weight: 700; fill: var(--ink); text-anchor: end; }
#grid .sw-callout-text { text-anchor: start; }
.sw-fast .cell { transition: none; }
.align-wrap { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 0 10px; padding: 4px 14px 12px; }
.alabel { grid-column: 1 / -1; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
.arows { display: grid; grid-template-rows: repeat(3, 28px); font: 12.5px ui-monospace, Menlo, monospace; color: var(--muted); align-items: center; }
#align { grid-column: 2; grid-row: 2; display: flex; gap: 4px; min-height: 84px; }
#align-empty { grid-column: 2; grid-row: 2; margin: 0; align-self: center; font-size: 13px; color: var(--muted); }
.acol { display: none; grid-template-rows: repeat(3, 28px); width: 36px; border: 1px solid var(--line); border-radius: 7px; font: 600 15px ui-monospace, "SF Mono", Menlo, monospace; text-align: center; align-items: center; }
.acol.slot { display: grid; border-style: dashed; }
.acol.shown { border-style: solid; }
.acol:not(.shown) span { visibility: hidden; }
.acol .op { font-size: 11.5px; height: 100%; display: grid; place-items: center; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); color: var(--muted); }
.acol.sub .op { background: color-mix(in srgb, var(--pos) 22%, var(--card)); color: var(--ink); }
.acol.del .op, .acol.ins .op { background: color-mix(in srgb, var(--neg) 18%, var(--card)); color: var(--ink); }
.acol.now { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.cand-panel { padding: 34px 12px 12px; }
#cands { display: grid; gap: 6px; }
.cand { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.2fr) minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 7px 9px; border: 1px solid var(--line); border-radius: 8px; font: 12.5px/1.3 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
.cand .nm { font-weight: 700; }
.cand .ex { color: var(--muted); }
.cand .eq { text-align: right; }
.cand.off { color: var(--muted); }
.cand.win { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--card)); }
#cand-note { margin: 10px 2px 0; font: 600 12.5px ui-monospace, Menlo, monospace; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; flex-direction: column; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre-wrap; }
.row .v { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; padding-left: 2ch; min-height: 0; }
.row .v:empty { display: none; }
@media (max-width: 820px) {
  .ed { grid-template-columns: minmax(0, 1fr); grid-template-areas: "grid" "cand" "code"; grid-template-rows: auto; }
  #grid .phase, #grid .sw-callout-text { font-size: 16px; }
  #grid .hdr { font-size: 18px; }
  #grid .val { font-size: 19px; }
  #grid .add { font-size: 13.5px; }
  .cand { grid-template-columns: minmax(0, 1fr) auto; }
  .cand .ex { grid-row: 2; }
}
`;

const checks = checked(check);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Edit distance",
  fig: "Fig 6",
  heading: "Edit distance, one cell at a time",
  intro: { title: `How many edits turn “${WORDS.a}” into “${WORDS.b}”?`, text: "Each cell takes the cheapest of three ways to finish: delete, insert, or match/substitute. Watch the table fill, then trace the answer back into an alignment." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole step · drag to scrub",
  legend: [
    { color: "var(--accent)", label: "the cell being computed · the traceback path" },
    { color: "var(--hl)", label: "just written" },
    { color: "var(--pos)", label: "substitution" },
    { color: "var(--neg)", label: "insertion or deletion" },
  ],
  caption: `Levenshtein distance from “${WORDS.a}” to “${WORDS.b}” by the standard dynamic program: D[i][j] is the distance between the first i letters of one word and the first j of the other, with cost 1 for an insertion, a deletion or a substitution and 0 for a match. The ${(WORDS.a.length + 1) * (WORDS.b.length + 1)}-cell table fills row by row, then ${r.ops.length} traceback steps recover one cheapest alignment, breaking ties diagonal first, then up, then left. Every number on the page comes from <code>model.mjs</code>. <code>build.mjs --check</code> compares every cell with a memo-free recursive brute force, compares the distance on 300 random pairs with an independent recursion over suffixes, and replays each traceback on its source word to confirm it produces the target at exactly the distance's cost.`,
  about: {
    lead: `Levenshtein distance counts the fewest single-letter insertions, deletions and substitutions that turn one word into another. Here a ${r.D.length} × ${r.D[0].length} table for “${WORDS.a}” → “${WORDS.b}” fills row by row, each cell from three neighbours, and a traceback from the corner recovers one cheapest alignment of ${r.distance} edits.`,
    proof: "<p><code>build.mjs --check</code> compares every cell of the table with a memo-free recursive brute force, here and for every pair of a/b words up to 4 letters. It compares the distance on 300 random word pairs with an independent top-down recursion over suffixes, and it replays every traceback on its source word to confirm that the edits produce the target and cost exactly the distance.</p>",
    facts: [
      ["words", `${WORDS.a} → ${WORDS.b}`],
      ["table", `${r.D.length} × ${r.D[0].length} = ${r.D.length * r.D[0].length} cells`],
      ["costs", "insert, delete, substitute 1 · match 0"],
      ["steps", `1 base case · ${r.steps.filter((s) => s.kind === "cell").length} cells · ${r.ops.length} traceback`],
      ["distance", String(r.distance)],
      ["alignment", ["match", "sub", "del", "ins"].map((o) => `${r.ops.filter((e) => e.op === o).length} ${o}`).join(" · ")],
    ],
    phases: [
      ["Fill row 0 and column 0", "D[0][j] = j and D[i][0] = i: turning a prefix into the empty word, or the empty word into a prefix, takes one edit per letter."],
      ["Look at the neighbours", "For cell (i, j), add 1 to the cell above (delete a[i]), 1 to the cell on the left (insert b[j]), and 0 or 1 to the cell up and left (match or substitute)."],
      ["Take the minimum", "D[i][j] is the smallest of the three candidates. Then move to the next cell in the row."],
      ["Where did D[i][j] come from?", "From the corner, find a neighbour whose candidate equals the cell's value, trying diagonal first, then up, then left."],
      ["Record the edit and move", "That neighbour names the edit: diagonal is a match or substitution, up a deletion, left an insertion. Write it into the alignment and step there."],
    ],
    read: ["Each cell holds the distance between the first i letters of the left word and the first j letters of the top word; the answer is the bottom-right corner.", "The alignment under the table is written right to left during the traceback: the source on top, the edit in the middle, the target below."],
    sections: [
      { title: "The table", html: `<pre>${["   " + ["ε", ...WORDS.b].join(" "), ...r.D.map((row, i) => `${i ? WORDS.a[i - 1] : "ε"}  ${row.join(" ")}`)].join("\n")}\n\n${r.ops.map((o) => o.ca ?? "-").join(" ")}\n${r.ops.map((o) => ({ match: "=", sub: "s", del: "d", ins: "i" })[o.op]).join(" ")}\n${r.ops.map((o) => o.cb ?? "-").join(" ")}</pre><p>ε is the empty prefix. Below the table is the alignment the traceback finds: s marks a substitution, d a deletion, i an insertion and = a match.</p>` },
      { title: "Why three neighbours are enough", note: true, html: "<p>Look at the last column of any alignment of two prefixes: either both last letters are aligned (a match or a substitution), or the last letter of the source is deleted, or the last letter of the target is inserted. Whatever comes before that column must itself be a cheapest alignment of shorter prefixes, which is already in the table. So each cell is the minimum of three numbers, and the whole table costs m × n steps instead of trying every alignment.</p>" },
      { title: "More than one answer", html: `<p>Several alignments can share the same cost. The traceback breaks ties diagonal first, then up, then left, so it shows one of them; other tie-breaking orders give different edits with the same total of ${r.distance}.</p>` },
      { title: "What is left out", html: '<ul class="sw-list"><li>Every edit costs 1; weighted costs (cheaper substitutions between similar letters, for example) change only the numbers added.</li><li>No transpositions: swapping two adjacent letters counts as two edits, not one as in Damerau–Levenshtein.</li><li>The whole table is kept; Hirschberg\'s method recovers an alignment in linear memory.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "edit-distance.html"), html);
console.log(`wrote edit-distance.html (${(html.length / 1024).toFixed(1)} KB)`);
