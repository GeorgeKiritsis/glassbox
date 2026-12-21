export const CACHE = { addrBits: 12, lineBytes: 16, sets: 4, ways: 2, wordBytes: 4, n: 8 };

export const LAYOUTS = {
  apart: { label: "c at 0x1A0", a: 0x100, b: 0x140, c: 0x1a0 },
  clash: { label: "c at 0x180", a: 0x100, b: 0x140, c: 0x180 },
};

export const PHASES = 5;

const log2 = (v) => Math.round(Math.log2(v));
export const OFFSET_BITS = log2(CACHE.lineBytes);
export const INDEX_BITS = log2(CACHE.sets);
export const TAG_BITS = CACHE.addrBits - OFFSET_BITS - INDEX_BITS;

export function split(addr) {
  return {
    tag: addr >> (OFFSET_BITS + INDEX_BITS),
    index: (addr >> OFFSET_BITS) & (CACHE.sets - 1),
    offset: addr & (CACHE.lineBytes - 1),
  };
}

export function program(layout) {
  const L = LAYOUTS[layout];
  const out = [];
  for (let i = 0; i < CACHE.n; i++) {
    out.push({ op: "load", name: `a[${i}]`, addr: L.a + i * CACHE.wordBytes });
    out.push({ op: "load", name: `b[${i}]`, addr: L.b + i * CACHE.wordBytes });
    out.push({ op: "store", name: `c[${i}]`, addr: L.c + i * CACHE.wordBytes });
  }
  return out;
}

const copy = (sets) => sets.map((s) => ({ lru: s.lru, ways: s.ways.map((w) => ({ ...w })) }));

export function run(layout = "apart") {
  const sets = Array.from({ length: CACHE.sets }, () => ({
    lru: 0,
    ways: Array.from({ length: CACHE.ways }, () => ({ valid: false, dirty: false, tag: 0, from: null })),
  }));
  const loadedAt = new Map();
  const accesses = [];
  let hits = 0;
  let misses = 0;
  let writebacks = 0;
  program(layout).forEach((acc, k) => {
    const { tag, index, offset } = split(acc.addr);
    const line = acc.addr - offset;
    const before = copy(sets);
    const set = sets[index];
    let way = set.ways.findIndex((w) => w.valid && w.tag === tag);
    const hit = way >= 0;
    let evicted = null;
    let kind = null;
    if (hit) hits++;
    else {
      misses++;
      kind = loadedAt.has(line) ? "conflict" : "compulsory";
      const empty = set.ways.findIndex((w) => !w.valid);
      way = empty >= 0 ? empty : set.lru;
      const old = set.ways[way];
      if (old.valid) {
        evicted = { tag: old.tag, dirty: old.dirty, line: (old.tag << (OFFSET_BITS + INDEX_BITS)) | (index << OFFSET_BITS), from: old.from };
        if (old.dirty) writebacks++;
      }
      set.ways[way] = { valid: true, dirty: false, tag, from: k };
    }
    const filled = copy(sets);
    if (acc.op === "store") set.ways[way].dirty = true;
    set.lru = CACHE.ways === 2 ? 1 - way : set.lru;
    accesses.push({
      ...acc,
      k,
      tag,
      index,
      offset,
      line,
      hit,
      way,
      kind,
      evicted,
      loadedBy: hit ? set.ways[way].from : k,
      firstLoad: loadedAt.get(line) ?? k,
      before,
      filled,
      after: copy(sets),
      hits,
      misses,
      writebacks,
    });
    if (!loadedAt.has(line)) loadedAt.set(line, k);
  });
  return { layout, accesses, hits, misses, writebacks, final: copy(sets) };
}
