import { el, set, readTokens, mixRgb, css, inkOn, legible, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, NODES, EDGES, PHASES, pathTo } from "./model.mjs";

const GLOSSARY = {
  frontier: "Nodes reached at least once but not settled yet. Their distances are tentative.",
  settled: "A node whose distance is final. Dijkstra never changes it again.",
  tentative: "The shortest distance found so far. It can still drop until the node is settled.",
  relax: "Try an edge u–v: if going through u is shorter than the best known way to v, keep it.",
  "non-negative": "No edge has a weight below zero, so a path can only get longer as it goes on. Dijkstra relies on this.",
};

const show = (d) => (d === Infinity ? "∞" : String(d));

function main() {
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);
  let result = run("A");

  const svg = document.getElementById("graph");
  const R = 27;
  const at = Object.fromEntries(NODES.map((n) => [n.id, [n.x, n.y]]));
  const phaseText = el("text", { x: 16, y: 28, class: "phase" }, svg);
  const gEdges = el("g", {}, svg);
  const gWeights = el("g", {}, svg);
  const gNodes = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const key = (a, b) => (a < b ? a + b : b + a);
  const edges = {};
  for (const [u, v, w] of EDGES) {
    const [x1, y1] = at[u];
    const [x2, y2] = at[v];
    const id = "e" + key(u, v);
    const line = el("line", { x1, y1, x2, y2, class: "edge", id }, gEdges);
    const g = el("g", { "data-on": id }, gWeights);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    el("rect", { x: mx - 13, y: my - 12, width: 26, height: 24, rx: 6, class: "wplate" }, g);
    el("text", { x: mx, y: my + 5, class: "w", text: String(w) }, g);
    edges[key(u, v)] = { line, mid: [mx, my], w };
  }

  const nodes = {};
  for (const n of NODES) {
    const g = el("g", { class: "nd", tabindex: 0, role: "button", "aria-label": `Start from ${n.id}` }, gNodes);
    const ring = el("circle", { cx: n.x, cy: n.y, r: R + 5, class: "ring" }, g);
    const disc = el("circle", { cx: n.x, cy: n.y, r: R, class: "node" }, g);
    const name = el("text", { x: n.x, y: n.y - 3, class: "name", text: n.id }, g);
    const dist = el("text", { x: n.x, y: n.y + 16, class: "dist" }, g);
    nodes[n.id] = { ring, disc, name, dist };
    const restart = () => {
      result = run(n.id);
      player.reload(result.events.length);
    };
    g.addEventListener("click", restart);
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter") restart();
    });
  }
  const note = createCallout(svg, gNotes, "note");

  const tbody = document.querySelector("#table tbody");
  const rows = {};
  for (const n of NODES) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>${n.id}</th><td class="d"></td><td class="p"></td><td class="s"></td>`;
    tbody.appendChild(tr);
    rows[n.id] = { tr, d: tr.querySelector(".d"), p: tr.querySelector(".p"), s: tr.querySelector(".s") };
  }
  const queue = document.getElementById("queue");
  const code = [...document.querySelectorAll("#code .row")];
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  function stateAt(ev, ph) {
    return ph === 0 ? ev.before : ev.after;
  }

  function story(ev, ph, last) {
    const s = result.source;
    if (ev.kind === "pick") {
      if (ph === 0) {
        if (ev.u === s && ev.d === 0) {
          return {
            what: `Start at ${s}: its distance is 0, and every other node is ∞ (not reached yet).`,
            why: `${s} is the only node in the [[frontier]], so it is the closest one.`,
          };
        }
        const others = ev.frontier.filter((id) => id !== ev.u);
        return {
          what: `The frontier holds ${ev.frontier.map((id) => `${id} (${ev.before.dist[id]})`).join(", ")}. The smallest is ${ev.u}, at ${ev.d}.`,
          why: others.length
            ? `Any other route to ${ev.u} would leave the settled nodes through ${others.join(" or ")}, already at least ${ev.d} away, and weights are [[non-negative]]. So ${ev.d} cannot improve.`
            : `${ev.u} is the only node left in the frontier, so nothing can reach it more cheaply.`,
          call: [at[ev.u], `min = ${ev.d}`],
        };
      }
      const path = pathTo(ev.after.prev, ev.u);
      return {
        what: `Settle ${ev.u}: its distance ${ev.d} is final. The shortest path is ${path.join(" → ")}.`,
        why: last
          ? `Done: every node reachable from ${s} is [[settled]], and the dark edges form a shortest-path tree from ${s}.`
          : "Settled nodes never change again. Next, try every edge from it to a node that is not settled yet.",
      };
    }
    const cmp = `${ev.du} + ${ev.w} = ${ev.cand}`;
    if (ph === 0) {
      return {
        what: `[[Relax]] the edge ${ev.u}–${ev.v} (weight ${ev.w}): going through ${ev.u} costs ${cmp}, against the best known dist[${ev.v}] = ${show(ev.old)}.`,
        why: `This is one more way to reach ${ev.v}. It only counts if it beats every way found so far.`,
        call: [edges[key(ev.u, ev.v)].mid, `${cmp} ${ev.shorter ? "<" : "≥"} ${show(ev.old)}`, `${ev.cand} ${ev.shorter ? "<" : "≥"} ${show(ev.old)}`],
      };
    }
    if (ev.shorter) {
      return {
        what: `${ev.cand} < ${show(ev.old)}, so dist[${ev.v}] goes ${show(ev.old)} → ${ev.cand} and ${ev.v} is now reached through ${ev.u}.`,
        why: ev.old === Infinity
          ? `${ev.v} joins the frontier. Its distance is [[tentative]]: a shorter route may still turn up.`
          : `A tentative distance can still drop until its node is settled. That is why Dijkstra only settles the closest node.`,
        call: [at[ev.v], `${show(ev.old)} → ${ev.cand}`],
      };
    }
    return {
      what: `${ev.cand} ≥ ${ev.old}, so dist[${ev.v}] stays ${ev.old}.`,
      why: `The detour through ${ev.u} is not shorter than the route ${ev.v} already has.`,
    };
  }

  function render(s) {
    const events = result.events;
    const ev = events[s.step];
    const ph = s.phase;
    const st = stateAt(ev, ph);
    const settled = new Set(st.settled);
    const last = s.step === events.length - 1;
    const tried = ev.kind === "relax" ? key(ev.u, ev.v) : null;

    phaseText.textContent = ev.kind === "pick" ? (ph === 0 ? "pick the closest frontier node" : `settle ${ev.u}`) : ph === 0 ? `relax ${ev.u}–${ev.v}` : ev.shorter ? `shorter: update ${ev.v}` : `not shorter: keep ${ev.v}`;

    const tree = new Set(Object.entries(st.prev).filter(([, p]) => p).map(([v, p]) => key(v, p)));
    for (const [k, e] of Object.entries(edges)) {
      e.line.setAttribute("class", k === tried ? "edge try" : tree.has(k) ? "edge tree" : "edge");
    }

    for (const n of NODES) {
      const id = n.id;
      const d = st.dist[id];
      const state = settled.has(id) ? "settled" : d < Infinity ? "frontier" : "unseen";
      const raw = state === "settled" ? T.pos : state === "frontier" ? mixRgb(T.card, T.neg, 0.45) : T.mid;
      const fill = legible(raw, T.card);
      const nd = nodes[id];
      set(nd.disc, { fill: css(fill) });
      nd.name.setAttribute("class", "name " + inkOn(fill));
      nd.dist.setAttribute("class", "dist " + inkOn(fill));
      nd.dist.textContent = show(d);
      const focus = (ev.kind === "pick" && id === ev.u) || (ev.kind === "relax" && (id === ev.v || id === ev.u));
      nd.ring.setAttribute("class", focus ? "ring on" : "ring");

      const row = rows[id];
      const changed = ev.kind === "relax" && ph === 1 && ev.shorter && id === ev.v;
      row.d.textContent = changed ? `${show(ev.old)} → ${ev.cand}` : show(d);
      row.p.textContent = changed && ev.before.prev[id] ? `${ev.before.prev[id]} → ${ev.u}` : st.prev[id] || "—";
      row.s.textContent = state === "unseen" ? "" : state;
      row.tr.className = (focus ? "focus " : "") + state + (changed ? " changed" : "");
    }

    const frontier = Object.keys(st.dist).filter((id) => !settled.has(id) && st.dist[id] < Infinity).sort((a, b) => st.dist[a] - st.dist[b] || (a < b ? -1 : 1));
    queue.textContent = "";
    for (const id of frontier) {
      const chip = document.createElement("span");
      chip.className = "chip" + (ev.kind === "pick" && id === ev.u && ph === 0 ? " min" : "");
      chip.textContent = `${id} ${st.dist[id]}`;
      queue.appendChild(chip);
    }
    if (!frontier.length) queue.textContent = "empty";

    const line = ev.kind === "pick" ? 2 + ph : 4 + ph;
    const cmp = ev.kind === "relax" ? `${ev.u}–${ev.v}: ${ev.du} + ${ev.w} = ${ev.cand} vs ${show(ev.old)}` : "";
    const text = [
      `s = ${result.source}`,
      `frontier: ${frontier.length ? frontier.join(" ") : "empty"}`,
      ev.kind === "pick" || s.step ? `u = ${ev.u}` : "",
      `settled: ${st.settled.join(" ")}`,
      cmp,
      ev.kind === "relax" && ph === 1 ? (ev.shorter ? `dist[${ev.v}] ${show(ev.old)} → ${ev.cand}` : `keep dist[${ev.v}] = ${ev.old}`) : "",
    ];
    code.forEach((row, n) => {
      row.classList.toggle("on", n === line);
      vals[n].textContent = n <= 3 || n === line || (n === 4 && line === 5) ? text[n] : "";
    });

    const tale = story(ev, ph, last && ph === 1);
    narrate(say, tale, GLOSSARY);
    if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 12, short: tale.call[2] });
    else note.hide();

    readout(out, [
      `from ${result.source}`,
      `event ${s.step + 1}/${events.length}`,
      `settled ${st.settled.length}/${NODES.length}`,
      `frontier ${frontier.length}`,
    ]);
  }

  render.facts = (s) => {
    const ev = result.events[s.step];
    const st = stateAt(ev, s.phase);
    const facts = [{ node: out, text: `settled ${st.settled.length}/`, what: "settled count" }];
    for (const n of NODES) facts.push({ node: nodes[n.id].dist, text: show(st.dist[n.id]), what: `dist on node ${n.id}` });
    if (ev.kind === "relax") facts.push({ node: rows[ev.v].d, text: show(s.phase === 0 ? ev.old : ev.shorter ? ev.cand : ev.old), what: `dist[${ev.v}] in the table` });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
  };

  const player = createPlayer({
    root,
    steps: result.events.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 3, detail: true },
    ],
    render,
    tour: { explainSteps: 6, fastSpeed: 1, hold: 3000 },
  });
}
