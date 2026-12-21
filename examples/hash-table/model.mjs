export const SIZE = 11;

export const OPS = [
  ["insert", "cat"],
  ["insert", "owl"],
  ["insert", "ant"],
  ["insert", "elk"],
  ["insert", "emu"],
  ["insert", "dog"],
  ["insert", "bee"],
  ["lookup", "emu"],
  ["lookup", "yak"],
  ["delete", "elk"],
  ["lookup", "emu"],
  ["lookup", "elk"],
];

export const PHASES = 2;

export function hash(key, size = SIZE) {
  const codes = [...key].map((c) => c.charCodeAt(0));
  const sum = codes.reduce((a, c) => a + c, 0);
  return { codes, sum, home: sum % size };
}

export function run(ops = OPS, size = SIZE) {
  const table = Array.from({ length: size }, () => ({ state: "empty", key: null }));
  let probes = 0;
  let live = 0;
  let tombs = 0;
  const events = [];
  const results = [];
  const snap = () => ({ table: table.map((s) => ({ ...s })), probes, live, tombs });
  ops.forEach(([op, key], n) => {
    const { codes, sum, home } = hash(key, size);
    const s0 = snap();
    events.push({ kind: "hash", n, op, key, codes, sum, home, before: s0, after: s0 });
    let slot = home;
    let outcome = null;
    let k = 0;
    while (!outcome) {
      k++;
      const before = snap();
      const cell = table[slot];
      probes++;
      const seen = cell.state === "empty" ? "empty" : cell.state === "tomb" ? "tomb" : cell.key === key ? "match" : "other";
      if (seen === "empty") {
        if (op === "insert") {
          table[slot] = { state: "full", key };
          live++;
          outcome = "place";
        } else outcome = "miss";
      } else if (seen === "match") {
        if (op === "delete") {
          table[slot] = { state: "tomb", key };
          live--;
          tombs++;
          outcome = "delete";
        } else outcome = op === "insert" ? "exists" : "found";
      } else if (k === size) outcome = op === "insert" ? "full" : "miss";
      else outcome = null;
      const next = (slot + 1) % size;
      events.push({ kind: "probe", n, op, key, home, slot, k, seen, other: cell.key, outcome: outcome || "next", next, before, after: snap() });
      if (!outcome) slot = next;
    }
    results.push({ op, key, home, slot, probes: k, outcome });
  });
  return { ops, size, events, results, table: table.map((s) => ({ ...s })), probes };
}
