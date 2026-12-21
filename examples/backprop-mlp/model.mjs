import { mulberry32, gaussian, shuffled } from "../../kit/rng.mjs";

export const MLP = { inputs: 2, hidden: 4, seed: 7, epochs: 40, lr: 0.3, perCluster: 12, spread: 0.17 };

export const PHASES = ["pick", "hidden", "output", "delta-out", "delta-hidden", "update"];

export function makeData(cfg = MLP) {
  const rand = mulberry32(cfg.seed * 101);
  const data = [];
  for (const [cx, cy] of [[-0.6, -0.6], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6]]) {
    const t = cx * cy < 0 ? 1 : 0;
    for (let k = 0; k < cfg.perCluster; k++) {
      data.push({ x: [cx + cfg.spread * gaussian(rand), cy + cfg.spread * gaussian(rand)], t });
    }
  }
  return data;
}

export function initParams(cfg = MLP) {
  const rand = mulberry32(cfg.seed);
  const u = (s) => (2 * rand() - 1) * s;
  const s1 = Math.sqrt(6 / (cfg.inputs + cfg.hidden));
  const s2 = Math.sqrt(6 / (cfg.hidden + 1));
  return {
    W1: Array.from({ length: cfg.hidden }, () => Array.from({ length: cfg.inputs }, () => u(s1))),
    b1: Array.from({ length: cfg.hidden }, () => 0),
    w2: Array.from({ length: cfg.hidden }, () => u(s2)),
    b2: 0,
  };
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

export function forward(p, x) {
  const z1 = p.W1.map((row, j) => row[0] * x[0] + row[1] * x[1] + p.b1[j]);
  const h = z1.map(Math.tanh);
  const z2 = h.reduce((s, hj, j) => s + p.w2[j] * hj, p.b2);
  return { z1, h, z2, y: sigmoid(z2) };
}

export function bce(y, t) {
  const e = 1e-12;
  return -(t * Math.log(y + e) + (1 - t) * Math.log(1 - y + e));
}

export function backward(p, x, t, f) {
  const d2 = f.y - t;
  const d1 = f.h.map((hj, j) => p.w2[j] * d2 * (1 - hj * hj));
  return {
    d2,
    d1,
    gW1: d1.map((dj) => [dj * x[0], dj * x[1]]),
    gb1: d1.slice(),
    gw2: f.h.map((hj) => d2 * hj),
    gb2: d2,
  };
}

export function update(p, g, lr) {
  return {
    W1: p.W1.map((row, j) => row.map((w, i) => w - lr * g.gW1[j][i])),
    b1: p.b1.map((b, j) => b - lr * g.gb1[j]),
    w2: p.w2.map((w, j) => w - lr * g.gw2[j]),
    b2: p.b2 - lr * g.gb2,
  };
}

export function evaluate(p, data) {
  let loss = 0;
  let right = 0;
  for (const d of data) {
    const { y } = forward(p, d.x);
    loss += bce(y, d.t);
    right += (y >= 0.5 ? 1 : 0) === d.t ? 1 : 0;
  }
  return { loss: loss / data.length, acc: right / data.length };
}

export function train(cfg = MLP) {
  const data = makeData(cfg);
  const rand = mulberry32(cfg.seed * 7919);
  let p = initParams(cfg);
  const steps = [];
  const start = evaluate(p, data);
  for (let epoch = 0; epoch < cfg.epochs; epoch++) {
    for (const i of shuffled(data.length, rand)) {
      const { x, t } = data[i];
      const f = forward(p, x);
      const g = backward(p, x, t, f);
      const next = update(p, g, cfg.lr);
      steps.push({ epoch, i, x, t, before: p, f, L: bce(f.y, t), g, after: next, ...evaluate(next, data) });
      p = next;
    }
  }
  return { cfg, data, start, steps };
}
