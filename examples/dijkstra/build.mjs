import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { run, NODES, EDGES, neighbours, pathTo } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function bellmanFord(source) {
  const dist = Object.fromEntries(NODES.map((n) => [n.id, Infinity]));
  dist[source] = 0;
  for (let k = 0; k < NODES.length - 1; k++) {
    for (const [u, v, w] of EDGES) {
      if (dist[u] + w < dist[v]) dist[v] = dist[u] + w;
      if (dist[v] + w < dist[u]) dist[u] = dist[v] + w;
    }
  }
  return dist;
}

function bruteForce(source) {
  const best = Object.fromEntries(NODES.map((n) => [n.id, Infinity]));
  let paths = 0;
  const walk = (u, d, seen) => {
    paths++;
    best[u] = Math.min(best[u], d);
    for (const { v, w } of neighbours(u)) if (!seen.has(v)) walk(v, d + w, new Set([...seen, v]));
  };
  walk(source, 0, new Set([source]));
  return { best, paths };
}

function cross(p, q, r, s) {
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  let totalPaths = 0;
  for (const { id: s } of NODES) {
    const r = run(s);
    const bf = bellmanFord(s);
    const { best, paths } = bruteForce(s);
    totalPaths += paths;
    for (const { id } of NODES) {
      if (r.dist[id] !== bf[id]) fail(`dist from ${s} to ${id} differs from Bellman-Ford`);
      if (r.dist[id] !== best[id]) fail(`dist from ${s} to ${id} differs from brute force`);
    }
    if (new Set(r.order).size !== r.order.length || r.order.length !== NODES.length) fail(`from ${s}: every node settled exactly once`);
    const ds = r.order.map((id) => r.dist[id]);
    if (ds.some((d, k) => k && d < ds[k - 1])) fail(`from ${s}: settled in non-decreasing order`);
    for (const e of r.events) {
      for (const id of e.before.settled) if (e.after.dist[id] !== r.dist[id]) fail(`from ${s}: a settled distance changed`);
    }
    for (const { id } of NODES) {
      const p = r.prev[id];
      if (!p) continue;
      const w = EDGES.find(([a, b]) => (a === p && b === id) || (a === id && b === p))[2];
      if (r.dist[id] !== r.dist[p] + w) fail(`from ${s}: prev[${id}] is not on a shortest path`);
    }
  }
  console.log(`distances: equal to Bellman-Ford and to a brute force over ${totalPaths.toLocaleString("en")} simple paths, from all ${NODES.length} sources`);
  console.log("invariants: each node settled once, in non-decreasing order, never changed after, prev on a shortest path");

  const same = JSON.stringify(run("A")) === JSON.stringify(run("A"));
  console.log(`determinism: ${same ? "two runs identical" : "runs differ"}`);
  if (!same) fail("determinism");

  const at = Object.fromEntries(NODES.map((n) => [n.id, [n.x, n.y]]));
  let crossings = 0;
  for (let i = 0; i < EDGES.length; i++) {
    for (let j = i + 1; j < EDGES.length; j++) {
      const [a, b] = EDGES[i];
      const [c, d] = EDGES[j];
      if (new Set([a, b, c, d]).size === 4 && cross(at[a], at[b], at[c], at[d])) crossings++;
    }
  }
  let grazes = 0;
  for (const [u, v] of EDGES) {
    const [x1, y1] = at[u];
    const [x2, y2] = at[v];
    for (const n of NODES) {
      if (n.id === u || n.id === v) continue;
      const t = Math.max(0, Math.min(1, ((n.x - x1) * (x2 - x1) + (n.y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
      if (Math.hypot(x1 + t * (x2 - x1) - n.x, y1 + t * (y2 - y1) - n.y) < 27 + 8) grazes++;
    }
  }
  console.log(`drawing: ${crossings} edge crossings, ${grazes} edges passing through a node`);
  if (crossings || grazes) fail("drawing");

  if (fails.length) {
    for (const f of fails) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  ["dist[·] ← ∞;  dist[s] ← 0", 0],
  ["while the frontier is not empty:", 0],
  ["u ← frontier node with the smallest dist", 1],
  ["settle u", 1],
  ["for each edge u–v (weight w), v not settled:", 1],
  ["if dist[u] + w < dist[v]:  dist[v] ← dist[u] + w;  prev[v] ← u", 2],
];

const body = `<div class="dj">
  <div class="sw-panel graph-panel"><svg id="graph" viewBox="0 0 630 410" role="img" aria-label="A weighted graph of 10 nodes"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel table-panel"><span class="sw-plabel">dist · prev</span>
    <table id="table"><thead><tr><th></th><th>dist</th><th>prev</th><th></th></tr></thead><tbody></tbody></table>
    <div class="qlabel">frontier, closest first</div><div id="queue"></div>
  </div>
  <div class="sw-panel code-panel"><span class="sw-plabel">dijkstra(s)</span><div id="code">${CODE.map(([c, ind]) => `<div class="row"><code style="padding-left:${ind * 2}ch">${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.dj { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); grid-template-areas: "graph table" "code code"; gap: 14px; }
.graph-panel { grid-area: graph; } .table-panel { grid-area: table; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
#graph text { font-family: ui-monospace, "SF Mono", Menlo, monospace; text-anchor: middle; }
#graph .phase { text-anchor: start; font-size: 13px; font-weight: 600; fill: var(--ink); }
.edge { stroke: var(--ink); stroke-opacity: .28; stroke-width: 1.6; stroke-linecap: round; }
.edge.tree { stroke-opacity: .9; stroke-width: 3.4; }
.edge.try { stroke: var(--accent); stroke-opacity: 1; stroke-width: 3.6; }
.wplate { fill: var(--card); stroke: var(--line); }
#graph .w { font-size: 12.5px; fill: var(--muted); font-weight: 600; }
.nd { cursor: pointer; outline: none; }
.node { stroke: var(--ink); stroke-opacity: .5; stroke-width: 1.2; transition: fill .3s; }
.nd:focus-visible .node, .nd:hover .node { stroke-opacity: 1; stroke-width: 2; }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.4; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
#graph .name { font-size: 15px; font-weight: 700; }
#graph .dist { font-size: 12.5px; }
#graph .sw-callout-text { text-anchor: start; }
.table-panel { padding: 34px 12px 12px; }
#table { width: 100%; border-collapse: collapse; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#table th, #table td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
#table thead th { color: var(--muted); font-weight: 600; }
#table td.s { color: var(--muted); }
#table tr.focus { background: var(--hl); }
#table tr.changed td.d, #table tr.changed td.p { color: var(--ink); font-weight: 700; }
#table tr.settled td.d { color: var(--ink); font-weight: 700; }
.qlabel { margin: 14px 2px 6px; font: 600 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
#queue { display: flex; flex-wrap: wrap; gap: 6px; min-height: 30px; font: 12.5px ui-monospace, Menlo, monospace; color: var(--muted); }
#queue .chip { border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; color: var(--ink); }
#queue .chip.min { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); font-weight: 700; }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 820px) {
  .dj { grid-template-columns: minmax(0, 1fr); grid-template-areas: "graph" "table" "code"; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
  #graph .phase, #graph .w, #graph .dist, #graph .sw-callout-text { font-size: 20px; }
  #graph .name { font-size: 21px; }
  #graph .name { transform: translateY(-3px); transform-box: fill-box; }
}
`;

const checks = checked(check);
const A = run("A");
const farthest = NODES.map((n) => n.id).filter((id) => A.dist[id] === Math.max(...Object.values(A.dist)));
const totalPaths = () => NODES.reduce((sum, { id }) => sum + bruteForce(id).paths, 0);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Dijkstra's algorithm",
  fig: "Fig 2",
  heading: "Dijkstra's algorithm, one edge at a time",
  intro: { title: "Shortest paths from A to every node.", text: "Blue nodes have a tentative distance, orange ones a final one. Watch a distance drop when a shorter route turns up. Click any node to start from there." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole event · click a node to start from it",
  hintTouch: "tap play to start, the arrows to step, a node to start from it",
  legend: [
    { color: "var(--pos)", label: "settled: distance final" },
    { color: "var(--neg)", label: "frontier: distance tentative" },
    { color: "var(--accent)", label: "the edge being tried" },
    { color: "var(--ink)", label: "shortest-path tree (prev)" },
  ],
  caption: `Dijkstra's algorithm (the simple O(V²) version, scanning for the closest frontier node) on an undirected graph of ${NODES.length} nodes and ${EDGES.length} edges with non-negative integer weights. Each event is either picking and settling the closest frontier node, or relaxing one edge from it; ties go to the earlier letter. <code>build.mjs --check</code> compares every distance, from every source, with Bellman-Ford and with a brute force over all simple paths.`,
  about: {
    lead: `Dijkstra's algorithm finds the shortest distance from A to every other node of a ${NODES.length}-node weighted graph, one edge at a time. It always settles the closest node it has reached, and each time a shorter route to a neighbour turns up, that neighbour's distance drops.`,
    proof: `<p><code>build.mjs --check</code> runs the algorithm from every one of the ${NODES.length} sources and compares every distance with Bellman-Ford and with a brute force over all ${totalPaths().toLocaleString("en")} simple paths. It checks that every node is settled exactly once, in non-decreasing order of distance, that a settled distance never changes afterwards, and that every prev pointer lies on a shortest path. It also checks the drawing: no two edges cross and no edge passes through a node.</p>`,
    facts: [
      ["graph", `${NODES.length} nodes · ${EDGES.length} edges, undirected`],
      ["weights", `integers ${Math.min(...EDGES.map((e) => e[2]))} to ${Math.max(...EDGES.map((e) => e[2]))}, none negative`],
      ["source", "A (click a node to change it)"],
      ["events", `${A.events.length}: ${A.order.length} settles · ${A.events.length - A.order.length} edges relaxed`],
      ["relaxations", `${A.events.filter((e) => e.shorter).length} shorter · ${A.events.filter((e) => e.kind === "relax" && !e.shorter).length} not shorter`],
      ["farthest", `${farthest.join(" and ")} at ${A.dist[farthest[0]]}`],
    ],
    phases: [
      ["Pick the closest frontier node", "Of the nodes reached but not settled, take the one with the smallest distance; ties go to the earlier letter."],
      ["Settle it", "Its distance is now final and never changes again."],
      ["Relax an edge", "For each neighbour v not yet settled, add the edge weight to the settled node's distance and compare with dist[v]."],
      ["Update or keep", "If the new route is shorter, dist[v] drops and prev[v] points back along that edge; otherwise v keeps the route it has."],
    ],
    read: ["The graph shows each node's current distance on it; the dark edges are the shortest-path tree built from prev.", "The table on the right lists dist and prev for every node, and the chips below it are the frontier, closest first."],
    sections: [
      { title: "The result from A", html: `<pre>${NODES.map(({ id }) => `${id}  ${String(A.dist[id]).padStart(2)}  ${pathTo(A.prev, id).join(" → ")}`).join("\n")}</pre><p>The direct edge A–B has weight ${EDGES.find(([u, v]) => u === "A" && v === "B")[2]}, but A → C → B costs ${A.dist.B}: B's distance drops once C is settled, before B itself is picked.</p>` },
      { title: "Why the closest node is final", note: true, html: "<p>Every other route to the closest frontier node has to leave the settled region through some frontier node, which is already at least as far away. Weights are never negative, so the rest of that route can only add to the distance. Nothing found later can beat it, so it is safe to settle. With a negative edge this breaks, and Bellman-Ford is needed instead.</p>" },
      { title: "What is left out", html: '<ul class="sw-list"><li>The frontier is scanned for its minimum, which is O(V²); real implementations keep it in a binary heap for O((V + E) log V).</li><li>The graph is undirected and small; there are no negative weights and no early stop at a single target.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "dijkstra.html"), html);
console.log(`wrote dijkstra.html (${(html.length / 1024).toFixed(1)} KB)`);
