export const INPUT = [13, 4, 21, 9, 2, 17, 7, 24, 11, 3, 19, 10];

export const PHASES = 2;

export function run(input = INPUT) {
  const a = [...input];
  const n = a.length;
  const stack = n > 1 ? [{ lo: 0, hi: n - 1, depth: 0 }] : [];
  const done = new Set(n === 1 ? [0] : []);
  let cur = null;
  let i = 0;
  let j = 0;
  let comps = 0;
  let swaps = 0;
  let maxDepth = 0;
  const events = [];
  const snap = () => ({
    a: [...a],
    range: cur ? { ...cur } : null,
    pivot: cur ? cur.pivot : null,
    i,
    j,
    stack: stack.map((r) => ({ ...r })),
    done: [...done].sort((x, y) => x - y),
    comps,
    swaps,
  });
  const swap = (x, y) => {
    if (x === y) return false;
    [a[x], a[y]] = [a[y], a[x]];
    swaps++;
    return true;
  };
  while (stack.length) {
    let before = snap();
    const r = stack.pop();
    cur = { lo: r.lo, hi: r.hi, depth: r.depth, pivot: a[r.hi] };
    maxDepth = Math.max(maxDepth, r.depth);
    i = r.lo;
    j = r.lo;
    events.push({ kind: "pop", lo: r.lo, hi: r.hi, depth: r.depth, pivot: cur.pivot, before, after: snap() });
    const { lo, hi, pivot } = cur;
    for (; j < hi; ) {
      before = snap();
      const aj = a[j];
      const ai = a[i];
      const le = aj <= pivot;
      comps++;
      const i0 = i;
      let swapped = false;
      if (le) {
        swapped = swap(i, j);
        i++;
      }
      const at = j;
      j++;
      events.push({ kind: "compare", lo, hi, j: at, aj, ai, pivot, le, swapped, i0, i1: i, before, after: snap() });
    }
    before = snap();
    const displaced = a[i];
    const swapped = swap(i, hi);
    const p = i;
    done.add(p);
    events.push({ kind: "place", lo, hi, p, pivot, displaced, swapped, before, after: snap() });
    before = snap();
    const left = { lo, hi: p - 1, depth: cur.depth + 1 };
    const right = { lo: p + 1, hi, depth: cur.depth + 1 };
    const pushed = [];
    const singles = [];
    for (const side of [right, left]) {
      const size = side.hi - side.lo + 1;
      if (size >= 2) {
        stack.push(side);
        pushed.push(side);
      } else if (size === 1) {
        done.add(side.lo);
        singles.push(side.lo);
      }
    }
    cur = null;
    events.push({ kind: "push", lo, hi, p, pivot, depth: left.depth - 1, left, right, pushed, singles, before, after: snap() });
  }
  return { input: [...input], events, sorted: [...a], comps, swaps, maxDepth };
}
