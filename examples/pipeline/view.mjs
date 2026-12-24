import { el, set, narrate, readout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, PROGRAM, MODES, SHOWN, STAGES, LATCHES, PHASES, text, meaning, sources, dest } from "./model.mjs";

const GLOSSARY = {
  "pipeline register": "A latch between two stages. At each clock edge it captures what the stage before it produced, for the stage after it.",
  "hazard unit": "The logic in ID that stops an instruction from going on when a value it needs will not be ready in time.",
  forwarding: "Wiring a result from a pipeline register straight back to the ALU inputs, before it has been written to the register file.",
  bubble: "An empty slot sent into EX while ID stalls. It moves down the pipeline and does no work.",
  stall: "Holding instructions in their stages for a cycle because a value is not ready.",
  "load-use hazard": "An instruction uses the register that the load just before it writes. The loaded value only exists after MEM, too late even for forwarding.",
  "register file": "The 32 registers. Written in the first half of a cycle and read in the second, so a value written in WB can be read in ID in the same cycle.",
  cpi: "Cycles per instruction. An ideal pipeline approaches 1 once it is full.",
};

const fmtv = (v) => (v >= 256 ? "0x" + v.toString(16).toUpperCase() : String(v));
const name = (i) => text(PROGRAM[i]);
const sym = { add: "+", sub: "−", or: "|", and: "&" };
const TITLES = ["hazard unit: stall or go?", "forwarding unit: ALU inputs", "stages work, clock ticks"];
const ROLES = [["fetch", "fetch"], ["read registers", "decode"], ["compute", "compute"], ["access memory", "memory"], ["write register", "write"]];

function main() {
  const root = document.querySelector(".sw-card");
  let mode = "on";
  let result = run(mode);
  const n = PROGRAM.length;

  const svg = document.getElementById("dp");
  const phaseText = el("text", { class: "phase" }, svg);
  const defs = el("defs", {}, svg);
  const marker = el("marker", { id: "head", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto-start-reverse" }, defs);
  el("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" }, marker);
  const gWires = el("g", {}, svg);
  const gFwd = el("g", {}, svg);
  const gBlocks = el("g", {}, svg);
  const wires = Array.from({ length: 8 }, () => el("line", { class: "wire" }, gWires));
  const fwd = { "EX/MEM": [0, 1].map(() => el("path", { class: "fwd", "marker-end": "url(#head)" }, gFwd)), "MEM/WB": [0, 1].map(() => el("path", { class: "fwd", "marker-end": "url(#head)" }, gFwd)) };
  const stages = STAGES.map((s) => {
    const g = el("g", {}, gBlocks);
    const id = "st" + s;
    return {
      rect: el("rect", { rx: 9, class: "stage", id }, g),
      ring: el("rect", { rx: 12, class: "ring" }, g),
      name: el("text", { class: "sname", text: s }, g),
      role: el("text", { class: "role" }, g),
      ins: el("text", { class: "ins", "data-on": id }, g),
      d1: el("text", { class: "d", "data-on": id }, g),
      d2: el("text", { class: "d", "data-on": id }, g),
    };
  });
  const latches = LATCHES.map((l) => ({ rect: el("rect", { rx: 3, class: "latch" }, gBlocks), label: el("text", { class: "lname", text: l }, gBlocks) }));

  let vertical = null;
  let entry = [];
  function place(v) {
    if (v === vertical) return;
    vertical = v;
    if (!v) {
      svg.setAttribute("viewBox", "0 0 820 262");
      set(phaseText, { x: 16, y: 26 });
      const bw = 142;
      const unit = 164;
      stages.forEach((s, i) => {
        const x = 16 + i * unit;
        set(s.rect, { x, y: 76, width: bw, height: 100 });
        set(s.ring, { x: x - 4, y: 72, width: bw + 8, height: 108 });
        set(s.name, { x: x + bw / 2, y: 48, "text-anchor": "middle" });
        set(s.role, { x: x + bw / 2, y: 64, "text-anchor": "middle", text: ROLES[i][0] });
        set(s.ins, { x: x + 10, y: 104 });
        set(s.d1, { x: x + 10, y: 132 });
        set(s.d2, { x: x + 10, y: 155 });
      });
      latches.forEach((l, j) => {
        const x = 16 + j * unit + bw + 5;
        set(l.rect, { x, y: 68, width: 14, height: 116 });
        set(l.label, { x: x + 7, y: 60, "text-anchor": "middle" });
        set(wires[2 * j], { x1: x - 5, y1: 126, x2: x, y2: 126 });
        set(wires[2 * j + 1], { x1: x + 14, y1: 126, x2: x + 19, y2: 126 });
      });
      const ex = 16 + 2 * unit;
      entry = [ex + 30, ex + 66];
      const src = { "EX/MEM": [16 + 2 * unit + bw + 12, 216], "MEM/WB": [16 + 3 * unit + bw + 12, 246] };
      for (const [k, paths] of Object.entries(fwd)) {
        const [sx, y] = src[k];
        paths.forEach((p, o) => p.setAttribute("d", `M${sx},184 V${y} H${entry[o]} V182`));
      }
    } else {
      svg.setAttribute("viewBox", "0 0 360 586");
      set(phaseText, { x: 6, y: 20 });
      const bw = 226;
      const unit = 112;
      const x = 64;
      stages.forEach((s, i) => {
        const y = 36 + i * unit;
        set(s.rect, { x, y, width: bw, height: 84 });
        set(s.ring, { x: x - 4, y: y - 4, width: bw + 8, height: 92 });
        set(s.name, { x: 6, y: y + 24, "text-anchor": "start" });
        set(s.role, { x: 6, y: y + 42, "text-anchor": "start", text: ROLES[i][1] });
        set(s.ins, { x: x + 10, y: y + 25 });
        set(s.d1, { x: x + 10, y: y + 50 });
        set(s.d2, { x: x + 10, y: y + 71 });
      });
      latches.forEach((l, j) => {
        const y = 36 + j * unit + 84 + 9;
        set(l.rect, { x, y, width: bw, height: 10 });
        set(l.label, { x: 6, y: y + 9, "text-anchor": "start" });
        set(wires[2 * j], { x1: x + bw / 2, y1: y - 9, x2: x + bw / 2, y2: y });
        set(wires[2 * j + 1], { x1: x + bw / 2, y1: y + 10, x2: x + bw / 2, y2: y + 19 });
      });
      const ey = 36 + 2 * unit;
      entry = [ey + 26, ey + 56];
      const src = { "EX/MEM": [36 + 2 * unit + 98, 314], "MEM/WB": [36 + 3 * unit + 98, 342] };
      for (const [k, paths] of Object.entries(fwd)) {
        const [sy, xx] = src[k];
        paths.forEach((p, o) => p.setAttribute("d", `M${x + bw},${sy} H${xx} V${entry[o]} H${x + bw + 6}`));
      }
    }
  }

  const thead = document.querySelector("#diag thead");
  const tbody = document.querySelector("#diag tbody");
  let heads = [];
  let rows = [];
  function buildDiagram() {
    const N = result.cycles.length;
    thead.innerHTML = `<tr><th></th>${Array.from({ length: N }, (_, c) => `<th>${c + 1}</th>`).join("")}</tr>`;
    heads = [...thead.querySelectorAll("th")].slice(1);
    tbody.textContent = "";
    rows = PROGRAM.map((ins) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<th>${text(ins)}<small>${meaning(ins)}</small></th>` + Array.from({ length: N }, () => "<td></td>").join("");
      tbody.appendChild(tr);
      return { tr, cells: [...tr.querySelectorAll("td")] };
    });
  }
  buildDiagram();

  const regBody = document.querySelector("#regs tbody");
  const regRows = {};
  for (const k of SHOWN) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>x${k}</th><td class="v"></td><td class="n"></td>`;
    regBody.appendChild(tr);
    regRows["x" + k] = { tr, v: tr.querySelector(".v"), n: tr.querySelector(".n") };
  }
  const addrs = Object.keys(result.cycles[0].memBefore).map(Number);
  for (const a of addrs) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>[${fmtv(a)}]</th><td class="v"></td><td class="n"></td>`;
    regBody.appendChild(tr);
    regRows["m" + a] = { tr, v: tr.querySelector(".v"), n: tr.querySelector(".n") };
  }

  const modeBtns = [...document.querySelectorAll("[data-mode]")];
  const code = [...document.querySelectorAll("#code .row")];
  const codeText = code.map((r) => r.querySelector("code"));
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const regs = (list) => [...new Set(list.filter((r) => r))].map((r) => "x" + r).join(", ");
  const writer = (cy, stage, r) => {
    const s = cy.occ[stage];
    return s && !s.bubble && r && dest(PROGRAM[s.i]) === r ? s.i : -1;
  };

  function compute(cy) {
    const ex = cy.occ.EX;
    if (!ex || ex.bubble) return "";
    const ins = PROGRAM[ex.i];
    const [a, b] = cy.ops.map((o) => fmtv(o.value));
    if (ins.op === "lw" || ins.op === "sw") return `${a} + ${ins.imm} = ${fmtv(cy.addr)}`;
    return `${a} ${sym[ins.op]} ${b} = ${fmtv(cy.result)}`;
  }

  function memLine(cy) {
    const m = cy.occ.MEM;
    if (!m || m.bubble) return "";
    if (!cy.access) return "";
    return cy.access.kind === "load" ? `load ${cy.access.value} from ${fmtv(cy.access.addr)}` : `store ${cy.access.value} to ${fmtv(cy.access.addr)}`;
  }

  function story(cy, ph) {
    const on = result.forwarding;
    const last = cy.c === result.cycles.length;
    if (ph === 0) {
      const id = cy.occ.ID;
      if (!id) {
        return cy.c === 1
          ? { what: `Cycle 1: IF fetches ${name(0)}. The other stages are still empty.`, why: "One instruction enters per cycle, so after five cycles all five stages are busy, each with a different instruction." }
          : { what: "ID is empty: every instruction is past decode, so the [[hazard unit]] has nothing to check.", why: "The pipeline is draining. The last instructions still have to move through the later stages." };
      }
      if (cy.stall) {
        const w = cy.waits[0];
        if (on) {
          return {
            what: `${name(id.i)} in ID needs x${w.reg}, but ${name(w.i)} in EX only gets it from memory in MEM. [[Stall]]: ID holds it, IF waits behind it, and next cycle EX gets a [[bubble]].`,
            why: "A [[load-use hazard]]: even [[forwarding]] can't send a value back before it exists, so one stall is unavoidable.",
          };
        }
        return {
          what: `${name(id.i)} in ID needs x${w.reg}, but ${name(w.i)} in ${w.stage} has not written it back yet. [[Stall]]: ID holds it, IF waits behind it, and next cycle EX gets a [[bubble]].`,
          why: "Without [[forwarding]], a value is usable only once WB writes it to the [[register file]], so ID has to wait.",
        };
      }
      const src = sources(PROGRAM[id.i]).filter((r) => r);
      const inflight = src.map((r) => ({ r, ex: writer(cy, "EX", r), mem: writer(cy, "MEM", r), wb: writer(cy, "WB", r) }));
      const fly = inflight.find((f) => f.ex >= 0 || f.mem >= 0);
      const wb = inflight.find((f) => f.wb >= 0 && f.ex < 0 && f.mem < 0);
      return {
        what: `${name(id.i)} in ID reads ${regs(src)}. The [[hazard unit]] lets it go: no stall.`,
        why: fly
          ? `x${fly.r} is not in the register file yet, but ${name(fly.ex >= 0 ? fly.ex : fly.mem)} has it ready in time for the forwarding unit.`
          : wb
            ? `${name(wb.wb)} writes x${wb.r} in WB this cycle, first half. ID reads in the second half, so it gets the new value.`
            : "No instruction ahead of it in the pipeline writes these registers, so the register file is up to date.",
      };
    }
    if (ph === 1) {
      const ex = cy.occ.EX;
      if (!ex) return { what: last || cy.c > 3 ? "EX is empty: no instruction is left to execute." : "EX is still empty while the pipeline fills.", why: "The forwarding unit only acts when an instruction in EX needs operands." };
      if (ex.bubble) {
        return {
          what: "EX holds the [[bubble]] from last cycle's stall. It does no work, and there is nothing to forward.",
          why: "That empty slot is the price of the stall: it travels on to WB, a cycle in which no instruction finishes.",
        };
      }
      const f = cy.ops.filter((o) => o.from !== "ID/EX");
      const uniq = f.filter((o, k) => f.findIndex((p) => p.reg === o.reg) === k);
      if (uniq.length) {
        const one = uniq[0];
        return {
          what: `${name(ex.i)} in EX takes ${uniq.map((o) => `x${o.reg} = ${fmtv(o.value)} from ${o.from}`).join(" and ")}${f.length > uniq.length ? " for both operands" : ""}, not the value ID read.`,
          why: one.from === "EX/MEM"
            ? `[[Forwarding]]: ${name(one.by)} computed it one cycle ago. It sits in the EX/MEM [[pipeline register]], wired straight back to the ALU.`
            : `[[Forwarding]]: ${name(one.by)} ${PROGRAM[one.by].op === "lw" ? "loaded it" : "computed it"} and it is in MEM/WB, on its way to the [[register file]], which still says x${one.reg} = ${fmtv(cy.write.old)}.`,
        };
      }
      return {
        what: `${name(ex.i)} in EX uses ${cy.ops.map((o) => `x${o.reg} = ${fmtv(o.value)}`).join(", ")}, the value${new Set(cy.ops.map((o) => o.reg)).size > 1 ? "s" : ""} ID read last cycle.`,
        why: on ? "Nothing ahead of it was still producing these registers when ID read them, so no forwarding is needed." : "[[Forwarding]] is off, so operands always come from the register file. The stalls made sure it was up to date.",
      };
    }
    const parts = [];
    const c = compute(cy);
    if (c) parts.push(`EX: ${c}.`);
    const m = memLine(cy);
    if (m) parts.push(`MEM: ${m}.`);
    if (cy.write) parts.push(`WB: x${cy.write.reg} ← ${fmtv(cy.write.value)}.`);
    else if (cy.occ.WB && !cy.occ.WB.bubble) parts.push(`WB: ${name(cy.occ.WB.i)} writes no register.`);
    if (!parts.length) parts.push(`IF fetches ${name(cy.occ.IF.i)}.`);
    return {
      what: parts.join(" ") + (cy.stall ? " IF and ID hold." : ""),
      why: last
        ? `Done: ${n} instructions in ${result.cycles.length} cycles = 5 + ${n} − 1 + ${result.stalls} stall${result.stalls === 1 ? "" : "s"}, [[CPI]] ${(result.cycles.length / n).toFixed(2)}.`
        : cy.stall
          ? "When the clock ticks, the stalled instructions stay where they are, ID/EX captures a [[bubble]] for EX, and everything ahead moves on."
          : "When the clock ticks, every [[pipeline register]] captures its stage's output, and each instruction moves one stage on.",
    };
  }

  const CODE = {
    on: ["stall ← ID reads the rd of a load in EX", "a, b ← newest of EX/MEM, MEM/WB, else what ID read", "every stage works; pipeline registers capture"],
    off: ["stall ← ID reads an rd still in EX or MEM", "a, b ← what ID read (no forwarding)", "every stage works; pipeline registers capture"],
  };

  function render(s) {
    place(s.narrow);
    const C = result.cycles;
    const cy = C[s.step];
    const ph = s.phase;
    phaseText.textContent = `cycle ${cy.c} · ${TITLES[ph]}`;

    STAGES.forEach((st, k) => {
      const o = cy.occ[st];
      const S = stages[k];
      const held = cy.stall && (st === "IF" || st === "ID");
      S.rect.setAttribute("class", "stage" + (!o ? " empty" : o.bubble ? " bubble" : held ? " held" : ""));
      S.d1.setAttribute("class", "d");
      S.d2.setAttribute("class", "d");
      if (!o) {
        S.ins.textContent = "";
        S.d1.textContent = "empty";
        S.d1.setAttribute("class", "d soft");
        S.d2.textContent = "";
        return;
      }
      if (o.bubble) {
        S.ins.textContent = "bubble";
        S.d1.textContent = "no work";
        S.d1.setAttribute("class", "d soft");
        S.d2.textContent = "";
        return;
      }
      const ins = PROGRAM[o.i];
      S.ins.textContent = text(ins);
      let d1 = "";
      let d2 = "";
      if (st === "IF") {
        d1 = `pc = ${4 * o.i}`;
        d2 = held ? "held: stall" : "";
      } else if (st === "ID") {
        const src = sources(ins).filter((r) => r);
        if (held) {
          d1 = `needs ${regs(cy.waits.map((w) => w.reg))}`;
          d2 = "stall: not ready";
        } else if (ph < 2) d1 = `reads ${regs(src)}`;
        else {
          d1 = cy.read.filter((r, k2) => cy.read.findIndex((q) => q.reg === r.reg) === k2).map((r) => `x${r.reg}=${fmtv(r.value)}`).join(" ");
          const stale = src.filter((r) => writer(cy, "EX", r) >= 0 || writer(cy, "MEM", r) >= 0);
          d2 = stale.length ? `stale: ${regs(stale)}` : "";
          if (stale.length) S.d2.setAttribute("class", "d soft");
        }
      } else if (st === "EX") {
        if (ph === 0) d1 = `operands ${regs(sources(ins))}`;
        else {
          const shown = cy.ops.filter((q, k2) => cy.ops.findIndex((p) => p.reg === q.reg) === k2);
          const tag = (q) => `x${q.reg}=${fmtv(q.value)} ← ${q.from === "ID/EX" ? "ID" : q.from}`;
          if (ph === 1) {
            d1 = tag(shown[0]);
            d2 = shown[1] ? tag(shown[1]) : "";
          } else {
            d1 = compute(cy);
            d2 = ins.op === "sw" ? `store data ${fmtv(cy.store)}` : ins.op === "lw" ? "address" : "";
          }
        }
      } else if (st === "MEM") {
        d1 = ins.op === "lw" ? `load [${fmtv(cy.access.addr)}]` : ins.op === "sw" ? `store [${fmtv(cy.access.addr)}]` : "no memory access";
        d2 = ins.op === "lw" || ins.op === "sw" ? (ph < 2 ? "" : ins.op === "lw" ? `→ ${cy.access.value}` : `← ${cy.access.value}`) : `carries ${fmtv(cy.memValue)}`;
      } else {
        d1 = dest(ins) ? `writes x${ins.rd}` : "no register to write";
        d2 = ph === 2 && cy.write ? `x${cy.write.reg} ← ${fmtv(cy.write.value)}` : "";
      }
      S.d1.textContent = d1;
      S.d2.textContent = d2;
    });

    const ringOn = (st) => {
      if (ph === 0) return st === "ID" ? Boolean(cy.occ.ID) : cy.waits.some((w) => w.stage === st);
      if (ph === 1) return st === "EX" && Boolean(cy.occ.EX);
      return (st === "EX" && cy.occ.EX && !cy.occ.EX.bubble) || (st === "WB" && Boolean(cy.write));
    };
    STAGES.forEach((st, k) => stages[k].ring.setAttribute("class", "ring" + (ringOn(st) ? " on" : "")));

    const used = new Set();
    if (cy.ops && ph >= 1) cy.ops.forEach((o, k) => o.from !== "ID/EX" && used.add(`${o.from}:${k}`));
    for (const [k, paths] of Object.entries(fwd)) {
      paths.forEach((p, o) => p.setAttribute("class", "fwd" + (used.has(`${k}:${o}`) ? (ph === 1 ? " on" : " on past") : "")));
    }
    latches.forEach((l, j) => l.rect.setAttribute("class", "latch" + (ph === 1 && [...used].some((u) => u.startsWith(LATCHES[j] + ":")) ? " src" : "")));
    set(latches[1].label, { text: cy.stall && ph === 2 ? "bubble" : LATCHES[1], class: cy.stall && ph === 2 ? "lname strong" : "lname" });
    if (cy.stall && ph === 2) latches[1].rect.setAttribute("class", "latch bubble");

    const N = C.length;
    const lo = Math.max(0, Math.min(s.step - 3, N - 6));
    heads.forEach((h, c) => {
      h.className = (c === s.step ? "now" : "") + (c < lo || c >= lo + 6 ? " out" : "");
    });
    rows.forEach((r, i) => {
      let done = false;
      r.cells.forEach((td, c) => {
        const g = c <= s.step ? result.grid[i][c] : null;
        td.textContent = g ? g.stage : "";
        td.className = (g ? (g.stall ? "held" : "on") : "") + (c === s.step && g ? " now" : "") + (c < lo || c >= lo + 6 ? " out" : "");
        if (g && g.stage === "WB" && (c < s.step || ph === 2)) done = true;
      });
      r.tr.className = done ? "done" : "";
    });

    const R = ph < 2 ? cy.regsBefore : cy.regsAfter;
    const M = ph < 2 ? cy.memBefore : cy.memAfter;
    for (const k of SHOWN) {
      const row = regRows["x" + k];
      const w = ph === 2 && cy.write && cy.write.reg === k;
      row.v.textContent = w ? `${fmtv(cy.write.old)} → ${fmtv(cy.write.value)}` : fmtv(R[k]);
      const by = PROGRAM.findIndex((ins) => dest(ins) === k);
      const arriving = ph < 2 && cy.write && cy.write.reg === k;
      const written = C.slice(0, s.step + (ph === 2 ? 1 : 0)).some((c) => c.write && c.write.reg === k);
      row.n.textContent = by < 0 ? "input" : arriving ? `${fmtv(cy.write.value)} arriving in WB` : written ? `from ${PROGRAM[by].op}` : "not written yet";
      row.tr.className = w ? "changed" : "";
    }
    for (const a of addrs) {
      const row = regRows["m" + a];
      const w = ph === 2 && cy.access && cy.access.kind === "store" && cy.access.addr === a;
      row.v.textContent = w ? `${cy.access.old} → ${cy.access.value}` : String(M[a]);
      row.n.textContent = "memory";
      row.tr.className = w ? "changed" : "";
    }

    modeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));

    const ex = cy.occ.EX;
    const text0 = !cy.occ.ID ? "ID empty" : cy.stall ? `stall: x${cy.waits[0].reg} not ready` : "no stall";
    const text1 = !ex ? "EX empty" : ex.bubble ? "EX holds a bubble" : cy.ops.map((o) => `x${o.reg}=${fmtv(o.value)} (${o.from === "ID/EX" ? "ID" : o.from})`).join(", ");
    const text2 = [compute(cy), cy.write ? `x${cy.write.reg} ← ${fmtv(cy.write.value)}` : ""].filter(Boolean).join(" · ") || "fetch";
    const texts = [text0, text1, text2];
    code.forEach((row, k) => {
      codeText[k].textContent = CODE[mode][k];
      row.classList.toggle("on", k === ph);
      vals[k].textContent = k <= ph ? texts[k] : "";
    });

    narrate(say, story(cy, ph), GLOSSARY);

    const retired = ph === 2 ? cy.retired : s.step ? C[s.step - 1].retired : 0;
    readout(out, [MODES[mode].label, `cycle ${cy.c}/${N}`, `retired ${retired}/${n}`, `stalls ${cy.stalls}`]);
  }

  render.facts = (s) => {
    const cy = result.cycles[s.step];
    const R = s.phase < 2 ? cy.regsBefore : cy.regsAfter;
    const facts = [
      { node: out, text: `cycle ${s.step + 1}/${result.cycles.length}`, what: "cycle counter" },
      { node: out, text: `stalls ${result.cycles.slice(0, s.step + 1).filter((c) => c.stall).length}`, what: "stall count" },
    ];
    for (const k of SHOWN) facts.push({ node: regRows["x" + k].v, text: String(R[k] >= 256 ? "0x" + R[k].toString(16).toUpperCase() : R[k]), what: `x${k} in the register file` });
    STAGES.forEach((st, k) => {
      const o = cy.occ[st];
      if (o && !o.bubble) facts.push({ node: stages[k].ins, text: text(PROGRAM[o.i]), what: `instruction in ${st}` });
    });
    return facts;
  };

  document.querySelector(".modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b || b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    result = run(mode);
    buildDiagram();
    player.reload(result.cycles.length);
  });

  const player = createPlayer({
    root,
    steps: result.cycles.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 4, detail: true },
    ],
    render,
    tour: { explainSteps: 5, fastSpeed: 1, hold: 3000 },
  });
}
