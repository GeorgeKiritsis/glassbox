import { el, set, readTokens, mixRgb, css, inkOn, legible, ease, lerp, narrate, createCode, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, OPS, INSERTS, PHASES, parent } from "./model.mjs";

const GLOSSARY = {
  "heap property": "Every parent is ≤ each of its children. It makes the root the smallest value of all.",
  complete: "Every level of the tree is full except the last, which fills from the left. That is what lets an array hold the tree with no gaps.",
  root: "The top node, a[0]. It has no parent.",
  leaf: "A node with no children: its first child's index 2i + 1 is past the end of the array.",
  "sift up": "Swap a value with its parent while it is smaller, so it climbs to where it belongs.",
  "sift down": "Swap a value with its smaller child while that child is smaller, so it sinks to where it belongs.",
  heapsort: "Insert everything, then extract until empty: the values come out sorted, in O(n log n).",
};

const CAP = INSERTS.length;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function main() {
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "line", "pos", "neg", "mid", "accent", "faint"];
  let T = readTokens(names);
  const result = run(OPS);
  const events = result.events;

  const svg = document.getElementById("tree");
  const R = 21;
  const LEVEL_Y = [70, 140, 210, 280];
  const slot = (i) => {
    const d = Math.floor(Math.log2(i + 1));
    const k = i - (2 ** d - 1);
    return [20 + ((k + 0.5) * 600) / 2 ** d, LEVEL_Y[d]];
  };
  const CW = 58;
  const AX = (640 - CW * CAP) / 2;
  const AY = 362;
  const AH = 42;
  const cellX = (i) => AX + CW * i + CW / 2;

  const phaseText = el("text", { x: 16, y: 26, class: "phase" }, svg);
  const gEdges = el("g", {}, svg);
  const gSlots = el("g", {}, svg);
  const gNodes = el("g", {}, svg);
  const gArr = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const edges = [];
  for (let c = 1; c < CAP; c++) {
    const [x1, y1] = slot(parent(c));
    const [x2, y2] = slot(c);
    edges[c] = el("line", { id: "edge" + c, x1, y1, x2, y2, class: "edge" }, gEdges);
  }
  const tidx = [];
  for (let i = 0; i < CAP; i++) {
    const [x, y] = slot(i);
    el("circle", { cx: x, cy: y, r: R, class: "slot" }, gSlots);
    tidx[i] = el("text", { x, y: y + R + 15, class: "tidx", text: String(i) }, gSlots);
  }
  el("text", { x: AX, y: AY - 12, class: "slabel", text: "THE SAME HEAP AS AN ARRAY a" }, gArr);
  const aidx = [];
  for (let i = 0; i < CAP; i++) {
    el("rect", { x: AX + CW * i + 2, y: AY, width: CW - 4, height: AH, rx: 6, class: "cell empty" }, gArr);
    aidx[i] = el("text", { x: cellX(i), y: AY + AH + 20, class: "aidx", text: String(i) }, gArr);
  }

  const ghost = el("g", { visibility: "hidden" }, gNodes);
  const ghostC = el("circle", { r: R, class: "ghost" }, ghost);
  const ghostT = el("text", { y: 5, class: "gval" }, ghost);
  const ghostCell = el("g", { visibility: "hidden" }, gArr);
  el("rect", { x: -CW / 2 + 2, y: AY, width: CW - 4, height: AH, rx: 6, class: "ghost" }, ghostCell);
  const ghostCellT = el("text", { y: AY + AH / 2 + 5, class: "gval" }, ghostCell);

  const nodes = {};
  for (const v of INSERTS) {
    const g = el("g", { id: "node" + v, visibility: "hidden" }, gNodes);
    const ring = el("circle", { r: R + 5, class: "ring" }, g);
    const body = el("circle", { r: R, class: "node" }, g);
    const val = el("text", { y: 5, class: "val", text: String(v) }, g);
    const cg = el("g", { id: "cell" + v, visibility: "hidden" }, gArr);
    const cring = el("rect", { x: -CW / 2 - 1, y: AY - 3, width: CW + 2, height: AH + 6, rx: 8, class: "ring" }, cg);
    const cbody = el("rect", { x: -CW / 2 + 2, y: AY, width: CW - 4, height: AH, rx: 6, class: "cell" }, cg);
    const cval = el("text", { y: AY + AH / 2 + 5, class: "val", text: String(v) }, cg);
    nodes[v] = { g, ring, body, val, cg, cring, cbody, cval };
  }
  const note = createCallout(svg, gNotes, "note");

  const opsEl = document.getElementById("ops");
  const chips = OPS.map((o) => {
    const li = document.createElement("li");
    opsEl.appendChild(li);
    return li;
  });
  const nowEl = document.getElementById("now");
  const code = createCode();
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const mid = (i, j) => {
    const [x1, y1] = slot(i);
    const [x2, y2] = slot(j);
    return [(x1 + x2) / 2, (y1 + y2) / 2];
  };

  function story(ev, ph, last) {
    if (ev.kind === "append") {
      const n = ev.i;
      if (ph === 0) {
        return {
          what: `insert(${ev.x}): the heap holds n = ${n} ${n === 1 ? "value" : "values"}, so ${ev.x} goes into a[${n}], the first free slot${n ? ", the next leaf of the tree" : ", the root"}.`,
          why: "Filling slots left to right keeps the tree [[complete]], so a node's parent and children are found by index arithmetic, not pointers.",
          call: [slot(ev.i), `a[${ev.i}] ← ${ev.x}`],
        };
      }
      const st = ev.after;
      return {
        what: n ? `a[${n}] = ${ev.x} and n goes ${n} → ${n + 1}. Its parent is a[${parent(n)}] = ${st.a[parent(n)]}.` : `a[0] = ${ev.x} and n goes 0 → 1. ${ev.x} is the [[root]].`,
        why: n ? "Every other edge was already in order, so the edge from the new leaf to its parent is the only place the [[heap property]] can break." : "A single value is always a heap: there is no edge to check.",
      };
    }
    if (ev.kind === "up") {
      if (ev.root) {
        if (ph === 0) {
          return {
            what: ev.n === 1 ? `${ev.x} is at a[0], the [[root]]. It has no parent, so there is nothing to compare.` : `${ev.x} reached a[0], the [[root]]. It has no parent left to compare with.`,
            why: ev.n === 1 ? "The loop test i > 0 fails at once." : "Every value it passed on the way up was bigger, so it is now the smallest value in the heap.",
            call: [slot(0), "i = 0: no parent"],
          };
        }
        return {
          what: `insert(${ev.x}) is done after ${plural(ev.opSwaps, "swap")}. ${ev.x} is the minimum, at a[0].`,
          why: "Each swap climbs one level, and the tree is only ⌊log₂ n⌋ + 1 levels deep, so an insert takes O(log n) steps.",
        };
      }
      const rel = ev.x < ev.ap ? "<" : ev.x === ev.ap ? "=" : ">";
      if (ph === 0) {
        return {
          what: `Compare ${ev.x} at a[${ev.i}] with its parent: parent(${ev.i}) = ⌊(${ev.i} − 1)/2⌋ = ${ev.p}, and a[${ev.p}] = ${ev.ap}.`,
          why: ev.swap ? `The parent is bigger: that edge breaks the [[heap property]], which needs every parent ≤ its children.` : "A parent must be ≤ its children. Here it is, so this edge is in order.",
          call: [mid(ev.i, ev.p), `${ev.x} ${rel} ${ev.ap} → ${ev.swap ? "swap" : "stop"}`, `${ev.x} ${rel} ${ev.ap}`],
        };
      }
      if (ev.swap) {
        return {
          what: `[[Sift up|sift up]]: swap them. ${ev.x} moves up to a[${ev.p}], ${ev.ap} moves down to a[${ev.i}], and i goes ${ev.i} → ${ev.p}.`,
          why: `${ev.ap} now sits above values that were already below it, so its edges are fine. Only ${ev.x} and its new parent are left to check.`,
        };
      }
      return {
        what: `${ev.x} ${rel} ${ev.ap}, so ${ev.x} stays at a[${ev.i}]. insert(${ev.x}) is done after ${plural(ev.opSwaps, "swap")}.`,
        why: "Every edge is in order again. The values above it were already ≤ its parent, so they are ≤ it too.",
      };
    }
    if (ev.kind === "take") {
      if (ph === 0) {
        return {
          what: `extractMin(): the minimum is always the [[root]], a[0] = ${ev.min}. It is the value we return.`,
          why: "The [[heap property]] makes every parent ≤ its children, so by following parents up, nothing in the tree can be smaller than the root.",
          call: [slot(0), `min = a[0] = ${ev.min}`, `min = ${ev.min}`],
        };
      }
      return {
        what: ev.n ? `Remove ${ev.min}. The last value, a[${ev.n0 - 1}] = ${ev.last}, moves into a[0] and n goes ${ev.n0} → ${ev.n}.` : `Remove ${ev.min}. The heap is now empty.`,
        why: "Emptying the last slot, not a[0], keeps the used slots a[0..n−1] contiguous, so the tree stays [[complete]]. The moved value may be too big for the root.",
        call: ev.n ? [slot(0), `a[0] ← a[${ev.n0 - 1}] = ${ev.last}`, `a[0] ← ${ev.last}`] : null,
      };
    }
    // down
    if (ph === 0) {
      if (ev.leaf) {
        return {
          what: `${ev.x} at a[${ev.i}] is a [[leaf]]: its first child's index would be 2 × ${ev.i} + 1 = ${ev.l}, but the last index in use is n − 1 = ${ev.n - 1}.`,
          why: "With no child below it, nothing can be smaller underneath, so the sift has to stop.",
          call: [slot(ev.i), `child index 2×${ev.i}+1 = ${ev.l} ≥ n = ${ev.n}`, `index ${ev.l} ≥ n`],
        };
      }
      const two = ev.kids.length === 2;
      const rel = ev.ac < ev.x ? "<" : ev.ac === ev.x ? "=" : ">";
      return {
        what: two
          ? `[[Sift down]]: ${ev.x} at a[${ev.i}] has children a[${ev.l}] = ${ev.kids[0]} and a[${ev.r}] = ${ev.kids[1]}. The smaller is a[${ev.c}] = ${ev.ac}; compare it with ${ev.x}.`
          : `[[Sift down]]: ${ev.x} at a[${ev.i}] has one child, a[${ev.l}] = ${ev.ac} (index ${ev.r} is past the last index ${ev.n - 1}). Compare it with ${ev.x}.`,
        why: two ? "Only the smaller child can move up: it is ≤ its sibling, so it can be the parent of both." : "A parent must be ≤ its children; this one child is the only edge to check.",
        call: [slot(ev.i), two ? `min(${ev.kids[0]}, ${ev.kids[1]}) = ${ev.ac} ${rel} ${ev.x} → ${ev.swap ? "swap" : "stop"}` : `${ev.ac} ${rel} ${ev.x} → ${ev.swap ? "swap" : "stop"}`, `${ev.ac} ${rel} ${ev.x}`],
      };
    }
    if (ev.swap) {
      const two = ev.kids.length === 2;
      return {
        what: `Swap them: ${ev.ac} moves up to a[${ev.i}], ${ev.x} moves down to a[${ev.c}], and i goes ${ev.i} → ${ev.c}.`,
        why: two ? `${ev.ac} is now the parent of ${ev.x} and of ${ev.kids.find((v) => v !== ev.ac)}, and it is smaller than both. Only ${ev.x}'s new edges are left to check.` : `${ev.ac} is now the parent of ${ev.x} and smaller than it. Only ${ev.x}'s new edges are left to check.`,
      };
    }
    const outSoFar = ev.after.out;
    return {
      what: `${ev.x} stays at a[${ev.i}]. extractMin() returns ${ev.min} after ${plural(ev.opSwaps, "swap")}; the heap holds n = ${ev.n}.`,
      why: last
        ? `The minimums came out in increasing order: ${outSoFar.join(", ")}. Extracting until empty would sort every value: that is [[heapsort]].`
        : `Every edge is in order again, so a[0] = ${ev.after.a[0]} is the next minimum. So far out: ${outSoFar.join(", ")}.`,
    };
  }

  // A comparison happens in the look phase, so it is counted there.
  const shownComps = (ev, ph) => (ph === 1 || ev.kind === "up" || ev.kind === "down" ? ev.after.comps : ev.before.comps);
  const titleBox = () => {
    const b = phaseText.getBBox();
    return { x: b.x - 4, y: b.y - 4, width: b.width + 8, height: b.height + 8 };
  };

  function title(ev, ph) {
    if (ev.kind === "append") return ph === 0 ? `insert(${ev.x}): next free slot a[${ev.i}]` : `${ev.x} written to a[${ev.i}]`;
    if (ev.kind === "up") {
      if (ev.root) return ph === 0 ? `${ev.x} is at the root` : `insert(${ev.x}) done`;
      return ph === 0 ? `sift up: ${ev.x} vs parent ${ev.ap}` : ev.swap ? `${ev.x} up, ${ev.ap} down` : `insert(${ev.x}) done`;
    }
    if (ev.kind === "take") return ph === 0 ? `extractMin(): the root is ${ev.min}` : `${ev.min} removed; last value ${ev.last} moves to the root`;
    if (ev.leaf) return ph === 0 ? `${ev.x} is a leaf` : `extractMin() returns ${ev.min}`;
    return ph === 0 ? `sift down: ${ev.x} vs smaller child ${ev.ac}` : ev.swap ? `${ev.ac} up, ${ev.x} down` : `extractMin() returns ${ev.min}`;
  }

  function render(s) {
    const ev = events[s.step];
    const ph = s.phase;
    const last = s.step === events.length - 1;
    const st = ph === 0 ? ev.before : ev.after;
    const prev = ev.before;
    const a = st.a;
    const n = a.length;
    const t = ph === 1 && s.detail ? ease(s.frac) : 1;

    phaseText.textContent = title(ev, ph);

    const posOf = (arr) => Object.fromEntries(arr.map((v, k) => [v, k]));
    const from = posOf(prev.a);
    const to = posOf(a);

    const focus = new Set();
    if (ev.kind === "append" && ph === 1) focus.add(ev.x);
    if (ev.kind === "up") {
      focus.add(ev.x);
      if (!ev.root && (ph === 0 || ev.swap)) focus.add(ev.ap);
    }
    if (ev.kind === "take") focus.add(ph === 0 ? ev.min : ev.last);
    if (ev.kind === "down") {
      focus.add(ev.x);
      if (!ev.leaf) {
        if (ph === 0) for (const v of ev.kids) focus.add(v);
        else if (ev.swap) focus.add(ev.ac);
      }
    }
    const moving = ev.kind === "take" ? (ph === 1 ? ev.last : null) : ev.x;

    for (const v of INSERTS) {
      const nd = nodes[v];
      const k = to[v];
      if (k === undefined) {
        set(nd.g, { visibility: "hidden" });
        set(nd.cg, { visibility: "hidden" });
        continue;
      }
      const k0 = from[v] ?? k;
      const [x0, y0] = slot(k0);
      const [x1, y1] = slot(k);
      const x = lerp(x0, x1, t);
      const y = lerp(y0, y1, t);
      set(nd.g, { visibility: "visible", transform: `translate(${x.toFixed(2)},${y.toFixed(2)})` });
      set(nd.cg, { visibility: "visible", transform: `translate(${lerp(cellX(k0), cellX(k), t).toFixed(2)},0)` });
      const raw = v === moving ? mixRgb(T.card, T.accent, 0.32) : mixRgb(T.card, T.ink, 0.1);
      const fill = legible(raw, T.card);
      set(nd.body, { fill: css(fill) });
      set(nd.cbody, { fill: css(fill) });
      const ink = inkOn(fill);
      nd.val.setAttribute("class", "val " + ink);
      nd.cval.setAttribute("class", "val " + ink);
      const on = focus.has(v) ? "ring on" : "ring";
      nd.ring.setAttribute("class", on);
      nd.cring.setAttribute("class", on);
    }

    for (let c = 1; c < CAP; c++) {
      if (c >= n) edges[c].setAttribute("class", "edge off");
      else edges[c].setAttribute("class", a[parent(c)] > a[c] ? "edge bad" : "edge");
    }
    for (let i = 0; i < CAP; i++) {
      tidx[i].setAttribute("y", String(slot(i)[1] + R + (s.narrow ? 24 : 20)));
      aidx[i].setAttribute("class", "aidx" + (i < n ? " n" : ""));
    }

    if (ev.kind === "append" && ph === 0) {
      const [gx, gy] = slot(ev.i);
      set(ghost, { visibility: "visible", transform: `translate(${gx},${gy})` });
      ghostT.textContent = String(ev.x);
      set(ghostCell, { visibility: "visible", transform: `translate(${cellX(ev.i)},0)` });
      ghostCellT.textContent = String(ev.x);
    } else {
      set(ghost, { visibility: "hidden" });
      set(ghostCell, { visibility: "hidden" });
    }

    chips.forEach((li, k) => {
      const o = OPS[k];
      const doneOp = k < ev.op || (k === ev.op && ph === 1 && ((ev.kind === "up" && !ev.swap) || (ev.kind === "down" && !ev.swap)));
      const outIdx = OPS.slice(0, k).filter((p) => p.op === "extract").length;
      const ret = o.op === "extract" && (k < ev.op || (k === ev.op && !(ev.kind === "take" && ph === 0))) ? result.out[outIdx] : null;
      li.textContent = o.op === "insert" ? `insert(${o.x})` : ret != null ? `extractMin() → ${ret}` : "extractMin()";
      li.className = k === ev.op ? "now" : doneOp ? "done" : "";
    });

    let now = "";
    if (ev.kind === "append") now = `i = ${ev.i} · n = ${n}`;
    else if (ev.kind === "up") {
      const i = ph === 1 && ev.swap ? ev.p : ev.i;
      now = i === 0 ? "i = 0 · the root has no parent" : `i = ${i} · parent(${i}) = ⌊(${i} − 1)/2⌋ = ${parent(i)}`;
    } else if (ev.kind === "take") now = ph === 0 ? `n = ${ev.n0} · min = a[0]` : `i = 0 · n = ${ev.n}`;
    else {
      const i = ph === 1 && ev.swap ? ev.c : ev.i;
      const l = 2 * i + 1;
      now = l >= n ? `i = ${i} · child index 2×${i}+1 = ${l} ≥ n = ${n}` : `i = ${i} · children(${i}) = ${l}${l + 1 < n ? `, ${l + 1}` : ` (${l + 1} ≥ n)`}`;
    }
    nowEl.textContent = now;
    nowEl.className = "now on";

    const vals = new Array(8).fill("");
    let line;
    const ins = OPS[ev.op].op === "insert";
    if (ins) vals[0] = `a[${ev.kind === "append" ? ev.i : ev.after.a.length - 1}] ← ${ev.x}; n = ${ev.kind === "append" && ph === 0 ? ev.i : ev.after.a.length}`;
    else vals[3] = `min = ${ev.min}`;
    if (ev.kind === "append") line = 0;
    else if (ev.kind === "up") {
      vals[1] = ev.root ? "i = 0: stop" : `a[${ev.i}] = ${ev.x} ${ev.x < ev.ap ? "<" : "≥"} a[${ev.p}] = ${ev.ap}${ev.swap ? "" : ": stop"}`;
      if (ph === 1 && ev.swap) vals[2] = `swap ${ev.x}, ${ev.ap}; i ${ev.i} → ${ev.p}`;
      line = ph === 1 && ev.swap ? 2 : 1;
    } else if (ev.kind === "take") {
      line = 3 + ph;
      if (ph === 1) vals[4] = ev.n ? `a[0] ← ${ev.last}; n ${ev.n0} → ${ev.n}` : `n ${ev.n0} → 0`;
    } else {
      vals[4] = `n = ${ev.n}`;
      vals[5] = ev.leaf ? `2×${ev.i}+1 = ${ev.l} ≥ n: no child` : `c = ${ev.c}: ${ev.ac} ${ev.ac < ev.x ? "<" : "≥"} ${ev.x}${ev.swap ? "" : ": stop"}`;
      if (ph === 1 && ev.swap) vals[6] = `swap ${ev.x}, ${ev.ac}; i ${ev.i} → ${ev.c}`;
      if (ph === 1 && !ev.swap) vals[7] = `${ev.min}`;
      line = ph === 0 ? 5 : ev.swap ? 6 : 7;
    }
    code.show(line, vals);

    const tale = story(ev, ph, last);
    narrate(say, tale, GLOSSARY);
    if (tale.call && (s.frac >= 0.5 || !s.detail)) note.show(tale.call[0], tale.call[1], { gap: 8, short: tale.call[2], avoid: [titleBox()] });
    else note.hide();

    readout(out, [
      `step ${s.step + 1}/${events.length} · phase ${ph + 1}/2`,
      { text: `n = ${n}`, changed: ph === 1 && (ev.kind === "append" || ev.kind === "take") },
      { text: `comparisons ${shownComps(ev, ph)}`, changed: ph === 0 && ev.after.comps !== ev.before.comps },
      { text: `swaps ${st.swaps}`, changed: ph === 1 && ev.swap === true },
    ]);
  }

  render.facts = (s) => {
    const ev = events[s.step];
    const st = s.phase === 0 ? ev.before : ev.after;
    const facts = [
      { node: out, text: `comparisons ${shownComps(ev, s.phase)}`, what: "comparison count, counted in the phase that compares" },
      { node: out, text: `swaps ${st.swaps}`, what: "swap count" },
      { node: out, text: `n = ${st.a.length}`, what: "heap size" },
    ];
    st.a.forEach((v, i) => facts.push({ node: nodes[v].cval, text: String(v), what: `a[${i}] = ${v} in the array` }));
    st.out.forEach((v) => facts.push({ node: opsEl, text: `extractMin() → ${v}`, what: `extracted ${v}` }));
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
  };

  createPlayer({
    root,
    steps: events.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.6, detail: true },
      { label: "fast", rate: 4, detail: true },
    ],
    render,
    tour: { explainSteps: 6, fastSpeed: 1, hold: 3000 },
  });
}
