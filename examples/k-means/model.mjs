import { mulberry32, gaussian, shuffled } from "../../kit/rng.mjs";

export const KM = { k: 3, seed: 3, initSeed: 227, perBlob: 15, spread: 0.17, blobs: [[-0.55, -0.45], [0.6, -0.35], [0, 0.6]] };

export const PHASES = ["assign", "update", "converged"];

export function makeData(cfg = KM) {
  const rand = mulberry32(cfg.seed);
  const data = [];
  cfg.blobs.forEach(([cx, cy], blob) => {
    for (let n = 0; n < cfg.perBlob; n++) data.push({ x: [cx + cfg.spread * gaussian(rand), cy + cfg.spread * gaussian(rand)], blob });
  });
  return data;
}

export function initCentroids(data, cfg = KM) {
  return shuffled(data.length, mulberry32(cfg.initSeed))
    .slice(0, cfg.k)
    .map((i) => data[i].x.slice());
}

export const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

export function assign(data, C) {
  return data.map((d) => {
    let best = 0;
    for (let j = 1; j < C.length; j++) if (dist2(d.x, C[j]) < dist2(d.x, C[best])) best = j;
    return best;
  });
}

export function means(data, A, C) {
  return C.map((c, j) => {
    let n = 0;
    let sx = 0;
    let sy = 0;
    data.forEach((d, i) => {
      if (A[i] !== j) return;
      n++;
      sx += d.x[0];
      sy += d.x[1];
    });
    return n ? [sx / n, sy / n] : c.slice();
  });
}

export function inertia(data, A, C) {
  return data.reduce((s, d, i) => s + dist2(d.x, C[A[i]]), 0);
}

export function run(cfg = KM) {
  const data = makeData(cfg);
  let C = initCentroids(data, cfg);
  const init = C.map((c) => c.slice());
  let prev = null;
  const steps = [];
  for (let iter = 0; iter < 50; iter++) {
    const A = assign(data, C);
    const dists = data.map((d) => C.map((c) => Math.sqrt(dist2(d.x, c))));
    const changed = A.map((a, i) => (prev ? prev[i] !== a : true));
    const Jassign = inertia(data, A, C);
    const next = means(data, A, C);
    const Jupdate = inertia(data, A, next);
    const sizes = C.map((_, j) => A.filter((a) => a === j).length);
    const nChanged = changed.filter(Boolean).length;
    steps.push({ iter, before: C, prevA: prev, A, dists, changed, nChanged, sizes, Jprev: steps.length ? steps.at(-1).Jupdate : null, Jassign, after: next, Jupdate, done: prev !== null && nChanged === 0 });
    C = next;
    prev = A;
    if (steps.at(-1).done) break;
  }
  return { cfg, data, init, steps, final: { C, A: prev } };
}
