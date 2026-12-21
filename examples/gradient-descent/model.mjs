export const GD = { b: 4, lr: 0.04, beta: 0.8, start: [-1.2, 1.8], steps: 320, tol: 0.01, min: [1, 1] };

export const BOX = { x: [-1.6, 1.6], y: [-0.6, 2.2] };

export const PHASES = ["gradient", "velocity", "step"];

export function f([x, y], b = GD.b) {
  return (1 - x) ** 2 + b * (y - x * x) ** 2;
}

export function grad([x, y], b = GD.b) {
  return [-2 * (1 - x) - 4 * b * x * (y - x * x), 2 * b * (y - x * x)];
}

const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const scale = (p, k) => [p[0] * k, p[1] * k];
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

export function run(cfg = GD) {
  let p = cfg.start.slice();
  let q = cfg.start.slice();
  let v = [0, 0];
  const steps = [];
  const arrive = { plain: -1, mom: -1 };
  for (let k = 0; k < cfg.steps; k++) {
    const gp = grad(p, cfg.b);
    const dp = scale(gp, -cfg.lr);
    const np = add(p, dp);
    const gq = grad(q, cfg.b);
    const kept = scale(v, cfg.beta);
    const push = scale(gq, -cfg.lr);
    const nv = add(kept, push);
    const nq = add(q, nv);
    steps.push({
      k,
      plain: { x: p, g: gp, d: dp, next: np, f: f(p, cfg.b), fNext: f(np, cfg.b) },
      mom: { x: q, g: gq, v, kept, push, vNext: nv, next: nq, f: f(q, cfg.b), fNext: f(nq, cfg.b) },
    });
    p = np;
    q = nq;
    v = nv;
    if (arrive.plain < 0 && dist(p, cfg.min) < cfg.tol) arrive.plain = k + 1;
    if (arrive.mom < 0 && dist(q, cfg.min) < cfg.tol) arrive.mom = k + 1;
  }
  return { cfg, steps, arrive, end: { plain: p, mom: q } };
}

export function field(n, b = GD.b) {
  const values = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = BOX.x[0] + (i / (n - 1)) * (BOX.x[1] - BOX.x[0]);
      const y = BOX.y[1] - (j / (n - 1)) * (BOX.y[1] - BOX.y[0]);
      values[j * n + i] = f([x, y], b);
    }
  }
  return values;
}
