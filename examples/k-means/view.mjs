import { el, set, readTokens, mixRgb, css, fmt, ease, lerp, legible, inkOn, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, assign, means, inertia, PHASES, KM } from "./model.mjs";

const TITLES = ["assign each point to its nearest centroid", "move each centroid to the mean of its points", "check for convergence"];

const SUB = ["₁", "₂", "₃", "₄", "₅", "₆"];

const GLOSSARY = {
  centroid: "The centre of a cluster, here the mean position of the points assigned to it.",
  inertia: "J, the sum over all points of the squared distance to their own centroid. k-means tries to make it small.",
  lloyd: "Lloyd's algorithm: alternate assigning points to the nearest centroid and moving each centroid to the mean of its points.",
  mean: "The average position. For a set of points it is the one place with the smallest total squared distance to all of them.",
  "fixed point": "A state that the next round maps to itself: same assignment, same centroids.",
  "local minimum": "A state no single step can improve, though a different start might reach a lower J.",
  converged: "Stopped changing: another round would give exactly the same assignment and centroids.",
};

function main() {
  const { data, init, steps } = run();
  const P = PHASES.length;
  const K = KM.k;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "line", "pos", "neg", "mid", "accent", "k3"];
  let T = readTokens(names);
  const colour = (j) => [T.neg, T.pos, T.k3][j];

  const S = 340;
  const E = 1.25;
  const sx = (x) => ((x + E) / (2 * E)) * S;
  const sy = (y) => ((E - y) / (2 * E)) * S;
  const shade = document.getElementById("shade");
  const HN = 85;
  shade.width = HN;
  shade.height = HN;
  const sctx = shade.getContext("2d");
  const img = sctx.createImageData(HN, HN);

  const plot = document.getElementById("plot");
  el("line", { x1: sx(0), y1: 0, x2: sx(0), y2: S, class: "axis" }, plot);
  el("line", { x1: 0, y1: sy(0), x2: S, y2: sy(0), class: "axis" }, plot);
  const gTrails = el("g", {}, plot);
  const gSpokes = el("g", {}, plot);
  const gProbe = el("g", {}, plot);
  const gPts = el("g", {}, plot);
  const gCent = el("g", {}, plot);
  const gNotes = el("g", {}, plot);
  const trails = Array.from({ length: K }, () => el("path", { class: "trail" }, gTrails));
  const crumbs = Array.from({ length: K }, () => Array.from({ length: steps.length + 1 }, () => el("circle", { r: 2.6, class: "crumb" }, gTrails)));
  const spokes = data.map(() => el("line", { class: "spoke" }, gSpokes));
  const probes = Array.from({ length: K }, () => el("line", { class: "probe" }, gProbe));
  const pts = data.map((d) => el("circle", { cx: sx(d.x[0]), cy: sy(d.x[1]), r: 4.6, class: "pt" }, gPts));
  const ring = el("circle", { r: 10, class: "sample" }, gProbe);
  const cents = Array.from({ length: K }, (_, j) => {
    const g = el("g", {}, gCent);
    const disc = el("circle", { r: 14, class: "cent" }, g);
    const lbl = el("text", { class: "clbl", text: String(j + 1) }, g);
    return { g, disc, lbl };
  });
  const note = createCallout(plot, gNotes, "note");

  const tbody = document.querySelector("#cents tbody");
  const trows = Array.from({ length: K }, (_, j) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th><i class="sw"></i>c${SUB[j]}</th><td class="pos"></td><td class="n"></td>`;
    tbody.appendChild(tr);
    return { tr, sw: tr.querySelector(".sw"), pos: tr.querySelector(".pos"), n: tr.querySelector(".n") };
  });

  const curveSvg = document.getElementById("curve");
  const LW = 340;
  const LH = 190;
  const pad = { l: 36, r: 12, t: 14, b: 26 };
  const J = steps.flatMap((s) => [s.Jassign, s.Jupdate]);
  const lo = Math.min(...J) * 0.8;
  const hi = Math.max(...J) * 1.15;
  const lx = (k) => pad.l + ((k + 0.5) / J.length) * (LW - pad.l - pad.r);
  const ly = (v) => pad.t + (1 - Math.log(v / lo) / Math.log(hi / lo)) * (LH - pad.t - pad.b);
  for (const v of [1, 2, 5, 10, 20, 50, 100, 200, 500].filter((v) => v >= lo && v <= hi)) {
    el("line", { x1: pad.l, x2: LW - pad.r, y1: ly(v), y2: ly(v), class: "axis" }, curveSvg);
    el("text", { x: pad.l - 7, y: ly(v) + 4, class: "tick end", text: String(v) }, curveSvg);
  }
  steps.forEach((s, t) => el("text", { x: (lx(2 * t) + lx(2 * t + 1)) / 2, y: LH - 7, class: "tick mid", text: String(t + 1) }, curveSvg));
  el("path", { d: J.map((v, k) => `${k ? "L" : "M"}${lx(k).toFixed(1)},${ly(v).toFixed(1)}`).join(""), class: "curve" }, curveSvg);
  J.forEach((v, k) => el("circle", { cx: lx(k), cy: ly(v), r: 2.6, class: k % 2 ? "jdot upd" : "jdot asg" }, curveSvg));
  const cursor = el("line", { y1: pad.t, y2: LH - pad.b, class: "cursor" }, curveSvg);
  const dot = el("circle", { r: 4.2, class: "dot" }, curveSvg);

  const rows = [...document.querySelectorAll("#code .row")];
  const vals = rows.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const phaseEl = document.getElementById("phase");
  const out = document.getElementById("readout");

  let shadeKey = "";
  function drawShade(C) {
    const key = C.flat().map((v) => v.toFixed(4)).join();
    if (key === shadeKey) return;
    shadeKey = key;
    const tints = C.map((_, j) => mixRgb(T.card, colour(j), 0.14));
    for (let r = 0; r < HN; r++) {
      for (let c = 0; c < HN; c++) {
        const x = -E + ((c + 0.5) / HN) * 2 * E;
        const y = E - ((r + 0.5) / HN) * 2 * E;
        let best = 0;
        for (let j = 1; j < K; j++) if ((x - C[j][0]) ** 2 + (y - C[j][1]) ** 2 < (x - C[best][0]) ** 2 + (y - C[best][1]) ** 2) best = j;
        const o = (r * HN + c) * 4;
        img.data[o] = tints[best][0];
        img.data[o + 1] = tints[best][1];
        img.data[o + 2] = tints[best][2];
        img.data[o + 3] = 255;
      }
    }
    sctx.putImageData(img, 0, 0);
  }

  const r2 = (v) => fmt(v, 2);
  const pt = (c) => `(${r2(c[0])}, ${r2(c[1])})`;
  const j3 = (v) => v.toFixed(3);

  function probeOf(st) {
    const gap = (i) => {
      const d = st.dists[i].slice().sort((a, b) => a - b);
      return d[0] > 0.2 ? d[1] - d[0] : -1;
    };
    const all = data.map((_, i) => i);
    const moved = st.iter && st.nChanged ? all.filter((i) => st.changed[i]) : all;
    const clear = moved.filter((i) => gap(i) >= 0.1);
    if (!clear.length) return moved.reduce((b, i) => (gap(i) > gap(b) ? i : b), moved[0]);
    return clear.reduce((b, i) => (gap(i) < gap(b) ? i : b), clear[0]);
  }

  function mover(st) {
    return st.before.reduce((b, c, j) => (Math.hypot(st.after[j][0] - c[0], st.after[j][1] - c[1]) > Math.hypot(st.after[b][0] - st.before[b][0], st.after[b][1] - st.before[b][1]) ? j : b), 0);
  }

  function story(st, ph, probe) {
    const d = st.dists[probe];
    const a = st.A[probe];
    if (ph === 0) {
      const lead = st.iter === 0
        ? `The three [[centroids|centroid]] start at three random points, none in the top blob. Each point joins the nearest one.`
        : `Each point joins its nearest centroid; ${st.nChanged} switch cluster.`;
      return {
        what: `${lead} The ringed point is ${d.map((v, j) => `${v.toFixed(2)} from c${SUB[j]}`).join(", ")}, so it joins c${SUB[a]}.`,
        why: st.iter === 0
          ? `This gives the first [[inertia]] J = ${st.Jassign.toFixed(2)}. Every later phase can only lower it.`
          : `A point only moves to a closer centroid, so its squared distance can only shrink: J ${st.Jprev.toFixed(3)} → ${st.Jassign.toFixed(3)}.`,
        call: [[sx(data[probe].x[0]), sy(data[probe].x[1])], `to c₁ ${d[0].toFixed(2)} · c₂ ${d[1].toFixed(2)} · c₃ ${d[2].toFixed(2)}`, d.map((v) => v.toFixed(2)).join(" · ")],
      };
    }
    if (ph === 1) {
      const j = mover(st);
      const far = Math.hypot(st.after[j][0] - st.before[j][0], st.after[j][1] - st.before[j][1]);
      return {
        what: far < 1e-12
          ? `Each centroid moves to the [[mean]] of its points, but no assignment changed, so no centroid moves. J stays ${st.Jupdate.toFixed(3)}.`
          : `Each centroid moves to the [[mean]] of its points. c${SUB[j]} travels farthest, ${far.toFixed(2)}. J ${st.Jassign.toFixed(3)} → ${st.Jupdate.toFixed(3)}.`,
        why: "The mean is the one place with the smallest total squared distance to a set of points, so this phase can only lower J too.",
        call: far < 1e-12 ? null : [[sx(st.after[j][0]), sy(st.after[j][1])], `${pt(st.before[j])} → ${pt(st.after[j])}`, `→ ${pt(st.after[j])}`],
      };
    }
    if (st.done) {
      return {
        what: `No point changed cluster, so the means did not move: [[Lloyd's algorithm|lloyd]] has [[converged]] after ${st.iter + 1} rounds, J = ${st.Jupdate.toFixed(3)}.`,
        why: "Assignment and centroids now agree, a [[fixed point]]. It is a [[local minimum]] of J: a different start can end somewhere else.",
      };
    }
    return {
      what: st.iter === 0
        ? `All ${data.length} points got a cluster for the first time, so the answer is not settled yet. Repeat.`
        : `${st.nChanged} point${st.nChanged === 1 ? "" : "s"} changed cluster this round, so the centroids may still move. Repeat.`,
      why: "Each round lowers J or leaves it equal, and there are only finitely many ways to split the points, so the loop must stop.",
    };
  }

  let flashed = -1;
  function render(s) {
    const st = steps[s.step];
    const ph = s.phase;
    const fr = ease(s.frac);
    const live = s.detail;
    const C = ph === 0 ? st.before : ph === 1 && fr < 1 ? st.before.map((c, j) => [lerp(c[0], st.after[j][0], fr), lerp(c[1], st.after[j][1], fr)]) : st.after;
    const newA = ph > 0 || s.frac >= 0.5;
    const shownA = newA ? st.A : st.prevA;
    const probe = probeOf(st);

    phaseEl.textContent = live ? `${ph + 1}/${P}  ${TITLES[ph]}` : "running · one round per step";

    drawShade(C);

    for (let j = 0; j < K; j++) {
      const path = [init[j], ...steps.slice(0, s.step).map((x) => x.after[j]), C[j]];
      trails[j].setAttribute("d", path.map((c, k) => `${k ? "L" : "M"}${sx(c[0]).toFixed(1)},${sy(c[1]).toFixed(1)}`).join(""));
      set(trails[j], { stroke: css(colour(j)) });
      crumbs[j].forEach((cr, k) => {
        const c = k < path.length - 1 ? path[k] : null;
        if (c) set(cr, { cx: sx(c[0]), cy: sy(c[1]), fill: css(colour(j)), visibility: "visible" });
        else set(cr, { visibility: "hidden" });
      });
      const fill = legible(colour(j), T.card);
      set(cents[j].disc, { cx: sx(C[j][0]), cy: sy(C[j][1]), fill: css(fill) });
      set(cents[j].lbl, { x: sx(C[j][0]), y: sy(C[j][1]) + 4.5, class: "clbl " + inkOn(fill) });
      cents[j].disc.setAttribute("class", live && ph === 1 ? "cent on" : "cent");
    }

    pts.forEach((c, i) => {
      const a = shownA ? shownA[i] : -1;
      const mark = live && st.iter > 0 && st.changed[i] && ((ph === 0 && newA) || ph === 2);
      set(c, { fill: a < 0 ? css(T.faint) : css(colour(a)), class: mark ? "pt changed" : "pt" });
    });

    spokes.forEach((ln, i) => {
      const on = live && ph === 1;
      const j = st.A[i];
      set(ln, { x1: sx(data[i].x[0]), y1: sy(data[i].x[1]), x2: sx(C[j][0]), y2: sy(C[j][1]), stroke: css(colour(j)), visibility: on ? "visible" : "hidden" });
    });

    const probing = live && ph === 0;
    const px = data[probe].x;
    set(ring, { cx: sx(px[0]), cy: sy(px[1]), visibility: probing ? "visible" : "hidden" });
    probes.forEach((ln, j) => {
      set(ln, { x1: sx(px[0]), y1: sy(px[1]), x2: sx(C[j][0]), y2: sy(C[j][1]), visibility: probing ? "visible" : "hidden", class: j === st.A[probe] && newA ? "probe win" : "probe" });
    });

    trows.forEach((r, j) => {
      r.sw.style.background = css(colour(j));
      const moving = live && ph === 1;
      const moved = Math.hypot(st.after[j][0] - st.before[j][0], st.after[j][1] - st.before[j][1]) > 1e-12;
      r.pos.textContent = moving && moved ? `${pt(st.before[j])} → ${pt(st.after[j])}` : pt(ph === 0 ? st.before[j] : st.after[j]);
      r.n.textContent = shownA ? String(shownA.filter((a) => a === j).length) : "–";
      r.tr.className = moving && moved ? "changed" : "";
    });

    const k = 2 * s.step + (ph === 0 ? 0 : 1);
    const jNow = ph === 0 ? st.Jassign : ph === 1 && fr < 1 ? inertia(data, st.A, C) : st.Jupdate;
    set(cursor, { x1: lx(k), x2: lx(k) });
    set(dot, { cx: lx(k), cy: ly(jNow) });

    const text = [
      `k = ${K}`,
      `round ${s.step + 1}`,
      `J = ${j3(st.Jassign)}`,
      `J ${j3(st.Jassign)} → ${j3(st.Jupdate)}`,
      st.done ? "0 changed: stop" : `${st.nChanged} changed: repeat`,
    ];
    rows.forEach((row, n) => {
      row.classList.toggle("on", live && n === ph + 2);
      vals[n].textContent = !live || n < 2 || n <= ph + 2 ? text[n] : "";
    });

    if (live) {
      const tale = story(st, ph, probe);
      narrate(say, tale, GLOSSARY);
      if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 14, short: tale.call[2] });
      else note.hide();
    } else {
      narrate(say, {
        what: `Round ${s.step + 1} of ${steps.length}: J = ${st.Jupdate.toFixed(3)}, ${st.nChanged} point${st.nChanged === 1 ? "" : "s"} changed cluster.`,
        why: "Watch the centroids crawl for a few rounds, then break free and settle one per blob.",
      }, GLOSSARY);
      note.hide();
    }

    const updated = live && ph === 1 && s.frac >= 1;
    const key = s.step * P + ph;
    readout(out, [
      `round ${s.step + 1}/${steps.length}`,
      { text: updated ? `J ${j3(st.Jassign)} → ${j3(st.Jupdate)}` : `J ${j3(ph === 0 ? st.Jassign : st.Jupdate)}`, changed: updated && flashed !== key },
      `${st.nChanged} changed`,
    ]);
    if (updated) flashed = key;
  }

  render.facts = (s) => {
    const st = steps[s.step];
    const A = assign(data, st.before);
    const after = means(data, A, st.before);
    const facts = [{ node: out, text: `round ${s.step + 1}/`, what: "readout round" }];
    if (s.phase === 0) facts.push({ node: out, text: `J ${j3(inertia(data, A, st.before))}`, what: "inertia after assigning" });
    else facts.push({ node: out, text: j3(inertia(data, A, after)), what: "inertia after the update" });
    if (s.phase === 2) {
      after.forEach((c, j) => facts.push({ node: trows[j].pos, text: pt(c), what: `c${SUB[j]} in the table` }));
      const changed = s.step ? A.filter((a, i) => a !== assign(data, steps[s.step - 1].before)[i]).length : data.length;
      facts.push({ node: out, text: `${changed} changed`, what: "points that changed cluster" });
    }
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
    shadeKey = "";
  };

  createPlayer({
    root,
    steps: steps.length,
    phases: P,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 1.2 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 3000 },
  });
}
