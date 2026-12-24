import { el, set, readTokens, mixRgb, css, diverging, fmt, inkOn, legible, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, softmax, dot, PHASES, ATT } from "./model.mjs";

const TITLES = ["take the next query", "score the query against every key", "softmax into weights", "weighted sum of values"];

const SUB = ["₁", "₂", "₃", "₄", "₅", "₆"];

const GLOSSARY = {
  embedding: "The vector of numbers that stands for a token. Here 4 numbers per word, drawn at random.",
  query: "q = x·W_Q: what this token is looking for in the others.",
  key: "k = x·W_K: what a token offers to be matched against a query.",
  value: "v = x·W_V: what a token passes on to whoever attends to it.",
  "dot product": "q·k = q₁k₁ + q₂k₂ + q₃k₃. Large when the two vectors point the same way.",
  softmax: "softmax(s)_j = e^s_j / Σ e^s: turns any scores into positive weights that sum to 1, keeping their order.",
  saturate: "When one score is far above the rest, softmax gives it almost all the weight and the others almost none, so their gradients vanish.",
  "weighted average": "A sum of vectors with non-negative weights that add up to 1. It always lies between the vectors it mixes.",
};

function main() {
  const { cfg, X, WQ, WK, WV, Q, K, V, steps } = run();
  const n = cfg.tokens.length;
  const d = cfg.dK;
  const P = PHASES.length;
  const W = cfg.tokens;
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "faint", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);
  const narrow = matchMedia("(max-width: 640px)");

  const svg = document.getElementById("attn");
  const cw = 48;
  const ch = 30;
  const xQ = 62;
  const xA = 220;
  const xO = 474;
  const yK = 66;
  const yS = 172;
  const yA = 232;
  const yV = 398;
  const phaseText = el("text", { x: 14, y: 24, class: "phase" }, svg);
  const gCells = el("g", {}, svg);
  const gFocus = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const cell = (x, y) => {
    const r = el("rect", { x: x + 1.5, y: y + 1.5, width: cw - 3, height: ch - 3, rx: 4, class: "cell" }, gCells);
    const t = el("text", { x: x + cw / 2, y: y + ch / 2 + 4.5, class: "cv" }, gCells);
    return { r, t, mid: [x + cw / 2, y + ch / 2] };
  };
  const block = (x, y, rows, cols) => Array.from({ length: rows }, (_, a) => Array.from({ length: cols }, (_, b) => cell(x + b * cw, y + a * ch)));
  const cQ = block(xQ, yA, n, d);
  const cK = block(xA, yK, d, n);
  const cV = block(xA, yV, d, n);
  const [cS] = block(xA, yS, 1, n);
  const cA = block(xA, yA, n, n);
  const cO = block(xO, yA, n, d);

  W.forEach((w, j) => {
    el("text", { x: xA + j * cw + cw / 2, y: 54, class: "word", text: w }, svg);
    el("text", { x: xQ - 8, y: yA + j * ch + ch / 2 + 4.5, class: "word end", text: w }, svg);
  });
  el("text", { x: xA - 10, y: yK + (d * ch) / 2 + 5, class: "mname end", text: "Kᵀ" }, svg);
  el("text", { x: xA - 10, y: yV + (d * ch) / 2 + 5, class: "mname end", text: "Vᵀ" }, svg);
  el("text", { x: xQ + (d * cw) / 2, y: yA + n * ch + 22, class: "mname", text: "Q" }, svg);
  const sName = el("text", { x: xA - 10, y: yS + ch / 2 + 4.5, class: "mname end" }, svg);
  el("text", { x: xA + (n * cw) / 2, y: yA - 9, class: "mname", text: "↓ softmax, one row per query" }, svg);
  el("text", { x: xO + (d * cw) / 2, y: yA + n * ch + 22, class: "mname", text: "output" }, svg);

  const frame = (x, y, w, h) => el("rect", { x, y, width: w, height: h, rx: 6, class: "focus" }, gFocus);
  const fQ = frame(xQ - 1, 0, d * cw + 2, ch + 2);
  const fK = frame(xA - 1, yK - 1, n * cw + 2, d * ch + 2);
  const fKj = frame(0, yK - 1, cw + 2, d * ch + 2);
  const fSj = frame(0, yS - 1, cw + 2, ch + 2);
  const fS = frame(xA - 1, yS - 1, n * cw + 2, ch + 2);
  const fV = frame(xA - 1, yV - 1, n * cw + 2, d * ch + 2);
  const fA = frame(xA - 1, 0, n * cw + 2, ch + 2);
  const fO = frame(xO - 1, 0, d * cw + 2, ch + 2);
  const fQall = frame(xQ - 1, yA - 1, d * cw + 2, n * ch + 2);
  const note = createCallout(svg, gNotes, "note");

  const xBody = document.querySelector("#emb tbody");
  const xRows = X.map((x, i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>${W[i]}</th>` + x.map(() => "<td></td>").join("");
    xBody.appendChild(tr);
    return { tr, tds: [...tr.querySelectorAll("td")] };
  });

  const wBody = document.querySelector("#wts tbody");
  wBody.innerHTML = Array.from({ length: cfg.dModel }, (_, r) => `<tr>${[WQ, WK, WV].map((M) => M[r].map((v) => `<td>${fmt(v, 1)}</td>`).join("")).join('<td class="gap"></td>')}</tr>`).join("");

  const bars = document.getElementById("bars");
  const BW = 340;
  const BH = 170;
  const bp = { l: 14, r: 14, t: 26, b: 30 };
  const slot = (BW - bp.l - bp.r) / n;
  const by = (v) => bp.t + (1 - v) * (BH - bp.t - bp.b);
  el("line", { x1: bp.l, x2: BW - bp.r, y1: by(0), y2: by(0), class: "base" }, bars);
  const gBars = el("g", {}, bars);
  const barEls = W.map((w, j) => {
    const x = bp.l + j * slot + slot * 0.22;
    const bw = slot * 0.56;
    const raw = el("rect", { x: x - 3, width: bw + 6, class: "rawbar" }, gBars);
    const bar = el("rect", { x, width: bw, class: "bar" }, gBars);
    const val = el("text", { x: x + bw / 2, class: "bval" }, gBars);
    const rval = el("text", { x: x + bw / 2, class: "rval" }, gBars);
    el("text", { x: x + bw / 2, y: BH - 10, class: "bword", text: w }, gBars);
    return { raw, bar, val, rval };
  });
  const barsWait = el("text", { x: BW / 2, y: by(0.5), class: "bwait", text: "weights appear after softmax" }, bars);
  const barsTitle = document.getElementById("bars-title");

  const rows = [...document.querySelectorAll("#code .row")];
  const vals = rows.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const num = (v) => (narrow.matches ? (v < 0 && Math.abs(v) >= 0.05 ? "−" : "") + Math.abs(v).toFixed(1).replace(/^0/, "") : fmt(v, 2));
  const wnum = (v) => (narrow.matches ? v.toFixed(2).replace(/^0/, "") : v.toFixed(2));
  const r2 = (v) => fmt(v, 2);
  const vec = (a) => `(${a.map(r2).join(", ")})`;
  const q = (i) => `"${W[i]}"`;
  const top = (a) => a.map((v, j) => [v, j]).sort((x, y) => y[0] - x[0]);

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

  const weightFill = (w) => mixRgb(T.mid, T.pos, Math.min(1, w) ** 0.7);

  function story(st, ph, step) {
    const i = st.i;
    const best = top(st.weights)[0][1];
    const bestS = top(st.scores)[0][1];
    if (ph === 0) {
      if (step === 0) {
        return {
          what: `Each word's [[embedding]] x (4 numbers) times three matrices gives its [[query]] (what it looks for), [[key]] (what it can be matched on) and [[value]] (what it passes on).`,
          why: "Q has one row per word. K and V lie on their side, one column per word, so every column below belongs to one word.",
          call: [cQ[i][0].mid, `${X[i].map((x, r) => `${fmt(x, 1).replace("+", "")}×${fmt(WQ[r][0], 1).replace("+", "")}`).join(" + ")} = ${r2(Q[i][0])}`, `q${SUB[i]} = x${SUB[i]}·W_Q`],
        };
      }
      return {
        what: `Next query: ${q(i)}, q${SUB[i]} = ${vec(st.q)}, row ${i + 1} of Q.`,
        why: "The keys and values stay the same for every query. What changes is how well they match it.",
      };
    }
    if (ph === 1) {
      return {
        what: `Take the [[dot product]] of q${SUB[i]} with every key and divide by √${d}. A larger score is a better match; ${q(bestS)} is best with ${st.dots[bestS].toFixed(2)} / √${d} = ${st.scores[bestS].toFixed(2)}.`,
        why: `Longer vectors give larger dot products. Dividing by √d_k (here d_k = ${d}) cancels that growth, so softmax does not [[saturate]].`,
        call: [cS[narrow.matches ? n - 1 : bestS].mid, `q${SUB[i]}·k${SUB[bestS]} / √${d} = ${st.dots[bestS].toFixed(2)} / √${d} = ${st.scores[bestS].toFixed(2)}`, `${st.dots[bestS].toFixed(2)}${narrow.matches ? `/√${d}=` : ` / √${d} = `}${st.scores[bestS].toFixed(2)}`],
      };
    }
    if (ph === 2) {
      const z = st.scores.reduce((s, v) => s + Math.exp(v), 0);
      return {
        what: `[[Softmax]] raises e to each score and divides by the sum of all five (${z.toFixed(2)}). The word ${q(best)} gets ${st.weights[best].toFixed(2)} of the attention.`,
        why: "e to any power is positive, so even a negative score gets some weight. The five weights add up to 1, which makes the next step a [[weighted average]].",
        call: [cA[i][best].mid, `e^${st.scores[best].toFixed(2)} / ${z.toFixed(2)} = ${st.weights[best].toFixed(2)}`, `a = ${st.weights[best].toFixed(2)}`],
      };
    }
    const [a, b] = top(st.weights);
    return {
      what: `The output for ${q(i)} is the values mixed by these weights: o${SUB[i]} = ${vec(st.out)}, with the most weight on ${q(a[1])} (${a[0].toFixed(2)}) and ${q(b[1])} (${b[0].toFixed(2)}).`,
      why: a[1] === i ? "Each output is a blend of all five values, led by the words the query matched best." : `This is how context moves between words: the output for ${q(i)} now carries mostly what ${q(a[1])} passed on.`,
      call: [cO[i][0].mid, `${a[0].toFixed(2)}·v${SUB[a[1]]} + ${b[0].toFixed(2)}·v${SUB[b[1]]} + …`, `o${SUB[i]} = Σ a·v`],
    };
  }

  function render(s) {
    const st = steps[s.step];
    const i = st.i;
    const ph = s.phase;
    const live = s.detail;

    phaseText.textContent = live ? `${ph + 1}/${P}  ${TITLES[ph]}` : "one query per step";

    for (let a = 0; a < n; a++) {
      for (let b = 0; b < d; b++) {
        paint(cQ[a][b], num(Q[a][b]), diverging(Q[a][b], 2.5, T));
        paint(cK[b][a], num(K[a][b]), diverging(K[a][b], 2.5, T));
        paint(cV[b][a], num(V[a][b]), diverging(V[a][b], 2.5, T));
        const oDone = a < i || (a === i && ph === 3);
        paint(cO[a][b], oDone ? num(steps[a].out[b]) : null, diverging(steps[a].out[b], 2.5, T));
      }
      for (let j = 0; j < n; j++) {
        const c = cA[a][j];
        if (a < i || (a === i && ph >= 2)) paint(c, wnum(steps[a].weights[j]), weightFill(steps[a].weights[j]));
        else paint(c, null);
      }
    }
    cS.forEach((c, j) => (ph >= 1 ? paint(c, num(st.scores[j]), diverging(st.scores[j], 2.5, T)) : paint(c, null)));
    sName.textContent = narrow.matches ? "scores" : `scores q${SUB[i]}Kᵀ / √${d}`;
    const bs = top(st.scores)[0][1];

    const show = (f, on, y) => set(f, { visibility: live && on ? "visible" : "hidden", ...(y === undefined ? {} : { y: y - 1 }) });
    show(fQall, ph === 0 && s.step === 0);
    show(fQ, (ph === 0 && s.step > 0) || ph === 1, yA + i * ch);
    show(fK, ph === 0 && s.step === 0);
    set(fKj, { x: xA + bs * cw - 1 });
    set(fSj, { x: xA + bs * cw - 1 });
    show(fKj, ph === 1);
    show(fSj, ph === 1);
    show(fS, ph === 2);
    show(fV, ph === 3 || (ph === 0 && s.step === 0));
    show(fA, ph >= 2, yA + i * ch);
    show(fO, ph === 3, yA + i * ch);

    xRows.forEach((r, a) => {
      r.tr.className = live && ph === 0 && (s.step === 0 || a === i) ? "on" : "";
      r.tds.forEach((td, b) => {
        const f = legible(diverging(X[a][b], 2.5, T), T.card);
        td.style.background = css(f);
        td.className = inkOn(f) === "ink-dark" ? "dk" : "lt";
        td.textContent = r2(X[a][b]);
      });
    });

    const shown = !live || ph >= 2;
    barsWait.setAttribute("visibility", shown ? "hidden" : "visible");
    barsTitle.textContent = `how "${W[i]}" splits its attention`;
    barEls.forEach((b, j) => {
      const w = st.weights[j];
      const r = st.raw[j];
      set(b.bar, { y: by(shown ? w : 0), height: shown ? by(0) - by(w) : 0, fill: css(weightFill(w)) });
      set(b.raw, { y: by(shown ? r : 0), height: shown ? by(0) - by(r) : 0, visibility: shown ? "visible" : "hidden" });
      const apart = r - w >= 0.15;
      set(b.val, { y: by(shown ? (apart ? w : Math.max(w, r)) : 0) - 6, text: shown ? w.toFixed(2) : "" });
      set(b.rval, { y: by(shown ? r : 0) - 6, text: shown && apart ? r.toFixed(2) : "" });
    });

    const line = ph === 0 ? (s.step === 0 ? 0 : 1) : ph + 1;
    const text = [
      `${n} × ${d} each`,
      `i = ${i + 1} ("${W[i]}")`,
      `s = [${st.scores.map(r2).join(" ")}]`,
      `a = [${st.weights.map((v) => v.toFixed(2)).join(" ")}]`,
      `o${SUB[i]} = ${vec(st.out)}`,
    ];
    rows.forEach((row, k) => {
      row.classList.toggle("on", live && k === line);
      vals[k].textContent = !live || k <= Math.max(1, line) ? text[k] : "";
    });

    if (live) {
      const tale = story(st, ph, s.step);
      narrate(say, tale, GLOSSARY);
      if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 8, short: tale.call[2] });
      else note.hide();
    } else {
      narrate(say, {
        what: `Query ${i + 1} of ${n}, "${W[i]}": its row of weights and its output o${SUB[i]} are done.`,
        why: "Watch the grid fill row by row. Every row is a different mix of the same five values.",
      }, GLOSSARY);
      note.hide();
    }

    readout(out, [
      `query ${i + 1}/${n}`,
      `"${W[i]}"`,
      shown ? `Σ a = ${st.sum.toFixed(6)}` : "Σ a = –",
    ]);
  }

  render.facts = (s) => {
    const st = steps[s.step];
    const i = st.i;
    const facts = [{ node: out, text: `query ${i + 1}/`, what: "readout query" }];
    if (!s.detail || s.phase >= 1) {
      const sc = K.map((k) => dot(Q[i], k) / Math.sqrt(d));
      facts.push({ node: vals[2], text: fmt(sc[0], 2), what: "first score in the code panel" });
      if (s.phase >= 2) {
        const a = softmax(sc);
        facts.push({ node: vals[3], text: a[n - 1].toFixed(2), what: "last weight in the code panel" });
        facts.push({ node: cA[i][0].t, text: a[0].toFixed(2).replace(narrow.matches ? /^0/ : /^$/, ""), what: "first weight in the grid" });
        if (s.phase === 3) facts.push({ node: vals[4], text: fmt(a.reduce((t, w, j) => t + w * V[j][0], 0), 2), what: "o_i first component" });
      }
    }
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
  };

  createPlayer({
    root,
    steps: n,
    phases: P,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 1.5 * P, detail: false },
    ],
    render,
    tour: { explainSteps: 2, fastSpeed: 1, hold: 3000 },
  });
}
