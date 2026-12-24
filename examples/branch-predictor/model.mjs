// A tiny RISC-V-style program, a tiny interpreter, and a table of branch predictors.
// Every branch the interpreter executes asks the predictor first, then tells it the truth.

export const PHT_SIZE = 8; // pattern history table entries, indexed by PC bits 4..2
export const N = 4; // loop bound for both loops
export const PHASES = 5;

export const PROGRAM = [
  { pc: 0x00, asm: "li   n, 4", says: "n = 4", exec: (r) => { r.n = N; } },
  { pc: 0x04, asm: "li   i, 0", says: "i = 0", exec: (r) => { r.i = 0; } },
  { pc: 0x08, label: "outer", asm: "li   j, 0", says: "j = 0", exec: (r) => { r.j = 0; } },
  { pc: 0x0c, label: "inner", asm: "add  s, s, j", says: "s = s + j", exec: (r) => { r.s += r.j; } },
  { pc: 0x10, asm: "addi j, j, 1", says: "j = j + 1", exec: (r) => { r.j += 1; } },
  { pc: 0x14, asm: "blt  j, n, inner", says: "if j < n → inner", branch: { name: "A", a: "j", b: "n", target: "inner" } },
  { pc: 0x18, asm: "addi i, i, 1", says: "i = i + 1", exec: (r) => { r.i += 1; } },
  { pc: 0x1c, asm: "blt  i, n, outer", says: "if i < n → outer", branch: { name: "B", a: "i", b: "n", target: "outer" } },
  { pc: 0x20, asm: "ret", says: "done", exec: () => {} },
];

export const PREDICTORS = {
  two: {
    label: "2-bit counter",
    bits: 2,
    init: 1,
    states: [["strongly", "not taken"], ["weakly", "not taken"], ["weakly", "taken"], ["strongly", "taken"]],
    predict: (c) => c >= 2,
    next: (c, taken) => (taken ? Math.min(c + 1, 3) : Math.max(c - 1, 0)),
  },
  one: {
    label: "1-bit",
    bits: 1,
    init: 0,
    states: [["last was", "not taken"], ["last was", "taken"]],
    predict: (c) => c === 1,
    next: (c, taken) => (taken ? 1 : 0),
  },
};

export const index = (pc) => (pc >> 2) % PHT_SIZE;
export const bin = (v, n) => v.toString(2).padStart(n, "0");
const at = (pc) => PROGRAM.findIndex((ins) => ins.pc === pc);
const labelPc = (name) => PROGRAM.find((ins) => ins.label === name).pc;

export function run(kind = "two") {
  const P = PREDICTORS[kind];
  const pht = Array(PHT_SIZE).fill(P.init);
  const regs = { n: 0, i: 0, j: 0, s: 0 };
  const branches = [];
  let pc = 0;
  let misses = 0;
  let guard = 0;
  while (pc !== 0x20 + 4 && guard++ < 1000) {
    const ins = PROGRAM[at(pc)];
    if (!ins.branch) {
      ins.exec(regs);
      pc += 4;
      continue;
    }
    const b = ins.branch;
    const idx = index(pc);
    const before = pht[idx];
    const guess = P.predict(before);
    const av = regs[b.a];
    const bv = regs[b.b];
    const taken = av < bv;
    const target = labelPc(b.target);
    const fall = pc + 4;
    const correct = guess === taken;
    if (!correct) misses++;
    const after = P.next(before, taken);
    pht[idx] = after;
    branches.push({
      k: branches.length,
      pc,
      name: b.name,
      cond: `${b.a} < ${b.b}`,
      a: b.a,
      av,
      bv,
      regs: { ...regs },
      idx,
      before,
      guess,
      taken,
      correct,
      after,
      target,
      fall,
      guessPc: guess ? target : fall,
      realPc: taken ? target : fall,
      misses,
      phtBefore: [...pht.slice(0, idx), before, ...pht.slice(idx + 1)],
      phtAfter: [...pht],
    });
    pc = taken ? target : fall;
  }
  return { kind, branches, misses, regs: { ...regs }, pht: [...pht] };
}
