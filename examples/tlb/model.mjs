export const VM = { vaBits: 16, pageBytes: 4096, frames: 8, tlbEntries: 4 };

export const PHASES = 4;

const log2 = (v) => Math.round(Math.log2(v));
export const OFFSET_BITS = log2(VM.pageBytes);
export const VPN_BITS = VM.vaBits - OFFSET_BITS;
export const PFN_BITS = log2(VM.frames);
export const PAGES = 1 << VPN_BITS;

export const PAGE_TABLE = [
  { vpn: 0x1, pfn: 3, use: "code" },
  { vpn: 0x2, pfn: 1, use: "globals" },
  { vpn: 0x4, pfn: 6, use: "array a" },
  { vpn: 0x5, pfn: 2, use: "array a" },
  { vpn: 0x7, pfn: null, use: "heap" },
  { vpn: 0xf, pfn: 4, use: "stack" },
];

export const RESERVED = [0];

export const ACCESSES = [
  { va: 0x1a40, note: "code" },
  { va: 0x4008, note: "a[2]" },
  { va: 0x400c, note: "a[3]" },
  { va: 0xf7f0, note: "stack" },
  { va: 0x1a44, note: "code" },
  { va: 0x4ffc, note: "a[1023]" },
  { va: 0x5000, note: "a[1024]" },
  { va: 0x7010, note: "heap" },
  { va: 0xf7ec, note: "stack" },
  { va: 0x5008, note: "a[1026]" },
  { va: 0x1a48, note: "code" },
  { va: 0x7014, note: "heap" },
];

export function split(va) {
  return { vpn: va >> OFFSET_BITS, offset: va & (VM.pageBytes - 1) };
}

export function initialTable() {
  const pt = Array.from({ length: PAGES }, (_, vpn) => ({ vpn, valid: false, pfn: null, use: "" }));
  for (const p of PAGE_TABLE) pt[p.vpn] = { vpn: p.vpn, valid: p.pfn !== null, pfn: p.pfn, use: p.use };
  return pt;
}

export function initialFree() {
  const used = new Set([...RESERVED, ...PAGE_TABLE.filter((p) => p.pfn !== null).map((p) => p.pfn)]);
  return Array.from({ length: VM.frames }, (_, f) => f).filter((f) => !used.has(f));
}

const copyTlb = (t) => t.map((e) => ({ ...e }));
const copyPt = (p) => p.map((e) => ({ ...e }));

export function run() {
  const pt = initialTable();
  let free = initialFree();
  const tlb = Array.from({ length: VM.tlbEntries }, () => ({ valid: false, vpn: 0, pfn: 0, last: 0 }));
  let hits = 0;
  let misses = 0;
  let faults = 0;
  const accesses = ACCESSES.map((acc, k) => {
    const { vpn, offset } = split(acc.va);
    const tlbBefore = copyTlb(tlb);
    const ptBefore = copyPt(pt);
    const freeBefore = free.slice();
    let entry = tlb.findIndex((e) => e.valid && e.vpn === vpn);
    const hit = entry >= 0;
    let fault = false;
    let evicted = null;
    let frame = null;
    if (hit) hits++;
    else {
      misses++;
      if (!pt[vpn].valid) {
        fault = true;
        faults++;
        frame = free[0];
        free = free.slice(1);
        pt[vpn] = { ...pt[vpn], valid: true, pfn: frame };
      }
      const empty = tlb.findIndex((e) => !e.valid);
      entry = empty >= 0 ? empty : tlb.reduce((m, e, i) => (e.last < tlb[m].last ? i : m), 0);
      if (tlb[entry].valid) evicted = { vpn: tlb[entry].vpn, pfn: tlb[entry].pfn, last: tlb[entry].last };
      tlb[entry] = { valid: true, vpn, pfn: pt[vpn].pfn, last: 0 };
    }
    tlb[entry].last = k + 1;
    const pfn = tlb[entry].pfn;
    return {
      ...acc,
      k,
      vpn,
      offset,
      hit,
      entry,
      fault,
      frame,
      evicted,
      pte: ptBefore[vpn],
      pfn,
      pa: (pfn << OFFSET_BITS) | offset,
      tlbBefore,
      tlbAfter: copyTlb(tlb),
      ptBefore,
      ptAfter: copyPt(pt),
      freeBefore,
      freeAfter: free.slice(),
      hits,
      misses,
      faults,
    };
  });
  return { accesses, hits, misses, faults, tlb: copyTlb(tlb), pt: copyPt(pt) };
}
