import { el, set, readTokens, css, diverging, inkOn, legible, narrate, createCode, readout, createCallout, ease, lerp } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, KERNELS, PHASES, CONV } from "./model.mjs";

const TITLES = ["slide the window", "multiply pixel by weight", "add up, plus the bias", "ReLU"];

const GLOSSARY = {
  kernel: "A small grid of weights (here 3×3) that slides over the image. In a trained CNN these weights are learned; here they are set by hand.",
  "receptive field": "The part of the input one output cell depends on: the 9 pixels under the window.",
  stride: "How far the window moves between positions. Stride 1: one pixel at a time.",
  "weight sharing": "Using the same kernel weights at every position, so the layer finds the same pattern anywhere in the image.",
  "element-wise": "Multiply the two grids cell by cell: the top-left pixel by the top-left weight, and so on. Written ⊙.",
  bias: "One extra number b added to every sum. A negative bias acts as a threshold the sum must pass.",
  "dot product": "Multiply two lists of numbers position by position and add the results: here 9 pixels with 9 weights.",
  relu: "Rectified linear unit: max(0, z). Keeps positive values and replaces negative ones with 0.",
  "feature map": "The grid of a filter's outputs. Each cell says how strongly the filter's pattern appears at that position.",
};

const int = (v) => (v < 0 ? "−" + Math.abs(v) : String(v));
const par = (v) => (v < 0 ? `(${int(v)})` : String(v));

// Positions of every grid, as [x, y, cell size], for the wide and the phone arrangement.
const LAYOUTS = {
  wide: {
    vb: [1010, 432],
    X: [44, 72, 40], K: [384, 72, 40], P: [384, 262, 40], Z: [574, 72, 38], Y: [804, 72, 38],
    phase: [14, 24],
  },
  narrow: {
    vb: [520, 734],
    X: [40, 66, 40], K: [370, 66, 40], P: [370, 262, 40], Z: [40, 470, 40], Y: [296, 470, 40],
    phase: [8, 26],
  },
};

function main() {
  let R = run("vertical");
  let kernel = "vertical";
  const { n, k } = CONV;
  const m = R.m;
  const P = PHASES.length;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);

  const svg = document.getElementById("conv");
  const phaseText = el("text", { class: "phase" }, svg);
  const gLabels = el("g", {}, svg);
  const gCells = el("g", {}, svg);
  const gFrames = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  function grid(rows, cols, { index = false } = {}) {
    const cells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({
      r: el("rect", { rx: 4, class: "cell" }, gCells),
      t: el("text", { class: "cv" }, gCells),
    })));
    const ri = index ? Array.from({ length: rows }, (_, a) => el("text", { class: "idx", text: a + 1 }, gLabels)) : [];
    const ci = index ? Array.from({ length: cols }, (_, b) => el("text", { class: "idx", text: b + 1 }, gLabels)) : [];
    const name = el("text", { class: "gname" }, gLabels);
    const sub = el("text", { class: "gsub" }, gLabels);
    return { rows, cols, cells, ri, ci, name, sub, at: [0, 0, 40] };
  }
  const G = {
    X: grid(n, n, { index: true }),
    K: grid(k, k),
    P: grid(k, k),
    Z: grid(m, m, { index: true }),
    Y: grid(m, m, { index: true }),
  };
  const frame = (cls) => el("rect", { rx: 6, class: cls }, gFrames);
  const fWin = frame("win");
  const fK = frame("win");
  const fP = frame("win");
  const fOut = frame("win ghost");
  const fZ = frame("win");
  const fY = frame("win");
  const rings = [frame("ring"), frame("ring"), frame("ring")];
  const note = createCallout(svg, gNotes, "note");

  let layoutKey = "";
  function layout(narrow) {
    const key = narrow ? "narrow" : "wide";
    if (key === layoutKey) return;
    layoutKey = key;
    const L = LAYOUTS[key];
    svg.setAttribute("viewBox", `0 0 ${L.vb[0]} ${L.vb[1]}`);
    set(phaseText, { x: L.phase[0], y: L.phase[1] });
    const big = narrow ? 1.3 : 1;
    for (const [g, spot] of Object.entries(G)) {
      const [x0, y0, cs] = L[g];
      const gr = spot;
      gr.at = [x0, y0, cs];
      gr.cells.forEach((row, a) => row.forEach((c, b) => {
        set(c.r, { x: x0 + b * cs + 1.5, y: y0 + a * cs + 1.5, width: cs - 3, height: cs - 3 });
        set(c.t, { x: x0 + (b + 0.5) * cs, y: y0 + (a + 0.5) * cs + 4.5 * big });
      }));
      gr.ri.forEach((t, a) => set(t, { x: x0 - 13 * big, y: y0 + (a + 0.5) * cs + 4 * big }));
      gr.ci.forEach((t, b) => set(t, { x: x0 + (b + 0.5) * cs, y: y0 - 9 * big }));
      const cx = x0 + (gr.cols * cs) / 2;
      const bottom = y0 + gr.rows * cs;
      set(gr.name, { x: cx, y: bottom + 22 * big });
      set(gr.sub, { x: cx, y: bottom + 40 * big });
    }
  }

  const box = (g, a, b, h = 1, w = 1, pad = 1.5) => {
    const [x0, y0, cs] = G[g].at;
    return { x: x0 + b * cs - pad, y: y0 + a * cs - pad, width: w * cs + 2 * pad, height: h * cs + 2 * pad };
  };
  const mid = (g, a, b) => {
    const [x0, y0, cs] = G[g].at;
    return [x0 + (b + 0.5) * cs, y0 + (a + 0.5) * cs];
  };
  const show = (f, on, b) => set(f, { visibility: on ? "visible" : "hidden", ...(b || {}) });

  function paint(c, value, fill) {
    if (value === null) {
      set(c.r, { fill: css(T.mid) });
      c.t.textContent = "";
      return;
    }
    const f = legible(fill, T.card);
    set(c.r, { fill: css(f) });
    c.t.textContent = value;
    c.t.setAttribute("class", "cv " + inkOn(f));
  }

  const code = createCode();
  const say = document.getElementById("say");
  const out = document.getElementById("readout");
  const kdesc = document.getElementById("kdesc");
  const nActive = document.getElementById("n-active");
  const kButtons = [...document.querySelectorAll("[data-kernel]")];

  // The product the callout works out: the largest in size, first one on ties.
  const worked = (st) => {
    let best = [0, 0];
    st.P.forEach((row, u) => row.forEach((p, v) => {
      if (Math.abs(p) > Math.abs(st.P[best[0]][best[1]])) best = [u, v];
    }));
    return best;
  };
  const span = (a) => `${a + 1}–${a + k}`;
  const cellName = (st) => `(${st.i + 1}, ${st.j + 1})`;
  const sumText = (st) => `${int(st.sum)} + ${par(R.b)} = ${int(st.z)}`;

  function story(st, ph, step) {
    const K = KERNELS[kernel];
    const last = step === R.steps.length - 1;
    if (ph === 0) {
      if (step === 0) {
        return {
          what: `The 3×3 [[kernel]] K starts at the top-left of the input X, over rows 1–3, columns 1–3. This window will produce output cell (1, 1).`,
          why: "Each output cell depends only on the 9 pixels under its window, its [[receptive field]].",
        };
      }
      const move = st.j === 0 ? `wraps back to column 1, one row down` : `slides one column right ([[stride]] 1)`;
      return {
        what: `The window ${move}: rows ${span(st.r0)}, columns ${span(st.c0)} of X. It will produce output cell ${cellName(st)}.`,
        why: "K stays the same at every position. This [[weight sharing]] is what makes it a convolution: one small filter, reused everywhere.",
      };
    }
    if (ph === 1) {
      const [u, v] = worked(st);
      const p = st.P[u][v];
      return {
        what: p === 0
          ? "Multiply each pixel under the window by the weight in the same place ([[element-wise]]). All 9 products here are 0."
          : `Multiply each pixel under the window by the weight in the same place ([[element-wise]]), giving 9 products P. ${st.P.flat().filter((q) => Math.abs(q) === Math.abs(p)).length > 1 ? "One of the largest" : "Largest"} in size: ${st.patch[u][v]} × ${par(R.K[u][v])} = ${int(p)}.`,
        why: "A positive weight rewards a high pixel at that spot, a negative weight penalizes it, and a weight of 0 ignores it.",
        call: [mid("P", u, v), `${st.patch[u][v]} × ${par(R.K[u][v])} = ${int(p)}`, `${int(p)}`],
      };
    }
    if (ph === 2) {
      const plus = st.P.flat().filter((q) => q > 0).reduce((a, q) => a + q, 0);
      const minus = -st.P.flat().filter((q) => q < 0).reduce((a, q) => a + q, 0);
      const parts = minus ? `pixels under +1 add ${plus}, pixels under −1 take away ${minus}` : `the pixels under +1 add up to ${plus}`;
      return {
        what: `Sum the 9 products: ${parts}, so ΣP = ${int(st.sum)}. Add the [[bias]]: z = ${sumText(st)}, into cell ${cellName(st)}.`,
        why: `ΣP is a [[dot product]] of patch and K: it is large only when the patch has K's pattern, ${K.pattern}.`,
        call: [mid("Z", st.i, st.j), `ΣP + b = ${sumText(st)}`, `${sumText(st)}`],
      };
    }
    const why = last
      ? `That was the last position: a 3-wide window fits 7 − 3 + 1 = 5 times across and down, so Y is 5×5.`
      : `Y is the [[feature map]]: its positive cells mark where the pattern appears, here ${K.fires}.`;
    return {
      what: st.z > 0
        ? `z = ${int(st.z)} is positive, so [[ReLU]] keeps it: Y${cellName(st)} = ${st.y}. The pattern is present here.`
        : `z = ${int(st.z)} is not positive, so [[ReLU]] outputs 0: Y${cellName(st)} = 0. The pattern is not here.`,
      why,
      call: [mid("Y", st.i, st.j), `max(0, ${int(st.z)}) = ${st.y}`, `${st.y}`],
    };
  }

  let prevStep = 0;
  function render(s) {
    layout(s.narrow);
    const st = R.steps[s.step];
    const ph = s.phase;
    const live = s.detail;
    const K = KERNELS[kernel];

    phaseText.textContent = live ? `phase ${ph + 1}/${P}  ${TITLES[ph]}` : "one output cell per step";

    G.X.name.textContent = s.narrow ? "input X" : `input X · ${n}×${n}`;
    G.X.sub.textContent = s.narrow ? "a Γ of 7–9 on 0–1" : "a Γ of 7–9 on a background of 0–1";
    G.K.name.textContent = "kernel K";
    G.K.sub.textContent = `bias b = ${int(R.b)}`;
    G.P.name.textContent = "P = patch ⊙ K";
    G.P.sub.textContent = s.narrow ? "" : "the 9 products";
    G.Z.name.textContent = "z = ΣP + b";
    G.Z.sub.textContent = "before ReLU";
    G.Y.name.textContent = "Y = max(0, z)";
    G.Y.sub.textContent = "feature map";

    R.X.forEach((row, a) => row.forEach((x, b) => paint(G.X.cells[a][b], int(x), diverging(x, 9, T))));
    R.K.forEach((row, u) => row.forEach((w, v) => paint(G.K.cells[u][v], int(w), diverging(w, 1.6, T))));
    const prods = !live || ph >= 1;
    st.P.forEach((row, u) => row.forEach((p, v) => paint(G.P.cells[u][v], prods ? int(p) : null, diverging(p, 9, T))));
    R.steps.forEach((t, q) => {
      const zDone = q < s.step || (q === s.step && (!live || ph >= 2));
      const yDone = q < s.step || (q === s.step && (!live || ph >= 3));
      paint(G.Z.cells[t.i][t.j], zDone ? int(t.z) : null, diverging(t.z, 24, T));
      paint(G.Y.cells[t.i][t.j], yDone ? int(t.y) : null, diverging(t.y, 24, T));
    });

    // The window eases from the previous position while sliding in.
    const from = live && ph === 0 && s.frac < 1 && prevStep !== s.step ? R.steps[prevStep] : st;
    const e = ease(s.frac);
    const wr = lerp(from.r0, st.r0, live && ph === 0 ? e : 1);
    const wc = lerp(from.c0, st.c0, live && ph === 0 ? e : 1);
    if (s.frac >= 1 || ph !== 0 || !live) prevStep = s.step;
    show(fWin, true, box("X", wr, wc, k, k, 2.5));
    show(fK, live && ph === 1, box("K", 0, 0, k, k, 2.5));
    show(fP, live && (ph === 1 || ph === 2), box("P", 0, 0, k, k, 2.5));
    show(fOut, live && ph === 0, box("Z", st.i, st.j, 1, 1, 2));
    show(fZ, live && ph === 2, box("Z", st.i, st.j, 1, 1, 2.5));
    show(fY, live && ph === 3, box("Y", st.i, st.j, 1, 1, 2.5));
    const [u, v] = worked(st);
    const ringOn = live && ph === 1 && s.frac >= 0.5;
    show(rings[0], ringOn, box("X", st.r0 + u, st.c0 + v, 1, 1, -1.5));
    show(rings[1], ringOn, box("K", u, v, 1, 1, -1.5));
    show(rings[2], ringOn, box("P", u, v, 1, 1, -1.5));

    const done = R.steps.slice(0, s.step + (!live || ph >= 3 ? 1 : 0));
    const active = done.filter((t) => t.y > 0).length;
    nActive.textContent = `${active} of the ${done.length} cells done`;
    kdesc.innerHTML = `K looks for <b>${K.pattern}</b>. The bias b = ${int(R.b)} means the 9 products must add up to more than ${-R.b} before Y is above 0.`;

    const vals = [
      `i = ${st.i + 1}, j = ${st.j + 1}`,
      `rows ${span(st.r0)}, cols ${span(st.c0)}`,
      `${st.patch[u][v]}×${par(R.K[u][v])} = ${int(st.P[u][v])}, …`,
      sumText(st),
      `max(0, ${int(st.z)}) = ${st.y}`,
    ];
    const line = ph + 1;
    code.show(live ? line : -1, vals.map((t, q) => (!live || q <= line) && t));

    if (live) {
      const tale = story(st, ph, s.step);
      narrate(say, tale, GLOSSARY);
      if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 8, short: tale.call[2] });
      else note.hide();
    } else {
      narrate(say, {
        what: `Position ${s.step + 1} of ${R.steps.length}: the window has filled z and Y up to cell ${cellName(st)}.`,
        why: `Watch where Y lights up: the ${K.label} filter fires at ${K.fires}, and stays at 0 everywhere else.`,
      }, GLOSSARY);
      note.hide();
    }

    readout(out, [
      `position ${s.step + 1}/${R.steps.length}`,
      `(i, j) = ${cellName(st)}`,
      live && ph < 2 ? "z = –" : `z = ${int(st.z)}`,
      `Y > 0: ${active} of ${done.length}`,
    ]);
  }

  render.facts = (s) => {
    const st = R.steps[s.step];
    const recompute = () => {
      let sum = 0;
      for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) sum += R.X[st.r0 + u][st.c0 + v] * R.K[u][v];
      return sum + R.b;
    };
    const z = recompute();
    const facts = [{ node: out, text: `position ${s.step + 1}/${R.steps.length}`, what: "readout position" }];
    if (!s.detail || s.phase >= 2) {
      facts.push({ node: code.vals[3], text: `= ${int(z)}`, what: "z in the code panel" });
      facts.push({ node: G.Z.cells[st.i][st.j].t, text: int(z), what: "z cell" });
    }
    if (!s.detail || s.phase >= 3) facts.push({ node: G.Y.cells[st.i][st.j].t, text: String(Math.max(0, z)), what: "Y cell" });
    const counted = R.steps.slice(0, s.step + (!s.detail || s.phase >= 3 ? 1 : 0));
    const active = counted.filter((t) => {
      let sum = R.b;
      for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) sum += R.X[t.r0 + u][t.c0 + v] * R.K[u][v];
      return sum > 0;
    }).length;
    facts.push({ node: nActive, text: `${active} of the ${counted.length} cells`, what: "active cells so far" });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
  };

  document.querySelector(".kern").addEventListener("click", (e) => {
    const b = e.target.closest("[data-kernel]");
    if (!b || b.dataset.kernel === kernel) return;
    kernel = b.dataset.kernel;
    R = run(kernel);
    prevStep = 0;
    kButtons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    player.reload(R.steps.length);
  });

  const player = createPlayer({
    root,
    steps: R.steps.length,
    phases: P,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 3 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 3000 },
  });
}
