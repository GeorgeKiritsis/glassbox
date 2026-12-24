import { mulberry32 } from "../../kit/rng.mjs";

// One convolutional filter of a CNN layer: a 7×7 single-channel image,
// a 3×3 kernel plus a bias, stride 1, no padding, then ReLU.
export const CONV = { n: 7, k: 3, stride: 1, seed: 20261224 };

// The shape drawn in the image: a "Γ" of high values on a low background.
export const SHAPE = [
  ".......",
  ".####..",
  ".####..",
  ".##....",
  ".##....",
  ".##....",
  ".......",
];

export const KERNELS = {
  vertical: {
    label: "vertical edge",
    K: [[-1, 0, 1], [-1, 0, 1], [-1, 0, 1]],
    b: -3,
    pattern: "low on the left, high on the right",
    fires: "the left edge of the Γ",
  },
  horizontal: {
    label: "horizontal edge",
    K: [[-1, -1, -1], [0, 0, 0], [1, 1, 1]],
    b: -3,
    pattern: "low above, high below",
    fires: "the top edge of the Γ",
  },
  blob: {
    label: "bright patch",
    K: [[1, 1, 1], [1, 1, 1], [1, 1, 1]],
    b: -45,
    pattern: "high pixels under the whole window",
    fires: "where the window lies mostly inside the Γ",
  },
};

export const PHASES = ["slide", "multiply", "sum", "relu"];

export function makeImage(cfg = CONV) {
  const rand = mulberry32(cfg.seed);
  return SHAPE.map((row) => [...row].map((ch) => (ch === "#" ? 7 + Math.floor(rand() * 3) : Math.floor(rand() * 2))));
}

export const outSize = (n, k, s) => Math.floor((n - k) / s) + 1;

// The convolution exactly as a CNN layer computes it (cross-correlation:
// the kernel is not flipped), one output position per step.
export function run(kernel = "vertical", cfg = CONV, X = makeImage(cfg)) {
  const { K, b } = KERNELS[kernel];
  const m = outSize(cfg.n, cfg.k, cfg.stride);
  const steps = [];
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      const r0 = i * cfg.stride;
      const c0 = j * cfg.stride;
      const patch = K.map((row, u) => row.map((_, v) => X[r0 + u][c0 + v]));
      const P = K.map((row, u) => row.map((w, v) => patch[u][v] * w));
      const sum = P.flat().reduce((a, p) => a + p, 0);
      const z = sum + b;
      const y = Math.max(0, z);
      steps.push({ i, j, r0, c0, patch, P, sum, z, y });
    }
  }
  const Z = Array.from({ length: m }, (_, i) => steps.slice(i * m, (i + 1) * m).map((s) => s.z));
  const Y = Z.map((row) => row.map((z) => Math.max(0, z)));
  return { cfg, kernel, K, b, X, m, steps, Z, Y };
}
