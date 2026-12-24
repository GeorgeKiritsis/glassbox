export const PROGRAM = [
  { op: "lw", rd: 1, rs1: 10, imm: 0 },
  { op: "add", rd: 2, rs1: 1, rs2: 1 },
  { op: "sub", rd: 3, rs1: 2, rs2: 11 },
  { op: "add", rd: 4, rs1: 3, rs2: 2 },
  { op: "sw", rs1: 10, rs2: 4, imm: 4 },
  { op: "lw", rd: 5, rs1: 10, imm: 4 },
  { op: "or", rd: 6, rs1: 4, rs2: 11 },
];

export const INIT = { regs: { 10: 0x100, 11: 3 }, mem: { 0x100: 5, 0x104: 0 } };
export const SHOWN = [1, 2, 3, 4, 5, 6, 10, 11];
export const STAGES = ["IF", "ID", "EX", "MEM", "WB"];
export const LATCHES = ["IF/ID", "ID/EX", "EX/MEM", "MEM/WB"];
export const PHASES = 3;

export const MODES = {
  on: { label: "forwarding on", forwarding: true },
  off: { label: "forwarding off", forwarding: false },
};

export function text(ins) {
  if (ins.op === "lw") return `lw x${ins.rd}, ${ins.imm}(x${ins.rs1})`;
  if (ins.op === "sw") return `sw x${ins.rs2}, ${ins.imm}(x${ins.rs1})`;
  return `${ins.op} x${ins.rd}, x${ins.rs1}, x${ins.rs2}`;
}

const SIGN = { add: "+", sub: "−", or: "|", and: "&" };

export function meaning(ins) {
  if (ins.op === "lw") return `x${ins.rd} = mem[x${ins.rs1}+${ins.imm}]`;
  if (ins.op === "sw") return `mem[x${ins.rs1}+${ins.imm}] = x${ins.rs2}`;
  return `x${ins.rd} = x${ins.rs1} ${SIGN[ins.op]} x${ins.rs2}`;
}

export const sources = (ins) => (ins.op === "lw" ? [ins.rs1] : [ins.rs1, ins.rs2]);
export const dest = (ins) => (ins.op === "sw" ? 0 : ins.rd);

export function alu(op, a, b) {
  if (op === "add") return a + b;
  if (op === "sub") return a - b;
  if (op === "or") return a | b;
  if (op === "and") return a & b;
  throw new Error("unknown op " + op);
}

const live = (lat) => (lat && !lat.bubble ? lat : null);
const slot = (lat) => (lat ? (lat.bubble ? { bubble: true } : { i: lat.i }) : null);

export function run(mode = "on") {
  const forwarding = MODES[mode].forwarding;
  const n = PROGRAM.length;
  const regs = Array(32).fill(0);
  for (const [r, v] of Object.entries(INIT.regs)) regs[r] = v;
  const mem = { ...INIT.mem };
  let pc = 0;
  let ifid = null;
  let idex = null;
  let exmem = null;
  let memwb = null;
  let retired = 0;
  let stalls = 0;
  let forwards = 0;
  const cycles = [];
  const timeline = PROGRAM.map(() => ({ IF: [], ID: [], EX: 0, MEM: 0, WB: 0, read: null, ops: null }));
  const grid = PROGRAM.map(() => []);

  for (let c = 1; pc < n || ifid || idex || exmem || memwb; c++) {
    const regsBefore = regs.slice();
    const memBefore = { ...mem };
    const occ = { IF: pc < n ? { i: pc } : null, ID: slot(ifid), EX: slot(idex), MEM: slot(exmem), WB: slot(memwb) };

    const wb = live(memwb);
    let write = null;
    if (wb && dest(wb.ins)) {
      write = { reg: dest(wb.ins), old: regs[dest(wb.ins)], value: wb.value, i: wb.i };
      regs[dest(wb.ins)] = wb.value;
    }

    const waits = [];
    if (ifid) {
      for (const r of sources(ifid.ins)) {
        if (!r) continue;
        for (const [lat, stage] of [[live(idex), "EX"], [live(exmem), "MEM"]]) {
          if (!lat || dest(lat.ins) !== r) continue;
          if (!forwarding || (stage === "EX" && lat.ins.op === "lw")) waits.push({ reg: r, i: lat.i, stage });
        }
      }
    }
    const stall = waits.length > 0;
    if (stall) stalls++;
    const read = ifid && !stall ? sources(ifid.ins).map((r) => ({ reg: r, value: regs[r] })) : null;

    const ex = live(idex);
    let ops = null;
    let result = null;
    let addr = null;
    let store = null;
    if (ex) {
      ops = ex.read.map(({ reg, value }) => {
        const em = live(exmem);
        const mw = live(memwb);
        if (forwarding && reg && em && dest(em.ins) === reg) return { reg, value: em.result, from: "EX/MEM", by: em.i };
        if (forwarding && reg && mw && dest(mw.ins) === reg) return { reg, value: mw.value, from: "MEM/WB", by: mw.i };
        return { reg, value, from: "ID/EX", by: null };
      });
      forwards += ops.filter((o) => o.from !== "ID/EX").length;
      const ins = ex.ins;
      if (ins.op === "lw" || ins.op === "sw") {
        addr = ops[0].value + ins.imm;
        result = addr;
        if (ins.op === "sw") store = ops[1].value;
      } else result = alu(ins.op, ops[0].value, ops[1].value);
    }

    const mm = live(exmem);
    let access = null;
    let value = null;
    if (mm) {
      if (mm.ins.op === "lw") {
        value = mem[mm.addr] ?? 0;
        access = { kind: "load", addr: mm.addr, value };
      } else if (mm.ins.op === "sw") {
        access = { kind: "store", addr: mm.addr, value: mm.store, old: mem[mm.addr] ?? 0 };
        mem[mm.addr] = mm.store;
      } else value = mm.result;
    }
    if (wb) retired++;

    for (const [stage, s] of Object.entries(occ)) {
      if (!s || s.bubble) continue;
      const held = stall && (stage === "IF" || stage === "ID");
      grid[s.i][c - 1] = { stage, stall: held };
      if (stage === "IF" || stage === "ID") timeline[s.i][stage].push(c);
      else timeline[s.i][stage] = c;
    }
    if (read) timeline[ifid.i].read = read;
    if (ex) timeline[ex.i].ops = ops;

    cycles.push({
      c,
      occ,
      stall,
      waits,
      read,
      ops,
      result,
      addr,
      store,
      access,
      memValue: value,
      write,
      regsBefore,
      regsAfter: regs.slice(),
      memBefore,
      memAfter: { ...mem },
      retired,
      stalls,
      forwards,
    });

    memwb = mm ? { ...mm, value } : exmem;
    exmem = ex ? { ...ex, ops, result, addr, store } : idex;
    idex = stall ? { bubble: true } : ifid ? { ...ifid, read } : null;
    if (!stall) {
      ifid = pc < n ? { i: pc, ins: PROGRAM[pc] } : null;
      if (pc < n) pc++;
    }
  }
  return { mode, forwarding, cycles, timeline, grid, regs, mem, stalls, forwards };
}
