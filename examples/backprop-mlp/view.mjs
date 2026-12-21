import { el, set, readTokens, mixRgb, css, diverging, fmt, ease, lerp, contour, clipLine, inkOn, legible, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { train, forward, evaluate, PHASES, MLP } from "./model.mjs";

const TITLES = [
  "pick a sample",
  "forward · hidden layer",
  "forward · output and loss",
  "backward · output error",
  "backward · hidden error",
  "update every weight",
];

const SUB = ["₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈"];

const GLOSSARY = {
  sgd: "Stochastic gradient descent: update the weights after every single training example instead of after the whole dataset.",
  tanh: "The hyperbolic tangent, an S-shaped curve from −1 to +1. It makes a unit's output a bent, not straight, function of its input.",
  sigmoid: "σ(z) = 1 / (1 + e^−z), an S-shaped curve from 0 to 1, read as the probability of class 1.",
  "cross-entropy": "The loss for a probability ŷ and a target t: −log ŷ if t = 1, −log(1 − ŷ) if t = 0.",
  "chain rule": "The derivative of a composition is the product of the derivatives along the way. Backpropagation is the chain rule applied layer by layer.",
  gradient: "How much the loss changes when one weight changes a little. Its sign says which way is downhill.",
  epoch: "One pass over all 48 training points.",
  saturated: "A tanh unit near −1 or +1, where the curve is flat, so it barely passes any error back.",
};

function main() {
  const run = train();
  const { data, steps, start } = run;
  const P = PHASES.length;
  const H = MLP.hidden;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);

  const net = document.getElementById("net");
  const NX = { in: 78, hid: 282, out: 470 };
  const R = 28;
  const inY = [160, 262];
  const hidY = Array.from({ length: H }, (_, j) => 92 + j * (272 / (H - 1)));
  const outY = 211;

  const phaseText = el("text", { x: 18, y: 30, class: "phase" }, net);
  const gEdges = el("g", {}, net);
  const gFlow = el("g", {}, net);
  const gNodes = el("g", {}, net);
  const gNotes = el("g", {}, net);

  const edge = (x1, y1, x2, y2) => ({
    base: el("line", { x1, y1, x2, y2, class: "edge" }, gEdges),
    flow: el("line", { x1, y1, x2, y2, class: "flow" }, gFlow),
    mid: [(x1 + x2) / 2, (y1 + y2) / 2],
  });
  const e1 = hidY.map((hy) => inY.map((iy) => edge(NX.in + R, iy, NX.hid - R, hy)));
  const e2 = hidY.map((hy) => edge(NX.hid + R, hy, NX.out - R, outY));

  const node = (x, y, name) => {
    const g = el("g", {}, gNodes);
    const ring = el("circle", { cx: x, cy: y, r: R + 5, class: "ring" }, g);
    const disc = el("circle", { cx: x, cy: y, r: R, class: "node" }, g);
    const val = el("text", { x, y: y + 5, class: "val" }, g);
    const lbl = el("text", { x, y: y - R - 10, class: "lbl", text: name }, g);
    return { ring, disc, val, lbl, name, at: [x, y] };
  };
  const nIn = inY.map((y, i) => node(NX.in, y, "x" + SUB[i]));
  const nHid = hidY.map((y, j) => node(NX.hid, y, "h" + SUB[j]));
  const nOut = node(NX.out, outY, "ŷ");
  const target = el("text", { x: NX.out, y: outY + R + 24, class: "pill" }, net);
  const note = createCallout(net, gNotes, "note");

  const S = 340;
  const E = 1.3;
  const sx = (x) => ((x + E) / (2 * E)) * S;
  const sy = (y) => ((E - y) / (2 * E)) * S;
  const heat = document.getElementById("heat");
  const HN = 72;
  heat.width = HN;
  heat.height = HN;
  const hctx = heat.getContext("2d");
  const img = hctx.createImageData(HN, HN);
  const space = document.getElementById("space");
  el("line", { x1: sx(0), y1: 0, x2: sx(0), y2: S, class: "axis" }, space);
  el("line", { x1: 0, y1: sy(0), x2: S, y2: sy(0), class: "axis" }, space);
  const hLines = hidY.map(() => el("line", { class: "hline" }, space));
  const boundary = el("path", { class: "boundary" }, space);
  const gPts = el("g", {}, space);
  const pts = data.map((d) => el("circle", { cx: sx(d.x[0]), cy: sy(d.x[1]), r: 4.6, class: "pt" }, gPts));
  const ring = el("circle", { r: 10, class: "sample" }, space);

  const lossSvg = document.getElementById("loss");
  const LW = 340;
  const LH = 132;
  const pad = { l: 36, r: 12, t: 14, b: 24 };
  const curve = [start.loss, ...steps.map((s) => s.loss)];
  const lmax = Math.max(...curve);
  const lx = (k) => pad.l + (k / (curve.length - 1)) * (LW - pad.l - pad.r);
  const ly = (v) => pad.t + (1 - v / lmax) * (LH - pad.t - pad.b);
  for (const v of [0, lmax / 2, lmax]) {
    el("line", { x1: pad.l, x2: LW - pad.r, y1: ly(v), y2: ly(v), class: "axis" }, lossSvg);
    el("text", { x: pad.l - 7, y: ly(v) + 4, class: "tick end", text: v.toFixed(1) }, lossSvg);
  }
  for (let ep = 0; ep <= MLP.epochs; ep += 10) {
    el("text", { x: lx(ep * data.length), y: LH - 6, class: "tick mid", text: ep === 0 ? "epoch 0" : String(ep) }, lossSvg);
  }
  el("path", { d: curve.map((v, k) => `${k ? "L" : "M"}${lx(k).toFixed(1)},${ly(v).toFixed(1)}`).join(""), class: "curve" }, lossSvg);
  const cursor = el("line", { y1: pad.t, y2: LH - pad.b, class: "cursor" }, lossSvg);
  const dot = el("circle", { r: 3.6, class: "dot" }, lossSvg);

  const rows = [...document.querySelectorAll("#code .row")];
  const vals = rows.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  let heatKey = null;
  function drawSpace(p) {
    if (heatKey === p) return;
    heatKey = p;
    const lo = mixRgb(T.card, T.neg, 0.26);
    const hi = mixRgb(T.card, T.pos, 0.26);
    const grid = new Float32Array(HN * HN);
    for (let j = 0; j < HN; j++) {
      for (let i = 0; i < HN; i++) {
        const v = forward(p, [-E + ((i + 0.5) / HN) * 2 * E, E - ((j + 0.5) / HN) * 2 * E]).y;
        grid[j * HN + i] = v;
        const c = v < 0.5 ? mixRgb(lo, T.card, v * 2) : mixRgb(T.card, hi, (v - 0.5) * 2);
        const o = (j * HN + i) * 4;
        img.data[o] = c[0];
        img.data[o + 1] = c[1];
        img.data[o + 2] = c[2];
        img.data[o + 3] = 255;
      }
    }
    hctx.putImageData(img, 0, 0);
    const k = S / HN;
    const at = (q) => `${((q[0] + 0.5) * k).toFixed(1)},${((q[1] + 0.5) * k).toFixed(1)}`;
    boundary.setAttribute("d", contour(grid, HN, 0.5).map(([a, b]) => `M${at(a)}L${at(b)}`).join(""));
    p.W1.forEach((w, j) => {
      const seg = clipLine(w[0], w[1], p.b1[j], -E, E);
      if (seg) set(hLines[j], { x1: sx(seg[0][0]), y1: sy(seg[0][1]), x2: sx(seg[1][0]), y2: sy(seg[1][1]), visibility: "visible" });
      else set(hLines[j], { visibility: "hidden" });
    });
  }

  function mixParams(a, b, t) {
    return {
      W1: a.W1.map((row, j) => row.map((w, i) => lerp(w, b.W1[j][i], t))),
      b1: a.b1.map((v, j) => lerp(v, b.b1[j], t)),
      w2: a.w2.map((v, j) => lerp(v, b.w2[j], t)),
      b2: lerp(a.b2, b.b2, t),
    };
  }

  function paintEdge(e, w, on, flow, dir, g) {
    set(e.base, { stroke: css(diverging(w, 2.5, T)), "stroke-width": (1.2 + 4.8 * Math.min(1, Math.abs(w) / 3)).toFixed(2), opacity: on ? 1 : 0.3 });
    e.flow.setAttribute("class", flow ? "flow " + dir : "flow");
    if (flow) set(e.flow, { "stroke-width": (1.6 + 4 * Math.min(1, g)).toFixed(2) });
  }

  function paintNode(n, raw, text, active, delta) {
    const fill = text ? legible(raw, T.card) : raw;
    set(n.disc, { fill: css(fill) });
    n.val.textContent = text;
    n.val.setAttribute("class", "val " + inkOn(fill));
    n.ring.setAttribute("class", active ? "ring on" : "ring");
    n.lbl.textContent = delta ? (n.name === "ŷ" ? "δ₂" : "δ" + n.name) : n.name;
    n.lbl.setAttribute("class", delta ? "lbl delta" : "lbl");
  }

  const r2 = (v) => fmt(v, 2);
  const argmax = (a) => a.reduce((b, v, i) => (Math.abs(v) > Math.abs(a[b]) ? i : b), 0);

  function story(st, ph, prev) {
    const { f, g, x, t } = st;
    const yv = f.y.toFixed(2);
    if (ph === 0) {
      return {
        what: `Take the next training point, x = (${r2(x[0])}, ${r2(x[1])}). Its class is t = ${t}.`,
        why: `[[SGD]] learns from one point at a time, so the weights change ${steps.length.toLocaleString("en")} times in ${MLP.epochs} [[epochs|epoch]].`,
      };
    }
    if (ph === 1) {
      const j = argmax(f.z1);
      return {
        what: `Each hidden unit adds up its weighted inputs and bias, then applies [[tanh]]: h = [${f.h.map(r2).join(" ")}].`,
        why: "Each unit draws one line (dashed) across the input space and bends it. Combining bent lines is how a network separates XOR.",
        call: [nHid[j].at, `tanh(${r2(f.z1[j])}) = ${r2(f.h[j])}`],
      };
    }
    if (ph === 2) {
      const L = t === 1 ? `−log(${yv})` : `−log(1 − ${yv})`;
      return {
        what: `The output unit combines h, and a [[sigmoid]] turns the sum into ŷ = ${yv}, the probability of class 1. The loss is L = ${L} = ${st.L.toFixed(2)}.`,
        why: "[[Cross-entropy]] is small when the network is confidently right and grows without limit when it is confidently wrong.",
        call: [nOut.at, `${L} = ${st.L.toFixed(2)}`],
      };
    }
    if (ph === 3) {
      return {
        what: `The output error is δ₂ = ŷ − t = ${yv} − ${t} = ${r2(g.d2)}. Each output weight's [[gradient]] is δ₂ times the h it multiplied.`,
        why: "With a sigmoid and cross-entropy, the slope of the loss is exactly ŷ − t: the bigger the miss, the bigger the push.",
        call: [nOut.at, `δ₂ = ${yv} − ${t} = ${r2(g.d2)}`],
      };
    }
    if (ph === 4) {
      const j = argmax(g.d1);
      return {
        what: `Each hidden unit gets its share of the blame, δ₁ = w₂·δ₂·(1 − h²) = [${g.d1.map(r2).join(" ")}]. The largest is at h${SUB[j]}.`,
        why: "The [[chain rule]]: a unit with a bigger outgoing weight caused more of the error, and a [[saturated]] unit passes almost none back.",
        call: [nHid[j].at, `${r2(st.before.w2[j])} × ${r2(g.d2)} × ${(1 - f.h[j] ** 2).toFixed(2)} = ${r2(g.d1[j])}`, `${r2(st.before.w2[j])}×${r2(g.d2)}×${(1 - f.h[j] ** 2).toFixed(2)}`],
      };
    }
    const moves = [
      ...st.before.W1.flatMap((row, j) => row.map((w, i) => ({ e: e1[j][i], from: w, to: st.after.W1[j][i] }))),
      ...st.before.w2.map((w, j) => ({ e: e2[j], from: w, to: st.after.w2[j] })),
    ];
    const big = moves.reduce((a, m) => (Math.abs(m.to - m.from) > Math.abs(a.to - a.from) ? m : a));
    return {
      what: `Every weight takes a step of η = ${MLP.lr} against its gradient. The mean loss over all ${data.length} points goes ${prev.loss.toFixed(3)} → ${st.loss.toFixed(3)}.`,
      why: st.loss > prev.loss
        ? "The step helped this point but made the average slightly worse. SGD is noisy; only the trend falls."
        : "Moving against the gradient lowers the loss on this point, and this time on the average too.",
      call: [big.e.mid, `${r2(big.from)} → ${r2(big.to)}`],
    };
  }

  let flashed = -1;
  function render(s) {
    const st = steps[s.step];
    const ph = s.phase;
    const fr = ease(s.frac);
    const p = ph === P - 1 ? (fr < 1 ? mixParams(st.before, st.after, fr) : st.after) : st.before;
    const live = s.detail;
    const { f, g } = st;
    const prev = s.step === 0 ? start : steps[s.step - 1];

    phaseText.textContent = live ? `${ph + 1}/${P}  ${TITLES[ph]}` : "training · one point per step";

    const gmax1 = Math.max(1e-9, ...g.gW1.flat().map(Math.abs));
    const gmax2 = Math.max(1e-9, ...g.gw2.map(Math.abs));
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < 2; i++) {
        const fwd = live && ph === 1;
        const back = live && ph === 4;
        paintEdge(e1[j][i], p.W1[j][i], !live || ph === 1 || ph === 4 || ph === 5, fwd || back, fwd ? "fwd" : "back", back ? Math.abs(g.gW1[j][i]) / gmax1 : 0.25);
      }
      const fwd = live && ph === 2;
      const back = live && ph === 3;
      paintEdge(e2[j], p.w2[j], !live || ph === 2 || ph === 3 || ph === 5, fwd || back, fwd ? "fwd" : "back", back ? Math.abs(g.gw2[j]) / gmax2 : 0.25);
    }

    nIn.forEach((n, i) => paintNode(n, diverging(st.x[i], 1.2, T), fmt(st.x[i]), live && ph === 0, false));
    nHid.forEach((n, j) => {
      const known = !live || ph >= 1;
      const delta = live && ph === 4;
      paintNode(n, known ? diverging(f.h[j], 1, T) : T.mid, delta ? r2(g.d1[j]) : known ? fmt(f.h[j]) : "", live && (ph === 1 || ph === 4), delta);
    });
    const outKnown = !live || ph >= 2;
    const outDelta = live && (ph === 3 || ph === 4);
    paintNode(nOut, outKnown ? mixRgb(T.neg, T.pos, f.y) : T.mid, outDelta ? r2(g.d2) : outKnown ? f.y.toFixed(2) : "", live && (ph === 2 || ph === 3), outDelta);
    target.textContent = live ? `t = ${st.t}` : "";

    drawSpace(p);
    pts.forEach((c, k) => set(c, { fill: css(data[k].t ? T.pos : T.neg) }));
    set(ring, { cx: sx(st.x[0]), cy: sy(st.x[1]), visibility: live ? "visible" : "hidden" });
    hLines.forEach((l) => l.setAttribute("class", live && (ph === 1 || ph === 4) ? "hline on" : "hline"));

    const k = s.step + (ph === P - 1 && fr >= 1 ? 1 : 0);
    set(cursor, { x1: lx(k), x2: lx(k) });
    set(dot, { cx: lx(k), cy: ly(curve[k]) });

    const text = [
      `x = (${r2(st.x[0])}, ${r2(st.x[1])})  t = ${st.t}`,
      `h = [${f.h.map(r2).join(" ")}]`,
      `ŷ = ${f.y.toFixed(3)}  L = ${st.L.toFixed(3)}`,
      `δ₂ = ${r2(g.d2)}`,
      `δ₁ = [${g.d1.map(r2).join(" ")}]`,
      `η = ${MLP.lr}`,
    ];
    rows.forEach((row, n) => {
      row.classList.toggle("on", live && n === ph);
      vals[n].textContent = !live || n <= ph ? text[n] : "";
    });

    if (live) {
      const tale = story(st, ph, prev);
      narrate(say, tale, GLOSSARY);
      if (tale.call && fr >= 0.5) note.show(tale.call[0], tale.call[1], { gap: R + 8, short: tale.call[2] });
      else note.hide();
    } else {
      narrate(say, {
        what: `Training fast: epoch ${st.epoch + 1} of ${MLP.epochs}, ${Math.round(st.acc * 100)}% of the points on the right side.`,
        why: "Watch the boundary: it starts close to a straight line and ends wrapped around the two orange clusters, which no single line can do.",
      }, GLOSSARY);
      note.hide();
    }

    const updated = live && ph === P - 1 && fr >= 1;
    const shown = ph === P - 1 && fr >= 1 ? st : prev;
    const key = s.step * P + ph;
    readout(out, [
      `epoch ${st.epoch + 1}/${MLP.epochs}`,
      `step ${s.step + 1}/${steps.length}`,
      { text: updated ? `loss ${prev.loss.toFixed(4)} → ${st.loss.toFixed(4)}` : `loss ${shown.loss.toFixed(4)}`, changed: updated && flashed !== key },
      `acc ${Math.round(shown.acc * 100)}%`,
    ]);
    if (updated) flashed = key;
  }

  render.facts = (s) => {
    const st = steps[s.step];
    const fresh = forward(st.before, st.x);
    const facts = [{ node: out, text: `step ${s.step + 1}/`, what: "readout step" }];
    if (s.detail) {
      if (s.phase >= 1) facts.push({ node: vals[1], text: fmt(fresh.h[0], 2), what: "h₁ in the code panel" });
      if (s.phase >= 2) facts.push({ node: vals[2], text: `ŷ = ${fresh.y.toFixed(3)}`, what: "ŷ in the code panel" });
      if (s.phase === 2) facts.push({ node: nOut.val, text: fresh.y.toFixed(2), what: "ŷ on the output node" });
      if (s.phase >= 3) facts.push({ node: vals[3], text: fmt(fresh.y - st.t, 2), what: "δ₂ in the code panel" });
    }
    if (s.phase === P - 1) facts.push({ node: out, text: evaluate(st.after, data).loss.toFixed(4), what: "mean loss after the update" });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
    heatKey = null;
  };

  createPlayer({
    root,
    steps: steps.length,
    phases: P,
    speeds: [
      { label: "explain", rate: 0.55, detail: true },
      { label: "20×", rate: 20 * P, detail: false },
      { label: "100×", rate: 100 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 2500 },
  });
}
