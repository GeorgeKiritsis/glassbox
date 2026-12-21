import { el, set, readTokens, mixRgb, css, inkOn, legible, ease, lerp, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, INPUT, PHASES } from "./model.mjs";

const GLOSSARY = {
  pivot: "The value a range is split around. Lomuto's scheme takes the last value of the range.",
  partition: "Rearrange a range so every value ≤ pivot comes first, then the pivot, then every value > pivot.",
  invariant: "A statement that is true before and after every step of a loop. Here: a[lo..i−1] ≤ pivot < a[i..j−1].",
  final: "A value at the index it will have in the sorted array. Quicksort never moves it again.",
  stack: "The list of ranges still to sort, last in first out. It plays the role of the recursive calls.",
  "in place": "The sort only swaps values inside the array. It needs no second array.",
};

const range = (r) => `[${r.lo}, ${r.hi}]`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function main() {
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);
  const result = run(INPUT);
  const events = result.events;
  const n = INPUT.length;

  const svg = document.getElementById("bars");
  const X0 = 20;
  const W = 50;
  const BW = 40;
  const BASE = 290;
  const TOP = 68;
  const unit = (BASE - TOP - 22) / Math.max(...INPUT);
  const hOf = (v) => 22 + v * unit;
  const cx = (k) => X0 + W * k + W / 2;

  const gBack = el("g", {}, svg);
  const shade = el("rect", { y: 38, height: 326, rx: 8, class: "shade" }, gBack);
  const phaseText = el("text", { x: 16, y: 28, class: "phase" }, svg);
  const gGuides = el("g", {}, svg);
  const gBars = el("g", {}, svg);
  const level = el("line", { class: "level" }, svg);
  const pivotTag = el("text", { class: "ptag", text: "pivot" }, svg);
  const gLabels = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const guides = Array.from({ length: n }, (_, k) => [-18, -9, 0, 9, 18].map((d) => el("line", { x1: cx(k) + d, x2: cx(k) + d, y2: BASE, class: "guide" }, gGuides)));
  const bars = {};
  for (const v of INPUT) {
    const g = el("g", { id: "bar" + v }, gBars);
    const h = hOf(v);
    const ring = el("rect", { x: -BW / 2 - 4, y: BASE - h - 4, width: BW + 8, height: h + 8, rx: 7, class: "ring" }, g);
    const body = el("rect", { x: -BW / 2, y: BASE - h, width: BW, height: h, rx: 5, class: "bar" }, g);
    const val = el("text", { x: 0, y: BASE - 11, class: "val", text: String(v) }, g);
    bars[v] = { g, ring, body, val, h };
  }
  const idx = Array.from({ length: n }, (_, k) => el("text", { x: cx(k), y: 312, class: "idx", text: String(k) }, gLabels));
  const iTag = el("text", { y: 336, class: "ptr", text: "i" }, gLabels);
  const jTag = el("text", { y: 358, class: "ptr", text: "j" }, gLabels);
  const note = createCallout(svg, gNotes, "note");

  const stackEl = document.getElementById("stack");
  const parts = Object.fromEntries(["le", "gt", "un"].map((k) => {
    const row = document.querySelector(`#parts .${k}`);
    return [k, { row, rg: row.querySelector(".rg"), vs: row.querySelector(".vs") }];
  }));
  const nowEl = document.getElementById("now");
  const code = [...document.querySelectorAll("#code .row")];
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const stateAt = (ev, ph) => (ph === 0 ? ev.before : ev.after);

  function story(ev, ph) {
    const st = stateAt(ev, ph);
    if (ev.kind === "pop") {
      if (ph === 0) {
        return {
          what: `Take the range ${range(ev)} off the [[stack]]: ${plural(ev.hi - ev.lo + 1, "value")} that are not sorted yet.`,
          why: ev.depth === 0 ? "At the start the whole array is one unsorted range." : "Every range on the stack is a part of the array that still needs sorting; everything outside it is final or waiting its turn.",
        };
      }
      return {
        what: `The [[pivot]] is the last value, a[${ev.hi}] = ${ev.pivot}. Set i = j = ${ev.lo}: nothing has been compared yet.`,
        why: `[[Partition]] keeps one [[invariant]]: left of i is ≤ ${ev.pivot}, from i up to j is > ${ev.pivot}. Both parts start empty.`,
      };
    }
    if (ev.kind === "compare") {
      if (ph === 0) {
        return {
          what: `Compare a[${ev.j}] = ${ev.aj} with the pivot ${ev.pivot}.`,
          why: `Everything left of j is already on the right side of i. Only a[j] is new.`,
          call: [[cx(ev.j), BASE - bars[ev.aj].h], `${ev.aj} ${ev.le ? "≤" : ">"} ${ev.pivot} → ${ev.le ? (ev.swapped ? "swap" : "keep, i + 1") : "leave it"}`, `${ev.aj} ${ev.le ? "≤" : ">"} ${ev.pivot}`],
        };
      }
      if (ev.le && ev.swapped) {
        return {
          what: `${ev.aj} ≤ ${ev.pivot}: swap it with a[${ev.i0}] = ${ev.ai}, the first value > ${ev.pivot}. Then i goes ${ev.i0} → ${ev.i1}.`,
          why: `${ev.aj} joins the ≤ part. ${ev.ai} lands at the end of the > part, so that part just shifts right by one.`,
          call: [[(cx(ev.i0) + cx(ev.j)) / 2, BASE - Math.max(bars[ev.aj].h, bars[ev.ai].h)], `${ev.aj} ↔ ${ev.ai} · i ${ev.i0} → ${ev.i1}`, `${ev.aj} ↔ ${ev.ai}`],
        };
      }
      if (ev.le) {
        return {
          what: `${ev.aj} ≤ ${ev.pivot} and it already sits at i = ${ev.i0}, so nothing moves. i goes ${ev.i0} → ${ev.i1}.`,
          why: `Until a value > ${ev.pivot} turns up, the ≤ part simply grows in place.`,
        };
      }
      return {
        what: `${ev.aj} > ${ev.pivot}: leave it. The > part grows to a[${ev.i0}..${ev.j}] and i stays ${ev.i0}.`,
        why: "A big value needs no move: the > part always ends just before j, and j moves on.",
      };
    }
    if (ev.kind === "place") {
      const nl = ev.p - ev.lo;
      const nr = ev.hi - ev.p;
      if (ph === 0) {
        return {
          what: `j reached the pivot. ${plural(nl, "value")} ≤ ${ev.pivot} and ${plural(nr, "value")} > ${ev.pivot}, so ${ev.pivot} belongs at index i = ${ev.p}.`,
          why: `Exactly ${nl} value${nl === 1 ? " is" : "s are"} smaller in this range, so ${ev.p} is also the pivot's index in the sorted array.`,
          call: [[cx(ev.p), BASE - Math.max(bars[st.a[ev.p]].h, 30)], `pivot → a[${ev.p}]`],
        };
      }
      return {
        what: ev.swapped ? `Swap the pivot ${ev.pivot} with a[${ev.p}] = ${ev.displaced}. ${ev.pivot} is now [[final]].` : `The pivot ${ev.pivot} is already at a[${ev.p}]. It is now [[final]].`,
        why: "Nothing to its left is bigger and nothing to its right is smaller, so sorting each side on its own finishes the job.",
      };
    }
    const sides = [ev.left, ev.right].map((s) => ({ ...s, size: s.hi - s.lo + 1 }));
    if (ph === 0) {
      return {
        what: `Left of the pivot: ${sides[0].size ? `${range(sides[0])}, ${plural(sides[0].size, "value")}` : "nothing"}. Right: ${sides[1].size ? `${range(sides[1])}, ${plural(sides[1].size, "value")}` : "nothing"}.`,
        why: "Each side is a smaller quicksort problem. A side of 0 or 1 values is already sorted.",
      };
    }
    const last = st.stack.length === 0;
    return {
      what: ev.pushed.length
        ? `Push ${ev.pushed.map(range).join(" then ")}${ev.singles.length ? `; a[${ev.singles.join("], a[")}] is final on its own` : ""}. The stack holds ${plural(st.stack.length, "range")}.`
        : `Nothing to push${ev.singles.length ? `: a[${ev.singles.join("], a[")}] is final on its own` : ""}. ${last ? "The stack is empty." : `${plural(st.stack.length, "range")} left.`}`,
      why: last
        ? `Done: every value is final, so the array is sorted, ${plural(result.comps, "comparison")} and ${plural(result.swaps, "swap")} later, all [[in place]].`
        : ev.pushed.length === 2
          ? "The right side goes on first, so the left side comes off first, as in the recursive version."
          : "The stack stands in for the recursion: it holds the ranges still to do.",
    };
  }

  function render(s) {
    const ev = events[s.step];
    const ph = s.phase;
    const st = stateAt(ev, ph);
    const prev = ev.before;
    const done = new Set(st.done);
    const r = st.range;
    const last = s.step === events.length - 1;

    const title = {
      pop: ph === 0 ? `next range ${range(ev)}` : `partition a[${ev.lo}..${ev.hi}] around ${ev.pivot}`,
      compare: `a[${ev.j}] = ${ev.aj} vs pivot ${ev.pivot}`,
      place: ph === 0 ? `pivot ${ev.pivot} belongs at ${ev.p}` : `${ev.pivot} is final at a[${ev.p}]`,
      push: ph === 0 ? "split around the pivot" : last ? "sorted" : "push the sides",
    }[ev.kind];
    phaseText.textContent = title;

    const shown = r || (ev.kind === "pop" ? ev : null);
    if (shown) {
      set(shade, { x: X0 + W * shown.lo + 2, width: W * (shown.hi - shown.lo + 1) - 4, visibility: "visible" });
    } else set(shade, { visibility: "hidden" });

    const moving = ph === 1 && s.frac < 1 && ((ev.kind === "compare" && ev.swapped) || (ev.kind === "place" && ev.swapped));
    const t = ease(s.frac);
    const posOf = (a) => Object.fromEntries(a.map((v, k) => [v, k]));
    const from = posOf(prev.a);
    const to = posOf(st.a);
    const focus = new Set();
    if (ev.kind === "compare") {
      focus.add(ev.aj);
      if (ph === 1 && ev.swapped) focus.add(ev.ai);
    }
    if (ev.kind === "place") {
      focus.add(ev.pivot);
      if (ev.swapped) focus.add(ev.displaced);
    }

    const placed = r && st.j === r.hi && done.has(st.i);
    for (const v of INPUT) {
      const b = bars[v];
      const k = to[v];
      const x = moving ? lerp(cx(from[v]), cx(k), t) : cx(k);
      b.g.setAttribute("transform", `translate(${x.toFixed(2)},0)`);
      let raw;
      let kind;
      if (done.has(k)) {
        raw = mixRgb(T.card, T.ink, 0.42);
        kind = "final";
      } else if (r && k === r.hi && v === r.pivot) {
        raw = mixRgb(T.card, T.ink, 0.86);
        kind = "pivot";
      } else if (r && k >= r.lo && k < st.i) {
        raw = mixRgb(T.card, T.neg, 0.5);
        kind = "le";
      } else if (r && k >= st.i && (k < st.j || placed) && k <= r.hi) {
        raw = mixRgb(T.card, T.pos, 0.55);
        kind = "gt";
      } else if (shown && k >= shown.lo && k <= shown.hi) {
        raw = mixRgb(T.card, T.ink, 0.12);
        kind = "open";
      } else {
        raw = T.mid;
        kind = "idle";
      }
      const fill = legible(raw, T.card);
      set(b.body, { fill: css(fill) });
      b.body.setAttribute("class", "bar " + kind);
      b.val.setAttribute("class", "val " + (kind === "idle" ? "dim" : inkOn(fill)));
      b.ring.setAttribute("class", focus.has(v) ? "ring on" : "ring");
    }

    for (let k = 0; k < n; k++) {
      const h = bars[st.a[k]].h;
      for (const g of guides[k]) g.setAttribute("y1", String(BASE - h));
      idx[k].setAttribute("class", "idx" + (done.has(k) ? " fin" : ""));
    }

    if (r && !done.has(r.hi) && st.a[r.hi] === r.pivot) {
      const y = BASE - bars[r.pivot].h;
      set(level, { x1: X0 + W * r.lo + 6, x2: X0 + W * (r.hi + 1) - 6, y1: y, y2: y, visibility: "visible" });
      set(pivotTag, { x: cx(r.hi), y: y - 8, visibility: "visible" });
    } else {
      set(level, { visibility: "hidden" });
      set(pivotTag, { visibility: "hidden" });
    }

    if (r && !(ev.kind === "push")) {
      set(iTag, { x: cx(Math.min(st.i, n - 1)), visibility: "visible" });
      const jShow = ev.kind !== "place" && st.j < r.hi;
      set(jTag, { x: cx(Math.min(st.j, n - 1)), visibility: jShow ? "visible" : "hidden" });
      iTag.setAttribute("class", "ptr" + (ev.kind === "compare" && ph === 1 && ev.le ? " on" : ""));
      jTag.setAttribute("class", "ptr" + (ev.kind === "compare" && ph === 0 ? " on" : ""));
    } else {
      set(iTag, { visibility: "hidden" });
      set(jTag, { visibility: "hidden" });
    }

    const span = (lo, hi) => (hi < lo ? { rg: "—", vs: "empty" } : { rg: lo === hi ? `a[${lo}]` : `a[${lo}..${hi}]`, vs: st.a.slice(lo, hi + 1).join(" ") });
    const spans = !r
      ? { le: null, gt: null, un: null }
      : placed
        ? { le: span(r.lo, st.i - 1), gt: span(st.i + 1, r.hi), un: span(1, 0) }
        : { le: span(r.lo, st.i - 1), gt: span(st.i, st.j - 1), un: span(st.j, r.hi - 1) };
    for (const [k, p] of Object.entries(parts)) {
      const v = spans[k];
      p.rg.textContent = v ? v.rg : "—";
      p.vs.textContent = v ? v.vs : "";
      const grew = ev.kind === "compare" && ph === 1 && (k === (ev.le ? "le" : "gt"));
      p.row.className = `part ${k}` + (grew ? " grew" : "") + (v ? "" : " off");
    }

    nowEl.textContent = r ? `${range(r)} · depth ${r.depth} · pivot ${r.pivot}` : ev.kind === "pop" ? "—" : last && ph === 1 ? "done" : "—";
    nowEl.className = r ? "now on" : "now";
    stackEl.textContent = "";
    const items = [...st.stack].reverse();
    items.forEach((it, k) => {
      const li = document.createElement("li");
      const fresh = ev.kind === "push" && ph === 1 && ev.pushed.some((p) => p.lo === it.lo && p.hi === it.hi);
      li.className = (ev.kind === "pop" && ph === 0 && k === 0 ? "top " : "") + (fresh ? "fresh" : "");
      li.innerHTML = `<span class="rg"></span><span class="dp"></span>`;
      li.querySelector(".rg").textContent = range(it);
      li.querySelector(".dp").textContent = `depth ${it.depth}`;
      stackEl.appendChild(li);
    });
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "empty";
      stackEl.appendChild(li);
    }

    const line = { pop: 1 + ph, compare: 3 + ph, place: 5, push: 6 }[ev.kind];
    const cmp = ev.kind === "compare" ? `a[${ev.j}] = ${ev.aj} ${ev.le ? "≤" : ">"} ${ev.pivot}` : "";
    const text = [
      `n = ${n}`,
      shown ? range(shown) : "",
      r ? `pivot = ${r.pivot}, i = ${st.i}` : "",
      cmp,
      ev.kind === "compare" ? (ev.swapped ? `swap a[${ev.i0}], a[${ev.j}]; i ${ev.i0} → ${ev.i1}` : ev.le ? `i ${ev.i0} → ${ev.i1}` : `i stays ${ev.i0}`) : "",
      ev.kind === "place" ? (ph === 0 ? `i = ${ev.p}` : ev.swapped ? `a[${ev.p}] ↔ a[${ev.hi}]: ${ev.pivot} final` : `${ev.pivot} final at ${ev.p}`) : "",
      ev.kind === "push" ? (ph === 0 ? `sides ${range(ev.left)}, ${range(ev.right)}` : ev.pushed.length ? `push ${ev.pushed.map(range).join(", ")}` : "nothing to push") : "",
    ];
    code.forEach((row, k) => {
      row.classList.toggle("on", k === line);
      const keep = k === 0 || (k <= 2 && r) || (k === 1 && ev.kind === "pop") || k === line || (k === 3 && line === 4);
      vals[k].textContent = keep ? text[k] : "";
    });

    const tale = story(ev, ph);
    narrate(say, tale, GLOSSARY);
    if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 10, short: tale.call[2] });
    else note.hide();

    const comps = ev.kind === "compare" && ph === 1;
    readout(out, [
      `event ${s.step + 1}/${events.length}`,
      { text: `comparisons ${st.comps}`, changed: comps },
      { text: `swaps ${st.swaps}`, changed: ph === 1 && ev.swapped === true },
      `depth ${r ? r.depth : ev.depth ?? 0}`,
    ]);
  }

  render.facts = (s) => {
    const ev = events[s.step];
    const st = stateAt(ev, s.phase);
    const facts = [
      { node: out, text: `comparisons ${st.comps}`, what: "comparison count" },
      { node: out, text: `swaps ${st.swaps}`, what: "swap count" },
    ];
    for (const it of st.stack) facts.push({ node: stackEl, text: range(it), what: `range ${range(it)} on the stack` });
    if (st.range) facts.push({ node: phaseText, text: ev.kind === "pop" ? `a[${st.range.lo}..${st.range.hi}]` : String(st.range.pivot), what: "active range or pivot" });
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
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 3, detail: true },
    ],
    render,
    tour: { explainSteps: 6, fastSpeed: 1, hold: 3000 },
  });
}
