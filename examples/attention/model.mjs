import { mulberry32, gaussian } from "../../kit/rng.mjs";

export const ATT = { tokens: ["we", "saw", "a", "red", "fox"], dModel: 4, dK: 3, seed: 184787, scale: 0.8 };

export const PHASES = ["query", "scores", "softmax", "output"];

export function makeInputs(cfg = ATT) {
  const rand = mulberry32(cfg.seed);
  const g = (r, c, s) => Array.from({ length: r }, () => Array.from({ length: c }, () => Math.round(10 * s * gaussian(rand)) / 10));
  const X = g(cfg.tokens.length, cfg.dModel, 1);
  const WQ = g(cfg.dModel, cfg.dK, cfg.scale);
  const WK = g(cfg.dModel, cfg.dK, cfg.scale);
  const WV = g(cfg.dModel, cfg.dK, cfg.scale);
  return { X, WQ, WK, WV };
}

export function project(x, W) {
  return W[0].map((_, c) => x.reduce((s, xi, r) => s + xi * W[r][c], 0));
}

export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

export function softmax(s) {
  const m = Math.max(...s);
  const e = s.map((v) => Math.exp(v - m));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / z);
}

export function run(cfg = ATT) {
  const inputs = makeInputs(cfg);
  const { X, WQ, WK, WV } = inputs;
  const Q = X.map((x) => project(x, WQ));
  const K = X.map((x) => project(x, WK));
  const V = X.map((x) => project(x, WV));
  const root = Math.sqrt(cfg.dK);
  const steps = Q.map((q, i) => {
    const dots = K.map((k) => dot(q, k));
    const scores = dots.map((d) => d / root);
    const weights = softmax(scores);
    const raw = softmax(dots);
    const out = V[0].map((_, c) => weights.reduce((s, a, j) => s + a * V[j][c], 0));
    return { i, q, dots, scores, weights, raw, out, sum: weights.reduce((a, b) => a + b, 0) };
  });
  return { cfg, ...inputs, Q, K, V, steps, A: steps.map((s) => s.weights), O: steps.map((s) => s.out) };
}
