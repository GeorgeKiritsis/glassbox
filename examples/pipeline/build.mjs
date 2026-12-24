import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked, codePanel } from "../../kit/figure.mjs";
import { run, PROGRAM, INIT, MODES, SHOWN, STAGES, text, sources, dest } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function interpret() {
  const regs = Array(32).fill(0);
  for (const [r, v] of Object.entries(INIT.regs)) regs[r] = v;
  const mem = { ...INIT.mem };
  const used = [];
  for (const ins of PROGRAM) {
    const a = regs[ins.rs1];
    const b = ins.rs2 === undefined ? null : regs[ins.rs2];
    used.push(ins.op === "lw" ? [a] : [a, b]);
    if (ins.op === "lw") regs[ins.rd] = mem[a + ins.imm] ?? 0;
    else if (ins.op === "sw") mem[a + ins.imm] = b;
    else if (ins.op === "add") regs[ins.rd] = a + b;
    else if (ins.op === "sub") regs[ins.rd] = a - b;
    else if (ins.op === "or") regs[ins.rd] = a | b;
    regs[0] = 0;
  }
  return { regs, mem, used };
}

function producer(i, r) {
  for (let j = i - 1; j >= 0; j--) if (r && dest(PROGRAM[j]) === r) return j;
  return -1;
}

function predict(forwarding) {
  const id = [];
  PROGRAM.forEach((ins, i) => {
    let t = i ? id[i - 1] + 1 : 2;
    for (const r of sources(ins)) {
      const j = producer(i, r);
      if (j < 0) continue;
      const gap = forwarding ? (PROGRAM[j].op === "lw" ? 2 : 1) : 3;
      t = Math.max(t, id[j] + gap);
    }
    id.push(t);
  });
  const cycles = id[id.length - 1] + 3;
  return { cycles, stalls: cycles - (STAGES.length + PROGRAM.length - 1) };
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const isa = interpret();
  let reads = 0;
  for (const mode of Object.keys(MODES)) {
    const r = run(mode);
    const label = MODES[mode].label;
    for (let k = 0; k < 32; k++) if (r.regs[k] !== isa.regs[k]) fail(`${label}: x${k} is ${r.regs[k]}, the interpreter says ${isa.regs[k]}`);
    const addrs = new Set([...Object.keys(r.mem), ...Object.keys(isa.mem)]);
    for (const a of addrs) if ((r.mem[a] ?? 0) !== (isa.mem[a] ?? 0)) fail(`${label}: memory at ${a} differs from the interpreter`);
    console.log(`${label}: registers ${SHOWN.map((k) => `x${k}=${r.regs[k]}`).join(" ")} and memory equal an ISA-level interpreter`);

    const p = predict(r.forwarding);
    const n = PROGRAM.length;
    if (r.cycles.length !== p.cycles || r.stalls !== p.stalls) fail(`${label}: ${r.cycles.length} cycles and ${r.stalls} stalls, the hazards predict ${p.cycles} and ${p.stalls}`);
    console.log(`${label}: ${r.cycles.length} cycles = ${STAGES.length} + ${n} − 1 + ${r.stalls} stall${r.stalls === 1 ? "" : "s"}, the count the hazards predict`);

    PROGRAM.forEach((ins, i) => {
      const t = r.timeline[i];
      const idRead = t.ID[t.ID.length - 1];
      t.ops.forEach((o, k) => {
        reads++;
        if (o.value !== isa.used[i][k]) fail(`${label}: ${text(ins)} used x${o.reg} = ${o.value}, the interpreter read ${isa.used[i][k]}`);
        const j = producer(i, o.reg);
        if (j < 0) {
          if (o.from !== "ID/EX") fail(`${label}: ${text(ins)} forwarded x${o.reg}, which nothing wrote`);
          return;
        }
        const pj = r.timeline[j];
        const ready = PROGRAM[j].op === "lw" ? pj.MEM : pj.EX;
        if (o.from === "ID/EX" && pj.WB > idRead) fail(`${label}: ${text(ins)} read x${o.reg} in cycle ${idRead}, before ${text(PROGRAM[j])} wrote it in cycle ${pj.WB}`);
        if (o.from !== "ID/EX" && (o.by !== j || ready >= t.EX)) fail(`${label}: ${text(ins)} got x${o.reg} forwarded before ${text(PROGRAM[j])} had it`);
        if (!r.forwarding && o.from !== "ID/EX") fail(`${label}: a value was forwarded with forwarding off`);
      });
    });
  }
  console.log(`operands: each of the ${reads} register reads gets its producer's value, forwarded after it exists or read after it is written`);
  const again = JSON.stringify(run("on")) === JSON.stringify(run("on")) && JSON.stringify(run("off")) === JSON.stringify(run("off"));
  console.log(`determinism: ${again ? "two runs identical" : "runs differ"}`);
  if (!again) fail("determinism");
  if (fails.length) {
    for (const f of fails) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const body = `<div class="pp">
  <div class="sw-panel dp-panel">
    <div class="modes" role="group" aria-label="Forwarding">${Object.entries(MODES).map(([k, m]) => `<button data-mode="${k}" data-scenario="${k}" aria-pressed="false">${m.label}</button>`).join("")}</div>
    <div class="phase-line" id="phase"></div>
    <svg id="scene" viewBox="0 0 1000 490" role="img" aria-label="Five pipeline stages in a row, with the register file and data memory behind them"></svg>
    <svg id="dp" viewBox="0 0 360 586" role="img" aria-label="A five-stage pipeline datapath"></svg>
    <p class="sw-say" id="say" aria-live="polite"></p>
  </div>
  <div class="sw-panel diag-panel"><span class="sw-plabel">pipeline diagram · instructions × cycles</span><div class="diag-wrap"><table id="diag"><thead></thead><tbody></tbody></table></div></div>
  <div class="sw-panel regs-panel"><span class="sw-plabel">register file · memory</span><table id="regs"><tbody></tbody></table></div>
  ${codePanel("one clock cycle", ["", "", ""], { stacked: true })}
</div>`;

const css = `
.pp { display: grid; grid-template-columns: minmax(0, 2.25fr) minmax(0, 1fr); grid-template-areas: "dp dp" "diag code"; gap: 14px; }
.dp-panel { grid-area: dp; } .diag-panel { grid-area: diag; padding: 34px 12px 12px; } .regs-panel { display: none; grid-area: regs; padding: 34px 12px 12px; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
.phase-line { padding: 14px 16px 0; font: 600 14px ui-monospace, "SF Mono", Menlo, monospace; }
#dp { display: none; }
#scene text { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
#scene .stitle { font-size: 13px; font-weight: 700; fill: var(--ink); }
#scene .ftext { font-size: 14.2px; fill: var(--muted); text-anchor: middle; dominant-baseline: central; }
#scene .ftext.strong { fill: var(--ink); font-weight: 700; }
#scene .ftext.value { fill: var(--ink); }
#scene .iso-text { font-size: 15px; font-weight: 600; text-anchor: middle; dominant-baseline: central; }
.tray { fill: color-mix(in srgb, var(--ink) 5%, var(--card)); stroke: var(--line); }
.iso-face { stroke: var(--card); stroke-width: .8; stroke-linejoin: round; }
.iso-box.on .iso-face { stroke: var(--accent); stroke-width: 2.2; }
.trail { fill: none; stroke: var(--accent); stroke-width: 2.8; stroke-linejoin: round; }
#dp text { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
#dp .phase { font-size: 13px; font-weight: 600; fill: var(--ink); }
#dp .sname { font-size: 14px; font-weight: 700; fill: var(--ink); }
#dp .role { font-size: 11.5px; fill: var(--muted); }
#dp .lname { font-size: 11.5px; fill: var(--muted); }
#dp .lname.strong { fill: var(--ink); font-weight: 700; }
#dp .ins { font-size: 13.5px; font-weight: 700; fill: var(--ink); }
#dp .d { font-size: 12.5px; fill: var(--ink); }
#dp .d.soft { fill: var(--muted); }
.stage { fill: var(--card); stroke: var(--faint); stroke-width: 1.3; transition: fill .25s; }
.stage.empty { fill: var(--card); stroke: var(--line); stroke-dasharray: 4 4; }
.stage.bubble { fill: var(--mid); stroke: var(--faint); stroke-dasharray: 5 4; }
.stage.held { fill: color-mix(in srgb, var(--pos) 16%, var(--card)); stroke: var(--pos); }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.6; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
.latch { fill: var(--faint); transition: fill .25s; }
.latch.src { fill: var(--accent); }
.latch.bubble { fill: var(--mid); stroke: var(--ink); stroke-dasharray: 5 4; }
.wire { stroke: var(--faint); stroke-width: 1.6; }
.fwd { fill: none; stroke: var(--accent); stroke-width: 2.6; stroke-linejoin: round; opacity: 0; transition: opacity .25s; }
.fwd.on { opacity: 1; }
.fwd.past { opacity: .45; }
.arrow { fill: var(--accent); }
.modes { position: absolute; top: 6px; right: 10px; display: flex; gap: 4px; z-index: 2; }
.modes button { font: 600 12px ui-monospace, Menlo, monospace; height: 28px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; }
.modes button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
.diag-wrap { overflow-x: auto; }
#diag { border-collapse: separate; border-spacing: 2px; font: 11.5px/1 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#diag th { font-weight: 600; color: var(--muted); padding: 4px 3px; text-align: center; white-space: nowrap; }
#diag tbody th { text-align: left; color: var(--ink); padding-right: 10px; }
#diag tbody th small { display: block; margin-top: 3px; font-size: 11px; font-weight: 400; color: var(--muted); }
#diag thead th.now { color: var(--ink); background: var(--hl); border-radius: 5px; }
#diag td { width: 2.4em; min-width: 2.4em; height: 24px; text-align: center; border-radius: 5px; color: var(--ink); }
#diag td.on { background: color-mix(in srgb, var(--ink) 8%, var(--card)); }
#diag td.held { background: color-mix(in srgb, var(--pos) 24%, var(--card)); font-weight: 700; }
#diag td.now { box-shadow: inset 0 0 0 1.5px var(--accent); }
#diag tr.done th { color: var(--muted); }
#regs { width: 100%; border-collapse: collapse; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#regs th, #regs td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
#regs th { color: var(--muted); font-weight: 600; }
#regs td.n { color: var(--muted); }
#regs tr.changed { background: color-mix(in srgb, var(--accent) 16%, var(--card)); }
#regs tr.changed td.v { font-weight: 700; }
@media (max-width: 820px) {
  .pp { grid-template-columns: minmax(0, 1fr); grid-template-areas: "dp" "diag" "regs" "code"; }
  .regs-panel { display: block; }
  .phase-line, #scene { display: none; }
  #dp { display: block; }
  .modes { position: static; margin: 10px 10px 0; }
  #dp .phase { font-size: 13.5px; }
  #dp .lname { font-size: 12px; }
  #diag td { width: 2.6em; min-width: 2.6em; }
  #diag td.out, #diag th.out { display: none; }
}
`;

const checks = checked(check);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "iso.mjs"), join(kit, "player.mjs"), join(here, "scene.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Five-stage pipeline",
  fig: "Fig 10",
  heading: "A five-stage pipeline, one clock cycle at a time",
  intro: { title: "Seven instructions through IF, ID, EX, MEM and WB.", text: "Each cycle the hazard unit decides whether to stall, the forwarding unit picks the ALU inputs, then everything moves one stage. Switch forwarding off and count the extra stalls." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole cycle · switch forwarding above the datapath",
  hintTouch: "tap play to start, the arrows to step, switch forwarding above the datapath",
  legend: [
    { color: "var(--accent)", label: "the stage and value in use · a forwarding path" },
    { color: "var(--neg)", label: "a value in a register, in memory or on a wire" },
    { color: "var(--pos)", label: "stalled: held in place for a cycle" },
    { color: "var(--faint)", label: "pipeline registers between stages" },
  ],
  caption: `A classic five-stage in-order pipeline (IF fetch, ID decode and read registers, EX ALU, MEM data memory, WB write back) runs ${PROGRAM.length} RISC-V instructions: ${PROGRAM.map((p) => `<code>${text(p)}</code>`).join(", ")}, with x10 = 0x100, x11 = 3 and the word 5 at 0x100. There are no branches. The register file is written in the first half of a cycle and read in the second. With forwarding on, the forwarding unit feeds the ALU from the EX/MEM or MEM/WB pipeline register, and the hazard unit stalls only when an instruction uses a load's result right after the load. With forwarding off, ID stalls until every source has been written back. <code>build.mjs --check</code> runs both modes against an ISA-level interpreter (one instruction at a time, no pipeline) and compares every register, every memory word and every operand the ALU used; it predicts the cycle count from the dependences alone and compares it with the simulation; and it checks that no operand was forwarded before its producer had it or read from the register file before it was written.`,
  about: {
    lead: `A classic five-stage in-order pipeline runs ${PROGRAM.length} RISC-V instructions, one clock cycle at a time. The program has one load-use hazard and four instructions that need a value forwarded; switch forwarding off to see the stalls it saves.`,
    proof: "<p><code>build.mjs --check</code> runs both modes against an ISA-level interpreter that executes one instruction at a time with no pipeline, and compares every register, every memory word and every operand the ALU used. It predicts the cycle count from the dependences alone (5 + n − 1 + stalls) and compares it with the simulation, and it checks that no operand was forwarded before its producer had it, or read from the register file before it was written.</p>",
    facts: [
      ["pipeline", "5 stages, in order"],
      ["program", `${PROGRAM.length} RISC-V instructions`],
      ["inputs", "x10 = 0x100, x11 = 3, [0x100] = 5"],
      ["forwarding on", `${run("on").cycles.length} cycles · ${run("on").stalls} stall`],
      ["forwarding off", `${run("off").cycles.length} cycles · ${run("off").stalls} stalls`],
      ["ideal", `5 + ${PROGRAM.length} − 1 = ${4 + PROGRAM.length} cycles`],
    ],
    phases: [
      ["Hazard unit", "Looks at the instruction in ID. If a value it needs will not be ready in time, it holds IF and ID for a cycle and sends a bubble into EX."],
      ["Forwarding unit", "Picks each ALU input for the instruction in EX: the newest value from EX/MEM, then MEM/WB, otherwise what ID read from the register file."],
      ["Every stage works, clock edge", "WB writes a register, MEM reads or writes memory, EX computes, ID reads registers, IF fetches. Then each pipeline register captures its stage's output."],
    ],
    read: ["Each box is a stage with the instruction it holds this cycle; grey bars between them are the pipeline registers.", "The diagram below fills one column per cycle: a row is an instruction, an orange cell a cycle it spent held in place."],
    sections: [
      { title: "The program", html: `<pre>${PROGRAM.map((p, i) => `${String(i + 1).padStart(2)}  ${text(p)}`).join("\n")}</pre><p>The register file is written in the first half of a cycle and read in the second, so a value written in WB can be read in ID in the same cycle.</p>` },
      { title: "Why one stall even with forwarding", note: true, html: "<p>A load's value comes out of data memory at the end of MEM, but the next instruction needs it at the start of its EX, which is the same cycle. No wire can send a value back in time, so the hazard unit holds that instruction for one cycle and the value then reaches it from MEM/WB. A compiler avoids the stall by putting an independent instruction between the load and its use.</p>" },
      { title: "Without forwarding", html: "<p>A dependent instruction must wait in ID until its producer reaches WB: an adjacent dependence costs two stalls, a dependence one instruction apart costs one. That is where the 8 stalls come from: CPI 2.71 against 1.71 with forwarding.</p>" },
      { title: "What is left out", html: '<ul class="sw-list"><li>Branches and jumps, so there are no control hazards.</li><li>Caches and memory latency: every memory access takes one cycle.</li><li>Only lw, sw, add, sub and or are implemented.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "pipeline.html"), html);
console.log(`wrote pipeline.html (${(html.length / 1024).toFixed(1)} KB)`);
