import { el, set, ease, lerp, narrate, createCode, createCurve, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, PROGRAM, PREDICTORS, PHASES, PHT_SIZE, N, bin } from "./model.mjs";

const GLOSSARY = {
  taken: "A taken branch jumps to its target (here back to the top of the loop); a not-taken branch falls through to the next instruction.",
  pc: "Program counter: the address of the instruction being fetched.",
  "pattern history table": "A small table of counters, one per entry, indexed by a few bits of the branch's address. Here it has 8 entries.",
  misprediction: "The guess was wrong. Everything fetched after the branch is thrown away and fetch restarts on the right path.",
  saturates: "Stops at its smallest or largest value instead of wrapping around: 11 + 1 stays 11.",
  speculatively: "Before it is known to be needed. If the guess was wrong, the work is discarded.",
  "back edge": "The branch at the bottom of a loop that jumps back to its top. It is taken on every iteration but the last.",
  pipeline: "The CPU works on several instructions at once, fetching new ones before older ones (like this branch) have finished.",
};

const hex = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
const tn = (t) => (t ? "taken" : "not taken");
const TN = (t) => (t ? "T" : "N");

function main() {
  const root = document.querySelector(".sw-card");
  let kind = "two";
  const results = { two: run("two"), one: run("one") };
  let R = results[kind];
  const STEPS = R.branches.length;

  // ---------- state machine ----------
  const svg = document.getElementById("fsm");
  const Y = 140;
  const RAD = 30;
  const gFsm = el("g", {}, svg);
  const gRing = el("g", {}, svg);
  const gNotes = el("g", {}, svg);
  const ring = el("circle", { r: RAD + 6, cy: Y, class: "ring" }, gRing);
  const note = createCallout(svg, gNotes, "note");

  function buildFsm(k) {
    const P = PREDICTORS[k];
    const n = P.states.length;
    const xs = n === 4 ? [85, 215, 345, 475] : [170, 390];
    const g = el("g", { class: "fsm", display: "none" }, gFsm);
    const split = (xs[n / 2 - 1] + xs[n / 2]) / 2;
    const bandNT = el("rect", { x: 10, y: 40, width: split - 14, height: 240, rx: 12, class: "band nt" }, g);
    const bandT = el("rect", { x: split + 4, y: 40, width: 546 - split, height: 240, rx: 12, class: "band t" }, g);
    el("text", { x: (10 + split) / 2, y: 28, class: "bandlbl", text: "guess: not taken" }, g);
    el("text", { x: (split + 550) / 2, y: 28, class: "bandlbl", text: "guess: taken" }, g);
    const arcs = {};
    const head = (x, y, dx, dy, cls, id) => {
      const L = Math.hypot(dx, dy);
      const ux = dx / L;
      const uy = dy / L;
      const s = 8;
      return el("path", { d: `M${x},${y}L${x - ux * s * 1.3 - uy * s * 0.6},${y - uy * s * 1.3 + ux * s * 0.6}L${x - ux * s * 1.3 + uy * s * 0.6},${y - uy * s * 1.3 - ux * s * 0.6}Z`, class: "head " + cls, "data-on": id }, g);
    };
    for (let s = 0; s < n; s++) {
      for (const t of [true, false]) {
        const nx = P.next(s, t);
        const id = `arc-${k}-${s}-${t ? "T" : "N"}`;
        const cls = t ? "t" : "nt";
        let path;
        let lbl;
        let hd;
        if (nx === s) {
          const side = t ? 1 : -1;
          const x = xs[s];
          const c = Math.cos((35 * Math.PI) / 180) * RAD;
          const sn = Math.sin((35 * Math.PI) / 180) * RAD;
          const x0 = x + side * c;
          const far = x + side * (RAD + 58);
          path = el("path", { d: `M${x0},${Y - sn}C${far},${Y - 46},${far},${Y + 46},${x0},${Y + sn}`, class: "arc " + cls, id }, g);
          hd = head(x0, Y + sn, x0 - far, sn - 46, cls, id);
          lbl = el("text", { x: x + side * (RAD + 22), y: Y + 5, class: "arclbl", "data-on": id, text: TN(t) }, g);
        } else if (nx > s) {
          const x0 = xs[s] + RAD * 0.5;
          const x1 = xs[nx] - RAD * 0.5;
          const y0 = Y - RAD * 0.87;
          const cy = Y - RAD - 62;
          path = el("path", { d: `M${x0},${y0}Q${(x0 + x1) / 2},${cy},${x1},${y0}`, class: "arc " + cls, id }, g);
          hd = head(x1, y0, x1 - (x0 + x1) / 2, y0 - cy, cls, id);
          lbl = el("text", { x: (x0 + x1) / 2, y: (2 * y0 + 2 * cy) / 4 - 9, class: "arclbl", "data-on": id, text: TN(t) }, g);
        } else {
          const x0 = xs[s] - RAD * 0.5;
          const x1 = xs[nx] + RAD * 0.5;
          const y0 = Y + RAD * 0.87;
          const cy = Y + RAD + 62;
          path = el("path", { d: `M${x0},${y0}Q${(x0 + x1) / 2},${cy},${x1},${y0}`, class: "arc " + cls, id }, g);
          hd = head(x1, y0, x1 - (x0 + x1) / 2, y0 - cy, cls, id);
          lbl = el("text", { x: (x0 + x1) / 2, y: (2 * y0 + 2 * cy) / 4 + 20, class: "arclbl", "data-on": id, text: TN(t) }, g);
        }
        const len = path.getTotalLength();
        arcs[`${s}${TN(t)}`] = { path, hd, lbl, mid: path.getPointAtLength(len / 2) };
      }
    }
    const states = P.states.map((nm, s) => {
      const c = el("circle", { cx: xs[s], cy: Y, r: RAD, class: "state" }, g);
      const v = el("text", { x: xs[s], y: Y + 7, class: "sval", text: bin(s, P.bits) }, g);
      const n1 = el("text", { x: xs[s], y: Y + RAD + 92, class: "sname", text: nm[0] }, g);
      const n2 = el("text", { x: xs[s], y: Y + RAD + 110, class: "sname", text: nm[1] }, g);
      return { c, v, n1, n2 };
    });
    return { g, xs, arcs, states, bandNT, bandT, P };
  }
  const fsms = { two: buildFsm("two"), one: buildFsm("one") };

  // ---------- outcome strip ----------
  const strip = document.getElementById("strip");
  const cols = [];
  for (let half = 0; half < 2; half++) {
    const block = document.createElement("div");
    block.className = "blk";
    block.innerHTML = `<span class="rl">#</span><span class="rl">branch</span><span class="rl">guess</span><span class="rl">actual</span><span class="rl">result</span>`;
    for (let k = half * 10; k < half * 10 + 10; k++) {
      const col = document.createElement("div");
      col.className = "col";
      col.innerHTML = `<span class="no">${k + 1}</span><span class="nm"></span><span class="gs"></span><span class="ac"></span><span class="rs"></span>`;
      block.appendChild(col);
      cols.push({ col, nm: col.querySelector(".nm"), gs: col.querySelector(".gs"), ac: col.querySelector(".ac"), rs: col.querySelector(".rs") });
    }
    strip.appendChild(block);
  }

  // ---------- program ----------
  const ptb = document.querySelector("#prog tbody");
  const prow = PROGRAM.map((ins) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td class="pc">${hex(ins.pc)}</td><td class="lb">${ins.label ? ins.label + ":" : ""}</td><td class="asm">${ins.asm}</td><td class="says">${ins.branch ? `<b>${ins.branch.name}</b> ` : ""}<span class="st">${ins.says}</span><span class="mk"></span></td>`;
    ptb.appendChild(tr);
    return { tr, mk: tr.querySelector(".mk") };
  });
  const regsEl = document.getElementById("regs");

  // ---------- PHT ----------
  const htb = document.querySelector("#pht tbody");
  const users = {};
  for (const b of R.branches) users[b.idx] = `${b.name} · ${hex(b.pc)}`;
  const hrow = Array.from({ length: PHT_SIZE }, (_, e) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td class="e">${e}</td><td class="bits"></td><td class="mean"></td><td class="who">${users[e] || "–"}</td>`;
    htb.appendChild(tr);
    return { tr, bits: tr.querySelector(".bits"), mean: tr.querySelector(".mean") };
  });

  // ---------- curve ----------
  const cum = (r) => r.branches.map((b) => b.misses);
  const curveSvg = document.getElementById("curve");
  const curve = createCurve(curveSvg, {
    series: [{ values: cum(results.two) }, { values: cum(results.one) }],
    scale: (v) => v / 12,
    yTicks: [[0, "0"], [4, "4"], [8, "8"], [12, "12"]],
    xTicks: [0, 4, 9, 14, 19].map((k) => [k, String(k + 1)]),
    left: 30,
  });
  const curvePaths = [...curveSvg.querySelectorAll("path.curve")];
  const curveDots = [...curveSvg.querySelectorAll("circle.dot")];
  const clip = el("clipPath", { id: "upto" }, el("defs", {}, curveSvg));
  const clipRect = el("rect", { x: 0, y: 0, height: 170, width: 0 }, clip);
  curvePaths.forEach((p) => p.setAttribute("clip-path", "url(#upto)"));
  const keyTwo = document.getElementById("key-two");
  const keyOne = document.getElementById("key-one");

  const code = createCode();
  const say = document.getElementById("say");
  const out = document.getElementById("readout");
  const fsmLbl = document.getElementById("fsm-lbl");
  const kindBtns = [...document.querySelectorAll("[data-kind]")];

  const LINES = {
    two: [
      "e ← (PC >> 2) mod 8",
      "guess ← high bit of PHT[e]",
      "taken ← branch condition",
      "if guess ≠ taken: flush, refetch",
      "PHT[e] ← taken ? min(PHT[e]+1, 3) : max(PHT[e]−1, 0)",
    ],
    one: [
      "e ← (PC >> 2) mod 8",
      "guess ← PHT[e]   (1 = taken)",
      "taken ← branch condition",
      "if guess ≠ taken: flush, refetch",
      "PHT[e] ← taken",
    ],
  };
  const lineText = (l) => l;

  const firstUse = (b) => R.branches.findIndex((x) => x.idx === b.idx) === b.k;
  const nameOf = (P, c) => P.states[c].join(" ");

  function story(b, ph) {
    const P = PREDICTORS[kind];
    const bits = bin(b.before, P.bits);
    const ins = PROGRAM.find((x) => x.pc === b.pc);
    if (ph === 0) {
      return {
        what: `Branch ${b.name} at [[PC]] ${hex(b.pc)} (${ins.says}) is fetched. (${hex(b.pc)} >> 2) mod 8 = ${b.idx}, so it uses entry ${b.idx} of the [[pattern history table]].`,
        why: "The next instruction must be fetched before this one is even decoded, so the guess can only depend on the branch's address.",
      };
    }
    if (ph === 1) {
      const fresh = firstUse(b) ? ` No branch has used entry ${b.idx} yet, so it holds the starting value ${bits}.` : "";
      return {
        what: P.bits === 2
          ? `PHT[${b.idx}] = ${bits}, “${nameOf(P, b.before)}”. Its high bit is ${bits[0]}, so guess [[${tn(b.guess)}|taken]] and fetch ${hex(b.guessPc)} next.${fresh}`
          : `PHT[${b.idx}] = ${bits}, “${nameOf(P, b.before)}”, so guess [[${tn(b.guess)}|taken]] and fetch ${hex(b.guessPc)} next.${fresh}`,
        why: `The [[pipeline]] keeps fetching down the guessed path [[speculatively]], so a right guess loses no cycles.`,
      };
    }
    if (ph === 2) {
      const loop = b.name === "A" ? "inner" : "outer";
      return {
        what: `A few cycles later the branch executes: ${b.a} = ${b.av}, n = ${b.bv}, and ${b.av} ${b.taken ? "<" : "is not <"} ${b.bv}, so it is [[${tn(b.taken)}|taken]]: next comes ${hex(b.realPc)}.`,
        why: `${b.name} is the ${loop} loop's [[back edge]]: taken ${N - 1} times, then not taken once when ${b.a} reaches n.`,
      };
    }
    if (ph === 3) {
      if (b.correct) {
        return {
          what: `Guessed ${tn(b.guess)}, and it was ${tn(b.taken)}: correct. The instructions fetched from ${hex(b.guessPc)} were the right ones and are kept.`,
          why: "The pipeline never had to wait for the branch: no cycles lost.",
        };
      }
      return {
        what: `Guessed ${tn(b.guess)}, but it was ${tn(b.taken)}: a [[misprediction]]. The instructions fetched from ${hex(b.guessPc)} onward are flushed and fetch restarts at ${hex(b.realPc)}.`,
        why: "Every cycle spent on the wrong path is lost, around 15 cycles on a modern CPU. Making this rare is the predictor's whole job.",
      };
    }
    const a = bin(b.after, P.bits);
    const last = b.k === R.branches.length - 1 ? " That was the last branch: the program returns." : "";
    if (P.bits === 1) {
      if (b.before === b.after) {
        return { what: `It was ${tn(b.taken)} and the bit already says ${tn(b.taken)}: it stays ${a}.${last}`, why: "One bit can only remember the last outcome of this branch." };
      }
      if (!b.taken) {
        return { what: `It was not taken, so the bit flips ${bits} → ${a}: the next visit will be guessed not taken.${last}`, why: "For a loop's back edge that costs two misses per run of the loop: one at the exit and one when the loop is entered again." };
      }
      return { what: `It was taken, so the bit flips ${bits} → ${a}: the next visit will be guessed taken.${last}`, why: "One bit can only remember the last outcome, so a single surprise always flips the guess." };
    }
    const strongest = b.taken ? "11" : "00";
    if (b.before === b.after) {
      return { what: `It was ${tn(b.taken)} and the counter is already ${strongest}: it stays ${a}.${last}`, why: "The counter [[saturates]]: it stops at 00 and 11 instead of wrapping around." };
    }
    const crossed = P.predict(b.before) !== P.predict(b.after);
    if (crossed) {
      return { what: `It was ${tn(b.taken)}, so ${bits} → ${a}: the counter crosses the middle and the next visit will be guessed ${tn(b.taken)}.${last}`, why: "From a weak state one surprise is enough to flip the guess." };
    }
    if (b.after === 0 || b.after === 3) {
      return { what: `It was ${tn(b.taken)} again, so ${bits} → ${a}, “${nameOf(P, b.after)}”.${last}`, why: "Now it takes two surprises in a row to change the guess." };
    }
    return {
      what: `It was ${tn(b.taken)}, so ${bits} → ${a}: weaker, but the next visit is still guessed ${tn(P.predict(b.after))}.${last}`,
      why: "This is the point of the second bit: one surprise, like a loop exit, does not flip the guess, so the next entry into the loop is guessed right.",
    };
  }

  function render(s) {
    const B = R.branches;
    const b = B[s.step];
    const ph = s.phase;
    const P = PREDICTORS[kind];
    const F = fsms[kind];
    const other = kind === "two" ? "one" : "two";
    fsms[other].g.setAttribute("display", "none");
    F.g.setAttribute("display", "");
    const upd = ph === 4 && s.detail;

    fsmLbl.textContent = `PHT[${b.idx}], the ${P.label} used by branch ${b.name}`;

    // state machine
    const shown = ph === 4 ? b.after : b.before;
    const arcKey = `${b.before}${TN(b.taken)}`;
    for (const [key, a] of Object.entries(F.arcs)) {
      const on = upd && key === arcKey;
      const cls = key.endsWith("T") ? "t" : "nt";
      a.path.setAttribute("class", `arc ${cls}${on ? " on" : ""}${upd && !on ? " dim" : ""}`);
      a.hd.setAttribute("class", `head ${cls}${on ? " on" : ""}${upd && !on ? " dim" : ""}`);
      a.lbl.setAttribute("class", "arclbl");
    }
    F.states.forEach((st, k) => {
      st.c.setAttribute("class", "state" + (k === shown ? " cur" : ""));
    });
    const pr = P.predict(b.before);
    F.bandNT.setAttribute("class", "band nt" + (ph === 1 && !pr ? " lit" : ""));
    F.bandT.setAttribute("class", "band t" + (ph === 1 && pr ? " lit" : ""));
    const fx = upd ? lerp(F.xs[b.before], F.xs[b.after], ease(s.frac)) : F.xs[shown];
    set(ring, { cx: fx });

    const bits = bin(b.before, P.bits);
    const abits = bin(b.after, P.bits);
    if (s.detail && ph === 1 && !s.narrow) {
      const txt = P.bits === 2 ? `high bit of ${bits} is ${bits[0]} → guess ${tn(b.guess)}` : `bit is ${bits} → guess ${tn(b.guess)}`;
      note.show([F.xs[b.before], Y - RAD - 6], txt, { gap: 14, short: `guess ${tn(b.guess)}` });
    } else if (s.detail && ph === 3 && !s.narrow) {
      note.show([F.xs[b.before], Y - RAD - 6], b.correct ? `guess ${TN(b.guess)} = actual ${TN(b.taken)} ✓` : `guess ${TN(b.guess)} ≠ actual ${TN(b.taken)} ✗`, { gap: 14 });
    } else if (upd && s.frac > 0.5) {
      const m = F.arcs[arcKey].mid;
      note.show([m.x, m.y], `${tn(b.taken)}: ${bits} → ${abits}`, { gap: 12, short: `${bits} → ${abits}` });
    } else note.hide();

    // strip
    cols.forEach((c, k) => {
      const x = B[k];
      const seen = k < s.step || (k === s.step && ph >= 1);
      const resolved = k < s.step || (k === s.step && ph >= 2);
      const judged = k < s.step || (k === s.step && ph >= 3);
      c.nm.textContent = k <= s.step ? x.name : "";
      c.gs.textContent = seen ? TN(x.guess) : "";
      c.ac.textContent = resolved ? TN(x.taken) : "";
      c.ac.className = "ac" + (resolved ? (x.taken ? " t" : " nt") : "");
      c.gs.className = "gs" + (seen ? (x.guess ? " t" : " nt") : "");
      c.rs.textContent = judged ? (x.correct ? "✓" : "✗") : "";
      c.rs.className = "rs" + (judged && !x.correct ? " miss" : "");
      c.col.className = "col" + (k === s.step ? " now" : "");
    });

    // program
    regsEl.textContent = `when ${b.name} runs: n = ${b.regs.n}, i = ${b.regs.i}, j = ${b.regs.j}, s = ${b.regs.s}`;
    prow.forEach((r, k) => {
      const pc = PROGRAM[k].pc;
      let cls = "";
      let mk = "";
      if (pc === b.pc) {
        cls = "now";
        if (ph >= 2) mk = `${b.av} ${b.taken ? "<" : "≮"} ${b.bv}: ${tn(b.taken)}`;
      } else if (ph >= 1 && s.detail && pc === b.guessPc) {
        cls = ph >= 3 && !b.correct ? "flush" : "guess";
        mk = ph >= 3 && !b.correct ? "guessed: flushed" : "fetched on guess";
      } else if (ph >= 3 && s.detail && !b.correct && pc === b.realPc) {
        cls = "real";
        mk = "restart here";
      }
      r.tr.className = cls;
      r.mk.textContent = mk;
    });

    // PHT
    const pht = ph === 4 ? b.phtAfter : b.phtBefore;
    hrow.forEach((h, e) => {
      const here = e === b.idx;
      h.bits.textContent = here && upd ? `${bits} → ${abits}` : bin(pht[e], P.bits);
      h.mean.textContent = P.states[pht[e]].join(" ");
      h.tr.className = here ? "now" : users[e] ? "" : "idle";
    });

    // code
    const vals = [
      `(${hex(b.pc)} >> 2) mod 8 = ${b.idx}`,
      `PHT[${b.idx}] = ${bits} → ${tn(b.guess)}`,
      `${b.a} < n: ${b.av} ${b.taken ? "<" : "≮"} ${b.bv} → ${tn(b.taken)}`,
      b.correct ? "equal: keep" : `differ: flush, fetch ${hex(b.realPc)}`,
      b.before === b.after ? `${bits} stays ${abits}` : `${bits} → ${abits}`,
    ];
    code.show(s.detail ? ph : -1, vals.map((v, n) => n <= ph && v), LINES[kind].map(lineText));

    // curve
    const counted = s.step + (ph >= 3 ? 1 : 0);
    const curMiss = counted ? B[counted - 1].misses : 0;
    const otherB = results[other].branches;
    const othMiss = counted ? otherB[counted - 1].misses : 0;
    const order = kind === "two" ? [0, 1] : [1, 0];
    curvePaths[order[0]].setAttribute("class", "curve");
    curvePaths[order[1]].setAttribute("class", "curve other");
    curveDots[order[0]].setAttribute("class", "dot");
    curveDots[order[1]].setAttribute("class", "dot other");
    const at = [];
    at[order[0]] = curMiss;
    at[order[1]] = othMiss;
    curve.move(s.step, at);
    clipRect.setAttribute("width", String(curve.x(s.step) + 1));
    keyTwo.textContent = `2-bit: ${(kind === "two" ? curMiss : othMiss)}`;
    keyOne.textContent = `1-bit: ${(kind === "one" ? curMiss : othMiss)}`;
    keyTwo.parentElement.className = kind === "two" ? "k sel" : "k";
    keyOne.parentElement.className = kind === "one" ? "k sel" : "k";

    kindBtns.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.kind === kind)));

    if (s.detail) narrate(say, story(b, ph), GLOSSARY);
    else {
      narrate(say, {
        what: `${P.label}: ${curMiss} of ${counted} branches mispredicted so far (the ${kind === "two" ? "1-bit" : "2-bit"} predictor: ${othMiss}).`,
        why: kind === "two"
          ? "Once warmed up, the 2-bit counter misses each loop branch once per run of its loop: only at the exit."
          : "The 1-bit predictor misses each loop branch twice per run of its loop: at the exit, and again on the next entry.",
      }, GLOSSARY);
    }

    readout(out, [
      `branch ${s.step + 1}/${STEPS}`,
      `${counted} resolved`,
      `${curMiss} mispredicted`,
      `accuracy ${counted ? Math.round((100 * (counted - curMiss)) / counted) : 0}%`,
    ]);
  }

  render.facts = (s) => {
    const fresh = run(kind).branches;
    const b = fresh[s.step];
    const P = PREDICTORS[kind];
    const counted = s.step + (s.phase >= 3 ? 1 : 0);
    const facts = [
      { node: out, text: `${counted ? fresh[counted - 1].misses : 0} mispredicted`, what: "misprediction count" },
      { node: code.vals[0], text: `= ${(b.pc >> 2) % PHT_SIZE}`, what: "PHT index" },
    ];
    if (s.phase < 4) facts.push({ node: hrow[b.idx].bits, text: bin(b.before, P.bits), what: "counter before the update" });
    else facts.push({ node: hrow[b.idx].bits, text: bin(P.next(b.before, b.taken), P.bits), what: "counter after the update" });
    return facts;
  };

  document.querySelector(".kinds").addEventListener("click", (e) => {
    const x = e.target.closest("[data-kind]");
    if (!x || x.dataset.kind === kind) return;
    kind = x.dataset.kind;
    R = results[kind];
    player.reload(R.branches.length);
  });

  const player = createPlayer({
    root,
    steps: STEPS,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.9, detail: true },
      { label: "fast", rate: 4, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 3000 },
  });
}
