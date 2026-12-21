export const WORDS = { a: "listen", b: "silent" };

export const PHASES = 2;

export const OPS = {
  match: { cost: 0, label: "=" },
  sub: { cost: 1, label: "sub" },
  del: { cost: 1, label: "del" },
  ins: { cost: 1, label: "ins" },
};

export function table(a, b) {
  const m = a.length;
  const n = b.length;
  const D = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return D;
}

export function candidates(D, a, b, i, j) {
  const same = i > 0 && j > 0 && a[i - 1] === b[j - 1];
  return {
    same,
    diag: i > 0 && j > 0 ? { from: D[i - 1][j - 1], cost: same ? 0 : 1, total: D[i - 1][j - 1] + (same ? 0 : 1), op: same ? "match" : "sub" } : null,
    up: i > 0 ? { from: D[i - 1][j], cost: 1, total: D[i - 1][j] + 1, op: "del" } : null,
    left: j > 0 ? { from: D[i][j - 1], cost: 1, total: D[i][j - 1] + 1, op: "ins" } : null,
  };
}

export function run(a = WORDS.a, b = WORDS.b) {
  const m = a.length;
  const n = b.length;
  const D = table(a, b);
  const steps = [{ kind: "init" }];
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = candidates(D, a, b, i, j);
      const v = D[i][j];
      const best = ["diag", "up", "left"].filter((d) => c[d].total === v);
      steps.push({ kind: "cell", i, j, k: (i - 1) * n + (j - 1), ca: a[i - 1], cb: b[j - 1], ...c, v, best });
    }
  }
  const back = [];
  const path = [[m, n]];
  let i = m;
  let j = n;
  let cost = 0;
  while (i > 0 || j > 0) {
    const c = candidates(D, a, b, i, j);
    const v = D[i][j];
    const dir = ["diag", "up", "left"].find((d) => c[d] && c[d].total === v);
    const op = c[dir].op;
    const step = { op, ca: dir === "left" ? null : a[i - 1], cb: dir === "up" ? null : b[j - 1], i, j };
    const to = dir === "diag" ? [i - 1, j - 1] : dir === "up" ? [i - 1, j] : [i, j - 1];
    cost += OPS[op].cost;
    back.push(step);
    steps.push({ kind: "trace", i, j, v, ...c, dir, op, to, cost, found: back.length, ca: step.ca, cb: step.cb });
    [i, j] = to;
    path.push(to);
  }
  const ops = back.slice().reverse();
  return { a, b, D, steps, distance: D[m][n], ops, path };
}

export function filledAt(st, ph, n, i, j) {
  if (st.kind === "init") return ph === 0 ? i === 0 : i === 0 || j === 0;
  if (i === 0 || j === 0) return true;
  if (st.kind === "trace") return true;
  const k = (i - 1) * n + (j - 1);
  return k < st.k || (k === st.k && ph === 1);
}
