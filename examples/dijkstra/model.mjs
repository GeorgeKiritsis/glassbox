export const NODES = [
  { id: "A", x: 70, y: 210 },
  { id: "B", x: 185, y: 100 },
  { id: "C", x: 185, y: 320 },
  { id: "D", x: 315, y: 210 },
  { id: "E", x: 325, y: 72 },
  { id: "F", x: 325, y: 345 },
  { id: "G", x: 450, y: 135 },
  { id: "H", x: 450, y: 280 },
  { id: "I", x: 560, y: 72 },
  { id: "J", x: 560, y: 320 },
];

export const EDGES = [
  ["A", "B", 4], ["A", "C", 2], ["B", "C", 1], ["B", "D", 5], ["C", "D", 8],
  ["B", "E", 7], ["C", "F", 10], ["D", "E", 3], ["D", "F", 2], ["D", "G", 6],
  ["D", "H", 4], ["E", "G", 2], ["F", "H", 1], ["G", "H", 3], ["G", "I", 4],
  ["E", "I", 9], ["H", "J", 5], ["I", "J", 6],
];

export const PHASES = 2;

export function neighbours(id) {
  return EDGES.filter(([u, v]) => u === id || v === id)
    .map(([u, v, w]) => ({ v: u === id ? v : u, w }))
    .sort((a, b) => (a.v < b.v ? -1 : 1));
}

export function run(source = "A") {
  const ids = NODES.map((n) => n.id);
  const dist = Object.fromEntries(ids.map((id) => [id, Infinity]));
  const prev = Object.fromEntries(ids.map((id) => [id, null]));
  const settled = new Set();
  dist[source] = 0;
  const events = [];
  const snap = () => ({ dist: { ...dist }, prev: { ...prev }, settled: [...settled] });
  for (;;) {
    let u = null;
    for (const id of ids) {
      if (settled.has(id) || dist[id] === Infinity) continue;
      if (u === null || dist[id] < dist[u]) u = id;
    }
    if (u === null) break;
    const frontier = ids.filter((id) => !settled.has(id) && dist[id] < Infinity).sort((a, b) => dist[a] - dist[b] || (a < b ? -1 : 1));
    const before = snap();
    settled.add(u);
    events.push({ kind: "pick", u, d: dist[u], frontier, before, after: snap() });
    for (const { v, w } of neighbours(u)) {
      if (settled.has(v)) continue;
      const cand = dist[u] + w;
      const old = dist[v];
      const shorter = cand < old;
      const before2 = snap();
      if (shorter) {
        dist[v] = cand;
        prev[v] = u;
      }
      events.push({ kind: "relax", u, v, w, du: dist[u], cand, old, shorter, before: before2, after: snap() });
    }
  }
  return { source, events, dist, prev, order: events.filter((e) => e.kind === "pick").map((e) => e.u) };
}

export function pathTo(prev, v) {
  const path = [];
  for (let n = v; n; n = prev[n]) path.unshift(n);
  return path;
}
