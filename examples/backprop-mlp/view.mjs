import { el, set, readTokens, mixRgb, css, diverging, fmt, ease, lerp, contour, clipLine } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { train, forward, PHASES, MLP } from "./model.mjs";

const TITLES = [
  "pick a sample",
  "forward · hidden layer",
  "forward · output and loss",
  "backward · output error",
  "backward · hidden error",
  "update every weight",
];

const SUB = ["₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈"];

function main() {
  const run = train();
  const { data, steps, start } = run;
  const P = PHASES.length;
  const H = MLP.hidden;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);

  const net = document.getElementById("net");
  const NX = { in: 78, hid: 282, out: 478 };
  const inY = [150, 250];
  const hidY = Array.from({ length: H }, (_, j) => 84 + j * (264 / (H - 1)));
  const outY = 200;
  const R = 26;

  const phaseText = el("text", { x: 20, y: 30, class: "phase" }, net);
  const gEdges = el("g", {}, net);
  const gFlow = el("g", {}, net);
  const gNodes = el("g", {}, net);

  const edge = (x1, y1, x2, y2) => ({
    base: el("line", { x1, y1, x2, y2, class: "edge" }, gEdges),
    flow: el("line", { x1, y1, x2, y2, class: "flow" }, gFlow),
  });
  const e1 = hidY.map((hy) => inY.map((iy) => edge(NX.in + R, iy, NX.hid - R, hy)));
  const e2 = hidY.map((hy) => edge(NX.hid + R, hy, NX.out - R, outY));

  const node = (x, y, label) => {
    const g = el("g", {}, gNodes);
    const ring = el("circle", { cx: x, cy: y, r: R + 5, class: "ring" }, g);
    const disc = el("circle", { cx: x, cy: y, r: R, class: "node" }, g);
    const val = el("text", { x, y: y + 4.5, class: "val" }, g);
    el("text", { x, y: y - R - 9, class: "lbl", text: label }, g);
    return { ring, disc, val };
  };
  const nIn = inY.map((y, i) => node(NX.in, y, "x" + SUB[i]));
  const nHid = hidY.map((y, j) => node(NX.hid, y, "h" + SUB[j]));
  const nOut = node(NX.out, outY, "ŷ");
  const target = el("text", { x: NX.out, y: outY + R + 22, class: "pill" }, net);
  const lossTxt = el("text", { x: NX.out, y: outY + R + 40, class: "pill muted" }, net);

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
  const pad = { l: 34, r: 10, t: 14, b: 22 };
  const curve = [start.loss, ...steps.map((s) => s.loss)];
  const lmax = Math.max(...curve);
  const lx = (k) => pad.l + (k / (curve.length - 1)) * (LW - pad.l - pad.r);
  const ly = (v) => pad.t + (1 - v / lmax) * (LH - pad.t - pad.b);
  for (const v of [0, lmax / 2, lmax]) {
    el("line", { x1: pad.l, x2: LW - pad.r, y1: ly(v), y2: ly(v), class: "axis" }, lossSvg);
    el("text", { x: pad.l - 6, y: ly(v) + 3.5, class: "tick end", text: v.toFixed(1) }, lossSvg);
  }
  const perEpoch = data.length;
  for (let ep = 0; ep <= MLP.epochs; ep += 10) {
    el("text", { x: lx(ep * perEpoch), y: LH - 5, class: "tick mid", text: ep === 0 ? "epoch 0" : String(ep) }, lossSvg);
  }
  el("path", { d: curve.map((v, k) => `${k ? "L" : "M"}${lx(k).toFixed(1)},${ly(v).toFixed(1)}`).join(""), class: "curve" }, lossSvg);
  const cursor = el("line", { y1: pad.t, y2: LH - pad.b, class: "cursor" }, lossSvg);
  const dot = el("circle", { r: 3.6, class: "dot" }, lossSvg);

  const rows = [...document.querySelectorAll("#code .row")];
  const vals = rows.map((r) => r.querySelector(".v"));

  let heatKey = null;
  function drawSpace(p) {
    if (heatKey === p) return;
    heatKey = p;
    const lo = mixRgb(T.card, T.neg, 0.26);
    const hi = mixRgb(T.card, T.pos, 0.26);
    const grid = new Float32Array(HN * HN);
    for (let j = 0; j < HN; j++) {
      for (let i = 0; i < HN; i++) {
        const x = -E + ((i + 0.5) / HN) * 2 * E;
        const y = E - ((j + 0.5) / HN) * 2 * E;
        const v = forward(p, [x, y]).y;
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
    boundary.setAttribute(
      "d",
      contour(grid, HN, 0.5)
        .map(([a, b]) => `M${((a[0] + 0.5) * k).toFixed(1)},${((a[1] + 0.5) * k).toFixed(1)}L${((b[0] + 0.5) * k).toFixed(1)},${((b[1] + 0.5) * k).toFixed(1)}`)
        .join(""),
    );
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
    set(e.base, { stroke: css(diverging(w, 2.5, T)), "stroke-width": (1.2 + 4.8 * Math.min(1, Math.abs(w) / 3)).toFixed(2), opacity: on ? 1 : 0.32 });
    e.flow.setAttribute("class", flow ? "flow " + dir : "flow");
    if (flow) set(e.flow, { "stroke-width": (1.6 + 4 * Math.min(1, g)).toFixed(2) });
  }

  function paintNode(n, fill, text, active, accent) {
    set(n.disc, { fill: css(fill) });
    const light = 0.2126 * fill[0] + 0.7152 * fill[1] + 0.0722 * fill[2] > 140;
    n.val.textContent = text;
    n.val.setAttribute("class", (accent ? "val delta" : "val") + (light ? " on-light" : " on-dark"));
    n.ring.setAttribute("class", active ? "ring on" : "ring");
  }

  function render(s) {
    const st = steps[s.step];
    const ph = s.phase;
    const fr = ease(s.frac);
    const p = ph === P - 1 ? (fr < 1 ? mixParams(st.before, st.after, fr) : st.after) : st.before;
    const live = s.detail;
    const { f, g } = st;

    phaseText.textContent = live ? `${ph + 1}/${P}  ${TITLES[ph]}` : "training · one sample per step";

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
      const showDelta = live && ph === 4;
      paintNode(n, known ? diverging(f.h[j], 1, T) : T.mid, showDelta ? "δ" + fmt(g.d1[j], 2) : known ? fmt(f.h[j]) : "", live && (ph === 1 || ph === 4), showDelta);
    });
    const outKnown = !live || ph >= 2;
    const outDelta = live && (ph === 3 || ph === 4);
    paintNode(nOut, outKnown ? mixRgb(T.neg, T.pos, f.y) : T.mid, outDelta ? "δ" + fmt(g.d2, 2) : outKnown ? f.y.toFixed(2) : "", live && (ph === 2 || ph === 3), outDelta);
    target.textContent = live ? `t = ${st.t}` : "";
    lossTxt.textContent = live && ph >= 2 ? `L = ${st.L.toFixed(3)}` : "";

    drawSpace(p);
    pts.forEach((c, k) => set(c, { fill: css(data[k].t ? T.pos : T.neg) }));
    set(ring, { cx: sx(st.x[0]), cy: sy(st.x[1]), visibility: live ? "visible" : "hidden" });
    hLines.forEach((l, j) => l.setAttribute("class", live && (ph === 1 || ph === 4) ? "hline on" : "hline"));

    const k = s.step + (ph === P - 1 && fr >= 1 ? 1 : 0);
    set(cursor, { x1: lx(k), x2: lx(k) });
    set(dot, { cx: lx(k), cy: ly(curve[k]) });

    const r = (v) => fmt(v, 2);
    const text = [
      `x = (${r(st.x[0])}, ${r(st.x[1])})  t = ${st.t}`,
      `h = [${f.h.map(r).join(" ")}]`,
      `ŷ = ${f.y.toFixed(3)}  L = ${st.L.toFixed(3)}`,
      `δ₂ = ${r(g.d2)}`,
      `δ₁ = [${g.d1.map(r).join(" ")}]`,
      `η = ${MLP.lr}`,
    ];
    rows.forEach((row, n) => {
      row.classList.toggle("on", live && n === ph);
      vals[n].textContent = !live || n <= ph ? text[n] : "";
    });

    const ev = k === 0 ? start : steps[k - 1];
    document.getElementById("readout").textContent =
      `epoch ${st.epoch + 1}/${MLP.epochs} · step ${s.step + 1}/${steps.length} · loss ${ev.loss.toFixed(4)} · acc ${Math.round(ev.acc * 100)}%`;
  }

  render.retheme = () => {
    T = readTokens(names);
    heatKey = null;
  };

  createPlayer({
    root,
    steps: steps.length,
    phases: P,
    speeds: [
      { label: "explain", rate: 1.1, detail: true },
      { label: "20×", rate: 20 * P, detail: false },
      { label: "100×", rate: 100 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 2500 },
  });
}
