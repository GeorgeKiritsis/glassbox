import { el, set, readTokens, mixRgb, fmt, ease, lerp, contour, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, f, grad, field, GD, BOX, PHASES } from "./model.mjs";

const TITLES = ["compute the gradient", "update the velocity", "take the step"];

const GLOSSARY = {
  gradient: "The vector of slopes of f in x and in y. It points uphill, so −∇f points straight downhill.",
  "learning rate": "η, the factor that turns a gradient into a step. Too large and the steps overshoot; too small and they crawl.",
  momentum: "Keep a velocity v that remembers past steps: each step adds the new −η∇f to β times the old velocity.",
  valley: "A long, narrow trough in f: steep across, almost flat along its curved floor y = x².",
};

const fmtF = (v) => (v >= 0.01 ? v.toFixed(3) : v.toExponential(1).replace("-", "−"));
const vec = (p) => `(${fmt(p[0])}, ${fmt(p[1])})`;
const len = (p) => Math.hypot(p[0], p[1]);
const dot = (p, q) => p[0] * q[0] + p[1] * q[1];

function main() {
  const result = run();
  const { steps, arrive } = result;
  const N = steps.length;
  const P = PHASES.length;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "pos", "neg", "accent"];
  let T = readTokens(names);

  const svg = document.getElementById("plot");
  const L0 = 44;
  const TOP = 44;
  const U = 125;
  const PW = (BOX.x[1] - BOX.x[0]) * U;
  const PH = (BOX.y[1] - BOX.y[0]) * U;
  const sx = (x) => L0 + (x - BOX.x[0]) * U;
  const sy = (y) => TOP + (BOX.y[1] - y) * U;
  const at = (p) => [sx(p[0]), sy(p[1])];

  const defs = el("defs", {}, svg);
  for (const k of ["accent", "pos", "neg"]) {
    const mk = el("marker", { id: "head-" + k, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse", markerUnits: "userSpaceOnUse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", class: "head " + k }, mk);
  }
  const phaseText = el("text", { x: 14, y: 26, class: "phase" }, svg);
  const NH = 96;
  const heat = document.createElement("canvas");
  heat.width = NH;
  heat.height = NH;
  const hctx = heat.getContext("2d");
  const image = el("image", { x: L0, y: TOP, width: PW, height: PH, preserveAspectRatio: "none" }, svg);
  const NC = 140;
  const grid = field(NC);
  const gx = (i) => sx(BOX.x[0] + (i / (NC - 1)) * (BOX.x[1] - BOX.x[0]));
  const gy = (j) => sy(BOX.y[1] - (j / (NC - 1)) * (BOX.y[1] - BOX.y[0]));
  const levels = [0.05, 0.25, 1, 2, 4, 8, 16, 32];
  el("path", {
    class: "level",
    d: levels.flatMap((lv) => contour(grid, NC, lv)).map(([p, q]) => `M${gx(p[0]).toFixed(1)},${gy(p[1]).toFixed(1)}L${gx(q[0]).toFixed(1)},${gy(q[1]).toFixed(1)}`).join(""),
  }, svg);
  el("rect", { x: L0, y: TOP, width: PW, height: PH, class: "frame" }, svg);
  for (const x of [-1, 0, 1]) {
    el("line", { x1: sx(x), x2: sx(x), y1: TOP + PH, y2: TOP + PH + 5, class: "tickmark" }, svg);
    el("text", { x: sx(x), y: TOP + PH + 20, class: "tick mid", text: fmt(x, 0).replace("+0", "0").replace("+", "") }, svg);
  }
  for (const y of [0, 1, 2]) {
    el("line", { x1: L0 - 5, x2: L0, y1: sy(y), y2: sy(y), class: "tickmark" }, svg);
    el("text", { x: L0 - 9, y: sy(y) + 4, class: "tick end", text: String(y) }, svg);
  }
  el("text", { x: L0 + PW, y: TOP + PH + 20, class: "tick end", text: "x" }, svg);
  el("text", { x: L0 + 8, y: TOP + 16, class: "tick", text: "y" }, svg);

  const trail = {
    plain: { line: el("path", { class: "trail neg" }, svg), dots: el("path", { class: "dots neg" }, svg) },
    mom: { line: el("path", { class: "trail pos" }, svg), dots: el("path", { class: "dots pos" }, svg) },
  };
  const gArrows = el("g", {}, svg);
  const arrow = (cls) => el("line", { class: "arrow " + cls }, gArrows);
  const arr = { gp: arrow("accent"), gq: arrow("accent"), kept: arrow("pos kept"), push: arrow("accent thin"), v: arrow("accent"), dp: arrow("neg") };
  const minDot = el("circle", { cx: sx(GD.min[0]), cy: sy(GD.min[1]), r: 4, class: "goal" }, svg);
  const ptP = el("circle", { r: 6.5, class: "pt neg" }, svg);
  const ptQ = el("circle", { r: 6.5, class: "pt pos" }, svg);
  const gLabels = el("g", {}, svg);
  const plate = (x, y, text, anchor) => {
    const g = el("g", {}, gLabels);
    const r = el("rect", { rx: 5, class: "plate" }, g);
    const t = el("text", { x, y, class: "lab " + anchor, text }, g);
    return { g, r, t };
  };
  const labMin = plate(sx(GD.min[0]), sy(GD.min[1]) - 16, "minimum (1, 1)", "mid");
  const labStart = plate(sx(GD.start[0]) + 10, sy(GD.start[1]) - 12, "start", "start");
  const gNotes = el("g", {}, svg);
  const noteP = createCallout(svg, gNotes, "note-p");
  const noteQ = createCallout(svg, gNotes, "note-q");
  void minDot;

  const lossSvg = document.getElementById("loss");
  const LW = 340;
  const LH = 160;
  const pad = { l: 44, r: 12, t: 14, b: 26 };
  const LO = -8;
  const HI = 1;
  const lx = (k) => pad.l + (k / N) * (LW - pad.l - pad.r);
  const ly = (v) => pad.t + ((HI - Math.max(LO, Math.min(HI, Math.log10(Math.max(v, 1e-300))))) / (HI - LO)) * (LH - pad.t - pad.b);
  for (const e of [0, -4, -8]) {
    el("line", { x1: pad.l, x2: LW - pad.r, y1: ly(10 ** e), y2: ly(10 ** e), class: "axis" }, lossSvg);
    el("text", { x: pad.l - 7, y: ly(10 ** e) + 4, class: "tick end", text: e === 0 ? "1" : `1e−${-e}` }, lossSvg);
  }
  for (const k of [0, 100, 200, 300]) el("text", { x: lx(k), y: LH - 7, class: "tick mid", text: k === 0 ? "step 0" : String(k) }, lossSvg);
  const curveOf = (key) => [...steps.map((s) => s[key].f), steps[N - 1][key].fNext];
  const curves = { plain: curveOf("plain"), mom: curveOf("mom") };
  for (const [key, cls] of [["plain", "neg"], ["mom", "pos"]]) {
    el("path", { d: curves[key].map((v, k) => `${k ? "L" : "M"}${lx(k).toFixed(1)},${ly(v).toFixed(1)}`).join(""), class: "curve " + cls }, lossSvg);
  }
  const cursor = el("line", { y1: pad.t, y2: LH - pad.b, class: "cursor" }, lossSvg);
  const dotP = el("circle", { r: 3.6, class: "ldot neg" }, lossSvg);
  const dotQ = el("circle", { r: 3.6, class: "ldot pos" }, lossSvg);

  const rows = [...document.querySelectorAll("#code .row")];
  const vals = rows.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  let heatKey = null;
  function drawHeat() {
    if (heatKey === "done") return;
    heatKey = "done";
    const img = hctx.createImageData(NH, NH);
    const top = Math.log10(f([BOX.x[0], BOX.y[0]]));
    for (let j = 0; j < NH; j++) {
      for (let i = 0; i < NH; i++) {
        const x = BOX.x[0] + ((i + 0.5) / NH) * (BOX.x[1] - BOX.x[0]);
        const y = BOX.y[1] - ((j + 0.5) / NH) * (BOX.y[1] - BOX.y[0]);
        const t = Math.max(0, Math.min(1, (Math.log10(f([x, y])) + 2) / (top + 2)));
        const c = mixRgb(T.card, T.ink, 0.02 + 0.13 * t);
        const o = (j * NH + i) * 4;
        img.data[o] = c[0];
        img.data[o + 1] = c[1];
        img.data[o + 2] = c[2];
        img.data[o + 3] = 255;
      }
    }
    hctx.putImageData(img, 0, 0);
    image.setAttribute("href", heat.toDataURL());
  }

  function putArrow(line, from, d, cls) {
    const [x1, y1] = at(from);
    const x2 = x1 + d[0] * U;
    const y2 = y1 - d[1] * U;
    const long = Math.hypot(x2 - x1, y2 - y1) >= 7;
    set(line, { x1, y1, x2, y2, visibility: Math.hypot(x2 - x1, y2 - y1) >= 1 ? "visible" : "hidden", "marker-end": long ? `url(#head-${cls})` : "none" });
  }
  const hide = (...ls) => ls.forEach((l) => l.setAttribute("visibility", "hidden"));
  const unit = (g, k) => {
    const n = len(g) || 1;
    return [(-g[0] / n) * k, (-g[1] / n) * k];
  };

  function drawTrail(t, pts) {
    const d = pts.map((p, k) => `${k ? "L" : "M"}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join("");
    t.line.setAttribute("d", d);
    t.dots.setAttribute("d", pts.map((p) => `M${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}h0`).join(""));
  }

  const path = { plain: [steps[0].plain.x, ...steps.map((s) => s.plain.next)], mom: [steps[0].mom.x, ...steps.map((s) => s.mom.next)] };

  function story(st, ph) {
    const { plain: a, mom: b, k } = st;
    if (ph === 0) {
      return {
        what: k === 0
          ? `Both start at (−1.2, 1.8), where the [[gradient]] is ∇f = ${vec(a.g)}.`
          : `Each point takes the gradient where it stands. Plain GD: ∇f = ${vec(a.g)}. Momentum: ∇f = ${vec(b.g)}.`,
        why: "−∇f points straight downhill. In a narrow [[valley]] that is mostly across it, toward the opposite wall, and only a little along the floor.",
      };
    }
    if (ph === 1) {
      return {
        what: `Momentum keeps β = ${GD.beta} of its velocity and adds −η∇f: |v| ${len(b.v).toFixed(3)} → ${len(b.vNext).toFixed(3)}. Plain GD has no velocity; its step is just −η∇f.`,
        why: k === 0
          ? "The velocity starts at zero, so on the first step both methods move the same way."
          : dot(b.kept, b.push) < 0
            ? "The new push points against the old velocity, so they partly cancel: [[momentum]] damps the bouncing from wall to wall."
            : "The new push agrees with the old velocity, so they add up: along the valley floor, momentum keeps gathering speed.",
      };
    }
    const prev = k ? steps[k - 1].plain.d : null;
    let why;
    if (arrive.mom >= 0 && arrive.mom <= k + 1) {
      why = arrive.plain >= 0 && arrive.plain <= k + 1
        ? `Both are now within ${GD.tol} of the minimum: momentum since step ${arrive.mom}, plain GD since step ${arrive.plain}.`
        : `Momentum has been within ${GD.tol} of the minimum since step ${arrive.mom}. Plain GD is still crawling along the floor.`;
    } else if (b.fNext > b.f) why = "Momentum went uphill this step: its velocity carried it past the valley floor. It lowers f on the whole, not at every step.";
    else if (prev && dot(prev, a.d) < 0) why = "Plain GD reversed direction: it bounced to the other wall of the valley, undoing much of its last step.";
    else why = "On the gently sloping floor, plain GD's steps are tiny. Momentum's step is a sum of many past pushes, so it stays long.";
    return {
      what: `Both take their step with [[learning rate|learning rate]] η = ${GD.lr}. Plain GD: f ${fmtF(a.f)} → ${fmtF(a.fNext)}. Momentum: f ${fmtF(b.f)} → ${fmtF(b.fNext)}.`,
      why,
    };
  }

  function render(s) {
    const st = steps[s.step];
    const ph = s.phase;
    const live = s.detail;
    const fr = ease(s.frac);
    const moving = ph === P - 1;
    const t = moving ? fr : 0;
    const a = st.plain;
    const b = st.mom;
    const pNow = [lerp(a.x[0], a.next[0], t), lerp(a.x[1], a.next[1], t)];
    const qNow = [lerp(b.x[0], b.next[0], t), lerp(b.x[1], b.next[1], t)];
    const done = moving && fr >= 1;

    drawHeat();
    phaseText.textContent = live ? `${ph + 1}/${P}  ${TITLES[ph]}` : "running fast · settled state after each step";

    drawTrail(trail.plain, [...path.plain.slice(0, s.step + (done ? 2 : 1)), ...(moving && !done ? [pNow] : [])]);
    drawTrail(trail.mom, [...path.mom.slice(0, s.step + (done ? 2 : 1)), ...(moving && !done ? [qNow] : [])]);
    set(ptP, { cx: sx(pNow[0]), cy: sy(pNow[1]) });
    set(ptQ, { cx: sx(qNow[0]), cy: sy(qNow[1]) });

    hide(...Object.values(arr));
    if (live && ph === 0) {
      putArrow(arr.gp, a.x, unit(a.g, 0.36), "accent");
      if (s.step) putArrow(arr.gq, b.x, unit(b.g, 0.36), "accent");
    } else if (live && ph === 1) {
      putArrow(arr.dp, a.x, a.d, "accent");
      putArrow(arr.kept, b.x, b.kept, "pos");
      putArrow(arr.push, [b.x[0] + b.kept[0], b.x[1] + b.kept[1]], b.push, "accent");
      putArrow(arr.v, b.x, b.vNext, "accent");
    } else if (live && ph === 2 && !done) {
      putArrow(arr.dp, pNow, [a.next[0] - pNow[0], a.next[1] - pNow[1]], "neg");
      putArrow(arr.v, qNow, [b.next[0] - qNow[0], b.next[1] - qNow[1]], "pos");
    }
    arr.dp.setAttribute("class", ph === 1 ? "arrow accent" : "arrow neg");
    arr.v.setAttribute("class", ph === 1 ? "arrow accent" : "arrow pos");

    const kShown = s.step + (done || !live ? 1 : 0);
    set(cursor, { x1: lx(kShown), x2: lx(kShown) });
    set(dotP, { cx: lx(kShown), cy: ly(curves.plain[kShown]) });
    set(dotQ, { cx: lx(kShown), cy: ly(curves.mom[kShown]) });

    const ranPh = live ? ph : P - 1;
    const text = [`g = ${vec(a.g)}`, `x = ${vec(a.next)}`, `g = ${vec(b.g)}`, `v = ${vec(b.vNext)}`, `x = ${vec(b.next)}`];
    const lineOf = [0, 2, 0, 1, 2];
    rows.forEach((row, n) => {
      row.classList.toggle("on", live && lineOf[n] === ph);
      vals[n].textContent = lineOf[n] <= ranPh ? text[n] : "";
    });

    for (const l of [labMin, labStart]) {
      const bb = l.t.getBBox();
      set(l.r, { x: bb.x - 5, y: bb.y - 3, width: bb.width + 10, height: bb.height + 6 });
    }

    if (live) {
      const tale = story(st, ph);
      narrate(say, tale, GLOSSARY);
      if (s.frac >= 0.5 && ph === 0) {
        noteQ.show(at(b.x), s.step ? `momentum ∇f = ${vec(b.g)}` : `∇f = ${vec(b.g)}`, { gap: 12, short: `∇f ${vec(b.g)}` });
        if (s.step) noteP.show(at(a.x), `plain ∇f = ${vec(a.g)}`, { gap: 12, short: `∇f ${vec(a.g)}` });
        else noteP.hide();
      } else if (s.frac >= 0.5 && ph === 1) {
        noteQ.show(at(b.x), `|v| ${len(b.v).toFixed(3)} → ${len(b.vNext).toFixed(3)}`, { gap: 12 });
        noteP.hide();
      } else if (done) {
        noteQ.show(at(b.next), `momentum f ${fmtF(b.f)} → ${fmtF(b.fNext)}`, { gap: 12, short: `f → ${fmtF(b.fNext)}` });
        noteP.show(at(a.next), `plain f ${fmtF(a.f)} → ${fmtF(a.fNext)}`, { gap: 12, short: `f → ${fmtF(a.fNext)}` });
      } else {
        noteP.hide();
        noteQ.hide();
      }
    } else {
      const k = s.step + 1;
      narrate(say, {
        what: `Running fast: step ${k} of ${N}. Plain GD is at f = ${fmtF(a.fNext)}, momentum at f = ${fmtF(b.fNext)}.`,
        why: arrive.mom >= 0 && arrive.mom <= k
          ? arrive.plain >= 0 && arrive.plain <= k
            ? `Both have reached the minimum: momentum at step ${arrive.mom}, plain GD only at step ${arrive.plain}.`
            : `Momentum reached the minimum at step ${arrive.mom}. Watch the blue dots: plain GD creeps along the curved floor in ever smaller steps.`
          : "Watch the orange path swing across the valley and settle, while the blue one zig-zags, then crawls along the floor.",
      }, GLOSSARY);
      noteP.hide();
      noteQ.hide();
    }

    const shownP = done || !live ? a.fNext : a.f;
    const shownQ = done || !live ? b.fNext : b.f;
    readout(out, [`step ${s.step + 1}/${N}`, `plain f ${fmtF(shownP)}`, `momentum f ${fmtF(shownQ)}`]);
  }

  render.facts = (s) => {
    const st = steps[s.step];
    const settled = !s.detail || (s.phase === P - 1 && s.frac >= 1);
    const p = settled ? st.plain.next : st.plain.x;
    const q = settled ? st.mom.next : st.mom.x;
    const facts = [
      { node: out, text: `step ${s.step + 1}/`, what: "readout step" },
      { node: out, text: `plain f ${fmtF(f(p))}`, what: "plain f in the readout" },
      { node: out, text: `momentum f ${fmtF(f(q))}`, what: "momentum f in the readout" },
    ];
    if (s.detail) facts.push({ node: vals[2], text: vec(grad(st.mom.x)), what: "momentum gradient in the code panel" });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
    heatKey = null;
  };

  createPlayer({
    root,
    steps: N,
    phases: P,
    speeds: [
      { label: "explain", rate: 0.55, detail: true },
      { label: "10×", rate: 10 * P, detail: false },
      { label: "40×", rate: 40 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 3, fastSpeed: 1, hold: 3000 },
  });
}
