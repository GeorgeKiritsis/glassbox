import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked, codePanel } from "../../kit/figure.mjs";
import { run, PROGRAM, PREDICTORS, PHT_SIZE, N, index } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");
const hex = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");

// Independent reference: the branch outcomes written as plain nested loops,
// and the predictors as named-state transition tables instead of arithmetic.
function referenceOutcomes() {
  const out = [];
  for (let i = 0; i < N; i++) {
    for (let j = 1; j <= N; j++) out.push({ pc: 0x14, taken: j < N });
    out.push({ pc: 0x1c, taken: i + 1 < N });
  }
  return out;
}
const TABLES = {
  two: {
    start: "WN",
    guess: { SN: false, WN: false, WT: true, ST: true },
    next: { SN: { T: "WN", N: "SN" }, WN: { T: "WT", N: "SN" }, WT: { T: "ST", N: "WN" }, ST: { T: "ST", N: "WT" } },
    code: { SN: 0, WN: 1, WT: 2, ST: 3 },
  },
  one: {
    start: "N",
    guess: { N: false, T: true },
    next: { N: { T: "T", N: "N" }, T: { T: "T", N: "N" } },
    code: { N: 0, T: 1 },
  },
};
function reference(kind) {
  const tb = TABLES[kind];
  const state = new Map();
  return referenceOutcomes().map(({ pc, taken }) => {
    const s = state.get(pc) ?? tb.start;
    const guess = tb.guess[s];
    const after = tb.next[s][taken ? "T" : "N"];
    state.set(pc, after);
    return { pc, taken, guess, correct: guess === taken, before: tb.code[s], after: tb.code[after] };
  });
}

function check() {
  const fails = [];
  const expect = { two: 1 + N + 1 + 1, one: 1 + N + (N - 1) + 2 };
  for (const kind of Object.keys(PREDICTORS)) {
    const r = run(kind);
    const ref = reference(kind);
    if (r.branches.length !== ref.length) fails.push(`${kind}: ${r.branches.length} branches, reference has ${ref.length}`);
    let same = true;
    r.branches.forEach((b, k) => {
      const x = ref[k];
      if (!x || b.pc !== x.pc || b.taken !== x.taken || b.guess !== x.guess || b.before !== x.before || b.after !== x.after) same = false;
    });
    if (!same) fails.push(`${kind}: guesses, outcomes or counters differ from the reference`);
    const misses = ref.filter((x) => !x.correct).length;
    if (r.misses !== misses) fails.push(`${kind}: ${r.misses} misses, reference ${misses}`);
    if (r.misses !== expect[kind]) fails.push(`${kind}: ${r.misses} misses, the loop analysis predicts ${expect[kind]}`);
    const perA = r.branches.filter((b) => b.name === "A" && !b.correct).length;
    const perB = r.branches.filter((b) => b.name === "B" && !b.correct).length;
    console.log(`${PREDICTORS[kind].label}: every guess, outcome and counter value of all ${r.branches.length} branches equals an independent state-table predictor; ${r.misses} mispredictions (A ${perA}, B ${perB}), as the loop analysis predicts`);
    for (const b of r.branches) {
      if (Math.floor(Number.parseInt(hex(b.pc).slice(2), 16) / 4) % 8 !== b.idx) fails.push(`${kind}: printed index arithmetic for ${hex(b.pc)}`);
      if (![b.av, b.bv, b.misses, b.before, b.after].every(Number.isFinite)) fails.push(`${kind}: non-finite value`);
    }
    if (r.regs.s !== N * ((N * (N - 1)) / 2)) fails.push(`${kind}: s = ${r.regs.s}`);
  }
  console.log(`program: the interpreter ends with s = ${run("two").regs.s} = ${N} × (0 + 1 + 2 + 3), i = j = ${N}`);
  const idxs = new Set(PROGRAM.filter((p) => p.branch).map((p) => index(p.pc)));
  console.log(`indexing: (0x14 >> 2) mod 8 = 5 and (0x1C >> 2) mod 8 = 7 checked from the printed hex; the two branches use different entries, so there is no aliasing`);
  if (idxs.size !== 2) fails.push("aliasing");
  const again = JSON.stringify(run("two")) === JSON.stringify(run("two")) && JSON.stringify(run("one")) === JSON.stringify(run("one"));
  console.log(`determinism: ${again ? "two runs identical" : "runs differ"}; all values finite`);
  if (!again) fails.push("determinism");
  if (fails.length) {
    for (const f of new Set(fails)) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  "e ← (PC >> 2) mod 8",
  "guess ← high bit of PHT[e]",
  "taken ← branch condition",
  "if guess ≠ taken: flush, refetch",
  "PHT[e] ← taken ? min(PHT[e]+1, 3) : max(PHT[e]−1, 0)",
];

const R2 = run("two");
const R1 = run("one");
const B = R2.branches.length;

const body = `<div class="bp">
  <div class="sw-panel fsm-panel"><span class="sw-plabel" id="fsm-lbl">the counter</span>
    <div class="kinds" role="group" aria-label="Predictor">${Object.entries(PREDICTORS).map(([k, p]) => `<button data-kind="${k}" data-scenario="${k}" aria-pressed="false">${p.label}</button>`).join("")}</div>
    <svg id="fsm" viewBox="0 0 560 290" role="img" aria-label="State machine of the predictor's counter"></svg>
    <p class="sw-say" id="say" aria-live="polite"></p>
    <div id="strip" class="strip" aria-label="Every branch so far"></div>
  </div>
  <div class="sw-panel prog-panel"><span class="sw-plabel">the program · two nested loops, ${N} × ${N}</span>
    <div class="regs" id="regs"></div>
    <table id="prog"><colgroup><col style="width:6ch"><col style="width:8ch"><col style="width:18ch"><col></colgroup><tbody></tbody></table>
  </div>
  <div class="sw-panel pht-panel"><span class="sw-plabel">pattern history table (PHT) · ${PHT_SIZE} entries</span>
    <table id="pht"><thead><tr><th>e</th><th>counter</th><th>state</th><th>used by</th></tr></thead><tbody></tbody></table>
  </div>
  ${codePanel("one branch", CODE, { stacked: false })}
  <div class="sw-panel curve-panel"><span class="sw-plabel">mispredictions so far · dashed: the other predictor on the same branches</span>
    <svg id="curve" viewBox="0 0 340 170" role="img" aria-label="Mispredictions so far for both predictors"></svg>
    <div class="ckey"><span class="k"><i class="solid"></i><span id="key-two"></span></span><span class="k"><i class="dash"></i><span id="key-one"></span></span></div>
  </div>
</div>`;

const mono = `ui-monospace, "SF Mono", Menlo, monospace`;
const css = `
.bp { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); grid-template-areas: "fsm prog" "fsm pht" "code curve"; gap: 14px; }
.fsm-panel { grid-area: fsm; padding-top: 34px; } .prog-panel { grid-area: prog; padding-top: 34px; } .pht-panel { grid-area: pht; padding-top: 34px; }
.code-panel { grid-area: code; } .curve-panel { grid-area: curve; padding-top: 30px; }
#fsm { display: block; width: 100%; height: auto; }
.kinds { position: absolute; top: 6px; right: 10px; display: flex; gap: 4px; }
.kinds button { font: 600 12px ${mono}; height: 28px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; }
.kinds button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
#fsm .band { stroke: none; transition: fill-opacity .25s; }
#fsm .band.nt { fill: var(--neg); fill-opacity: .07; } #fsm .band.t { fill: var(--pos); fill-opacity: .07; }
#fsm .band.lit { fill-opacity: .2; }
#fsm .bandlbl { font: 600 13px ${mono}; fill: var(--muted); text-anchor: middle; }
#fsm .arc { fill: none; stroke-width: 2; transition: opacity .25s; }
#fsm .arc.t { stroke: var(--pos); } #fsm .arc.nt { stroke: var(--neg); }
#fsm .head.t { fill: var(--pos); } #fsm .head.nt { fill: var(--neg); }
#fsm .arc.on { stroke: var(--accent); stroke-width: 3.5; } #fsm .head.on { fill: var(--accent); }
#fsm .dim { opacity: .3; }
#fsm .arclbl { font: 700 14px ${mono}; fill: var(--ink); text-anchor: middle; }
#fsm .state { fill: var(--card); stroke: var(--faint); stroke-width: 1.5; }
#fsm .state.cur { stroke: var(--ink); stroke-width: 2; }
#fsm .sval { font: 700 19px ${mono}; fill: var(--ink); text-anchor: middle; }
#fsm .sname { font: 13px ui-sans-serif, system-ui, sans-serif; fill: var(--muted); text-anchor: middle; }
#fsm .ring { fill: none; stroke: var(--accent); stroke-width: 3; }
.strip { display: flex; flex-wrap: wrap; gap: 10px 18px; padding: 6px 12px 12px; font: 12px/1 ${mono}; }
.strip .blk { display: grid; grid-template-rows: repeat(5, 20px); grid-auto-flow: column; grid-auto-columns: 22px; column-gap: 2px; }
.strip .blk .rl { grid-column: 1; color: var(--muted); align-self: center; padding-right: 6px; width: 7ch; }
.strip .blk { grid-template-columns: 7ch; }
.strip .col { display: contents; }
.strip .col span { display: grid; place-items: center; border-radius: 4px; }
.strip .no { color: var(--muted); }
.strip .gs.t, .strip .gs.nt { color: var(--ink); }
.strip .ac.t { background: color-mix(in srgb, var(--pos) 30%, var(--card)); }
.strip .ac.nt { background: color-mix(in srgb, var(--neg) 26%, var(--card)); }
.strip .rs.miss { font-weight: 700; outline: 2px solid var(--ink); outline-offset: -2px; }
.strip .col.now span { box-shadow: inset 0 0 0 2px var(--accent); }
.regs { font: 12.5px ${mono}; color: var(--muted); padding: 0 12px 6px; }
#prog, #pht { width: calc(100% - 16px); margin: 0 8px 10px; border-collapse: collapse; font: 12.5px/1.3 ${mono}; font-variant-numeric: tabular-nums; }
#prog { table-layout: fixed; } #prog td { padding: 4px 6px; white-space: nowrap; }
#prog .pc, #prog .lb { color: var(--muted); }
#prog .says { color: var(--muted); white-space: normal; }
#prog .mk { display: block; font-weight: 600; color: var(--ink); } #prog .mk:empty { display: none; }
#prog tr.now { background: var(--hl); } #prog tr.now td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
#prog tr.now .says, #prog tr.now .pc { color: var(--ink); }
#prog tr.guess td { background: color-mix(in srgb, var(--accent) 12%, var(--card)); }
#prog tr.flush td.asm, #prog tr.flush .st { text-decoration: line-through; }
#prog tr.real td { background: color-mix(in srgb, var(--accent) 12%, var(--card)); }
#pht th { text-align: left; color: var(--muted); font-weight: 600; padding: 3px 6px; }
#pht td { padding: 3px 6px; }
#pht .bits { font-weight: 700; white-space: nowrap; }
#pht .e, #pht .mean, #pht .who { color: var(--muted); }
#pht tr.idle td { color: var(--muted); }
#pht tr.idle .bits { font-weight: 400; }
#pht tr.now { background: var(--hl); } #pht tr.now td { color: var(--ink); } #pht tr.now td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
#curve { display: block; width: 100%; height: auto; }
#curve .curve.other { stroke-dasharray: 5 4; stroke: var(--muted); }
#curve .dot.other { fill: var(--muted); }
.ckey { display: flex; gap: 16px; padding: 0 12px 10px; font: 12.5px ${mono}; color: var(--muted); }
.ckey .k.sel { color: var(--ink); font-weight: 600; }
.ckey i { display: inline-block; width: 22px; height: 0; vertical-align: middle; margin-right: 6px; border-top: 2px solid var(--ink); }
.ckey i.dash { border-top: 2px dashed var(--muted); }
@media (max-width: 820px) {
  .bp { grid-template-columns: minmax(0, 1fr); grid-template-areas: "fsm" "prog" "pht" "code" "curve"; }
  .kinds { position: static; margin: 0 12px 6px; }
  #fsm .bandlbl { font-size: 19px; } #fsm .arclbl { font-size: 20px; } #fsm .sval { font-size: 24px; } #fsm .sname { font-size: 18px; } #fsm .sw-callout-text { font-size: 19px; }
  #prog { table-layout: auto; } #prog .says { white-space: normal; } #prog col { width: auto !important; }
}
`;

const checks = checked(check);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "2-bit branch predictor",
  fig: "Fig 14",
  heading: "A 2-bit branch predictor, one branch at a time",
  intro: { title: "A predictor guessing the branches of two nested loops.", text: "Each branch looks up a 2-bit counter, guesses, learns the truth and nudges the counter. Watch a loop exit miss once without flipping the guess, then switch to 1-bit and watch it miss twice." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole branch · switch predictor at the top right",
  hintTouch: "tap play to start, the arrows to step, switch predictor above the diagram",
  legend: [
    { color: "var(--pos)", label: "taken (T)" },
    { color: "var(--neg)", label: "not taken (N)" },
    { color: "var(--accent)", label: "in use now: the counter, its transition, the fetch path" },
  ],
  caption: `A ${PHT_SIZE}-entry table of 2-bit saturating counters, indexed by PC bits 4..2, predicts the ${B} branches of two nested ${N}-iteration loops. Counters start at 01 (weakly not taken). The 1-bit predictor starts at 0.`,
  about: {
    lead: `A ${PHT_SIZE}-entry pattern history table of 2-bit saturating counters predicts every conditional branch of a small program with two nested loops of ${N} iterations: ${B} dynamic branches. The 2-bit predictor mispredicts ${R2.misses} of them, the 1-bit predictor ${R1.misses}.`,
    proof: `<p><code>build.mjs --check</code> rebuilds the ${B} branch outcomes from plain nested loops, without the interpreter, and runs each predictor as a named-state table (SN, WN, WT, ST) instead of min/max arithmetic. It compares every guess, outcome and counter value, checks the misprediction counts against the loop analysis below, redoes the printed index arithmetic, and checks that the program's sum is right.</p>`,
    facts: [
      ["table", `${PHT_SIZE} entries · index e = (PC >> 2) mod ${PHT_SIZE}`],
      ["2-bit counter", "00 strongly not taken · 01 weakly not taken · 10 weakly taken · 11 strongly taken; guess taken when the high bit is 1"],
      ["start", "every 2-bit counter at 01, every 1-bit entry at 0"],
      ["program", `two nested loops of ${N}: branch A at 0x14 (inner), B at 0x1C (outer), ${B} branches in all`],
      ["2-bit", `${R2.misses} mispredicted · ${Math.round((100 * (B - R2.misses)) / B)}% right`],
      ["1-bit", `${R1.misses} mispredicted · ${Math.round((100 * (B - R1.misses)) / B)}% right`],
    ],
    phases: [
      ["Index", "The fetch stage only knows the branch's address. Bits 4..2 of the PC pick one of the 8 counters."],
      ["Guess", "The counter's high bit is the guess. Fetch continues along the guessed path straight away."],
      ["Resolve", "A few cycles later the branch executes and its condition gives the real direction."],
      ["Compare", "If the guess was wrong, everything fetched on the guessed path is flushed and fetch restarts on the right one."],
      ["Update", "Taken adds 1, not taken subtracts 1, stopping at 00 and 11."],
    ],
    read: [
      "The state machine shows the counter of the branch being predicted. Arrows above are the taken transitions, arrows below the not-taken ones; the green ring is the current state.",
      "The strip under it lists every branch so far: which one, the guess, the real outcome, and a boxed ✗ for each misprediction.",
      "In the program, the green row is what was fetched on the guess; it is struck through when the guess was wrong.",
    ],
    sections: [
      { title: "Why two bits beat one", note: true, html: `<p>A loop's back edge goes T T T N, then T T T N again. A 1-bit predictor remembers only the last outcome, so it misses at the exit (it says T, the branch says N) and again on the next entry (it says N, the branch says T): two misses per run of the loop. A 2-bit counter at 11 only drops to 10 at the exit, which still guesses taken, so the next entry is right: one miss per run. Here the inner branch A runs ${N} times; after warm-up the 2-bit predictor misses it ${N} times and the 1-bit one ${2 * N - 1} times.</p>` },
      { title: "What is left out", html: `<ul class="sw-list"><li>Real tables have thousands of entries and are often combined with global history (gshare, TAGE) to catch patterns a single counter cannot, such as T N T N.</li><li>There is no branch target buffer: the target address is taken as known.</li><li>No timing: a misprediction is counted, not charged in cycles.</li><li>The two branches here never share a table entry; in a real table two branches can alias to the same counter.</li></ul>` },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "branch-predictor.html"), html);
console.log(`wrote branch-predictor.html (${(html.length / 1024).toFixed(1)} KB)`);
