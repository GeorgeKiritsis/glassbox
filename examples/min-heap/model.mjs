// A binary min-heap stored in an array: a[0] is the root, the children of a[i]
// are a[2i+1] and a[2i+2], its parent is a[⌊(i−1)/2⌋].
// run(ops) performs the operations and records every step the figure draws.

export const INSERTS = [42, 27, 35, 13, 50, 21, 10, 31, 17, 46];
export const EXTRACTS = 4;
export const OPS = [...INSERTS.map((x) => ({ op: "insert", x })), ...Array.from({ length: EXTRACTS }, () => ({ op: "extract" }))];

export const PHASES = 2;

export const parent = (i) => Math.floor((i - 1) / 2);

export function run(ops = OPS) {
  const a = [];
  const out = [];
  let comps = 0;
  let swaps = 0;
  let pos = -1;
  let op = -1;
  const events = [];
  const snap = () => ({ a: [...a], out: [...out], comps, swaps, pos, op });
  const push = (e, before) => events.push({ ...e, op, before, after: snap() });

  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.op === "insert") {
      let before = snap();
      op = k;
      const x = o.x;
      a.push(x);
      let i = a.length - 1;
      pos = i;
      push({ kind: "append", x, i }, before);
      let opSwaps = 0;
      for (;;) {
        before = snap();
        if (i === 0) {
          pos = -1;
          push({ kind: "up", x, i, root: true, swap: false, opSwaps, n: a.length }, before);
          break;
        }
        const p = parent(i);
        const ap = a[p];
        comps++;
        if (x < ap) {
          a[i] = ap;
          a[p] = x;
          swaps++;
          opSwaps++;
          pos = p;
          push({ kind: "up", x, i, p, ap, swap: true, opSwaps, n: a.length }, before);
          i = p;
        } else {
          pos = -1;
          push({ kind: "up", x, i, p, ap, swap: false, opSwaps, n: a.length }, before);
          break;
        }
      }
    } else {
      if (!a.length) continue;
      let before = snap();
      op = k;
      const n0 = a.length;
      const min = a[0];
      const last = a.pop();
      out.push(min);
      if (a.length) a[0] = last;
      pos = a.length ? 0 : -1;
      push({ kind: "take", x: a.length ? last : undefined, min, last, n0, n: a.length }, before);
      if (!a.length) continue;
      const x = last;
      let i = 0;
      let opSwaps = 0;
      for (;;) {
        before = snap();
        const n = a.length;
        const l = 2 * i + 1;
        const r = l + 1;
        if (l >= n) {
          pos = -1;
          push({ kind: "down", x, i, l, r, leaf: true, swap: false, opSwaps, min, n }, before);
          break;
        }
        let c = l;
        if (r < n) {
          comps++;
          if (a[r] < a[l]) c = r;
        }
        const ac = a[c];
        comps++;
        const kids = r < n ? [a[l], a[r]] : [a[l]];
        if (ac < x) {
          a[c] = x;
          a[i] = ac;
          swaps++;
          opSwaps++;
          pos = c;
          push({ kind: "down", x, i, l, r, c, ac, kids, swap: true, opSwaps, min, n }, before);
          i = c;
        } else {
          pos = -1;
          push({ kind: "down", x, i, l, r, c, ac, kids, swap: false, opSwaps, min, n }, before);
          break;
        }
      }
    }
  }
  return { ops, events, heap: [...a], out: [...out], comps, swaps };
}
