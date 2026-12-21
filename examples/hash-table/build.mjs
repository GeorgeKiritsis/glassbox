import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { mulberry32 } from "../../kit/rng.mjs";
import { run, hash, OPS, SIZE } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function reference(ops, size) {
  const keys = new Array(size).fill(undefined);
  const dead = new Array(size).fill(false);
  const out = [];
  for (const [op, key] of ops) {
    let h = 0;
    for (let c = 0; c < key.length; c++) h += key.charCodeAt(c);
    h %= size;
    let tries = 0;
    let where = -1;
    let found = false;
    for (let d = 0; d < size; d++) {
      const s = (h + d) % size;
      tries++;
      if (keys[s] === undefined) {
        where = s;
        break;
      }
      if (!dead[s] && keys[s] === key) {
        where = s;
        found = true;
        break;
      }
    }
    if (op === "insert" && !found && where >= 0) keys[where] = key;
    if (op === "delete" && found) dead[where] = true;
    out.push({ probes: tries, found, slot: where });
  }
  return { out, keys, dead };
}

function same(r, ref) {
  return r.table.every((c, s) => {
    if (c.state === "empty") return ref.keys[s] === undefined;
    if (c.state === "tomb") return ref.dead[s] && ref.keys[s] === c.key;
    return !ref.dead[s] && ref.keys[s] === c.key;
  });
}

function lookupAll(r, keys) {
  const found = new Set();
  const res = run([...r.ops, ...keys.map((k) => ["lookup", k])], r.size).results.slice(r.ops.length);
  res.forEach((x) => {
    if (x.outcome === "found") found.add(x.key);
  });
  return found;
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const r = run();
  const ref = reference(OPS, SIZE);
  if (!same(r, ref)) fail("final table differs from the reference");
  console.log(`table: final slots [${r.table.map((c) => (c.state === "full" ? c.key : c.state === "tomb" ? "†" + c.key : "·")).join(" ")}] equal an independent reimplementation († = tombstone)`);

  r.results.forEach((x, n) => {
    if (x.probes !== ref.out[n].probes) fail(`op ${n + 1}: probe count differs from the reference`);
    const evs = r.events.filter((e) => e.n === n && e.kind === "probe");
    if (evs.length !== x.probes) fail(`op ${n + 1}: one probe event per probe`);
  });
  if (r.probes !== ref.out.reduce((a, x) => a + x.probes, 0)) fail("total probes differ");
  console.log(`probes: ${r.results.map((x) => x.probes).join(" + ")} = ${r.probes}, operation by operation equal to the reference`);

  const inserted = [...new Set(OPS.filter(([o]) => o === "insert").map(([, k]) => k))];
  const deleted = new Set(OPS.filter(([o]) => o === "delete").map(([, k]) => k));
  const kept = inserted.filter((k) => !deleted.has(k));
  const found = lookupAll(r, [...inserted, "yak", "rat", "koi"]);
  for (const k of kept) if (!found.has(k)) fail(`${k} was inserted and not deleted but is not found`);
  for (const k of deleted) if (found.has(k)) fail(`${k} was deleted but is still found`);
  for (const k of ["yak", "rat", "koi"]) if (found.has(k)) fail(`${k} was never inserted but is found`);
  console.log(`membership: all ${kept.length} kept keys are found, the deleted ${[...deleted].join(", ")} and the never-inserted yak, rat, koi are not`);

  const chain = Math.max(...r.results.map((x) => x.probes));
  const homes = r.results.filter((x) => x.op === "insert").map((x) => x.home);
  const collide = homes.length - new Set(homes).size;
  if (chain < 3 || !collide) fail("the example should have collisions and a probe chain of 3 or more");
  if (!r.events.every((e) => e.kind === "hash" || Number.isFinite(e.slot))) fail("a slot is not a number");
  console.log(`example: ${collide} inserts collide on an occupied home slot, longest probe chain ${chain}`);

  const rand = mulberry32(11);
  const letters = "abcdefghijklmnopqrstuvwxyz";
  let total = 0;
  for (let t = 0; t < 200; t++) {
    const pool = Array.from({ length: 14 }, () => Array.from({ length: 1 + Math.floor(rand() * 4) }, () => letters[Math.floor(rand() * 26)]).join(""));
    const ops = Array.from({ length: 4 + Math.floor(rand() * 26) }, () => {
      const u = rand();
      return [u < 0.5 ? "insert" : u < 0.75 ? "lookup" : "delete", pool[Math.floor(rand() * pool.length)]];
    });
    total += ops.length;
    const rr = run(ops, SIZE);
    const rf = reference(ops, SIZE);
    if (!same(rr, rf)) fail(`random sequence ${t + 1}: final table differs from the reference`);
    rr.results.forEach((x, n) => {
      if (x.probes !== rf.out[n].probes) fail(`random sequence ${t + 1}: probe count differs`);
    });
    const live = new Set();
    for (const [o, k] of ops) {
      if (o === "insert" && live.size < SIZE) live.add(k);
      if (o === "delete") live.delete(k);
    }
    const got = lookupAll(rr, pool);
    const full = rr.results.some((x) => x.outcome === "full");
    if (!full) for (const k of pool) if (got.has(k) !== live.has(k)) fail(`random sequence ${t + 1}: membership of ${k} differs from a Set`);
  }
  console.log(`random: 200 seeded sequences (${total.toLocaleString("en")} inserts, lookups and deletes) give the reference's table and probe counts, and the same members as a JavaScript Set`);

  const again = JSON.stringify(run()) === JSON.stringify(run());
  console.log(`determinism: ${again ? "two runs identical" : "runs differ"}`);
  if (!again) fail("determinism");

  if (fails.length) {
    for (const f of fails.slice(0, 20)) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  "sum ← Σ character codes of key",
  `s ← sum mod ${SIZE}`,
  "look at table[s]",
  "if it holds key:  found  (delete: leave a tombstone)",
  "if it is empty:  insert here, or not found",
  `else:  s ← (s + 1) mod ${SIZE}, look again`,
];

const body = `<div class="ht">
  <div class="sw-panel table-panel"><svg id="table" viewBox="0 0 660 320" role="img" aria-label="A hash table of ${SIZE} slots with linear probing"></svg><p class="sw-say" id="say" aria-live="polite"></p></div>
  <div class="sw-panel ops-panel"><span class="sw-plabel">operations</span><ol id="ops"></ol></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">one operation · linear probing</span><div id="code">${CODE.map((c) => `<div class="row"><code>${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.ht { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); grid-template-areas: "table ops" "code code"; gap: 14px; }
.table-panel { grid-area: table; } .ops-panel { grid-area: ops; padding-top: 34px; } .code-panel { grid-area: code; }
svg { display: block; width: 100%; height: auto; }
#table text { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
#table .phase { font-size: 13px; font-weight: 600; fill: var(--ink); }
#table .op { font-size: 18px; font-weight: 700; fill: var(--ink); }
#table .calc { font-size: 13.5px; fill: var(--muted); }
#table .calc.now { fill: var(--ink); font-weight: 700; }
.slot { stroke: var(--ink); stroke-opacity: .35; stroke-width: 1; transition: fill .3s; }
.slot.empty { stroke-opacity: .25; }
.slot.tomb { stroke-dasharray: 4 3; stroke-opacity: .6; }
.ring { fill: none; stroke: var(--accent); stroke-width: 2.6; opacity: 0; transition: opacity .25s; }
.ring.on { opacity: 1; }
#table .key { font-size: 15px; font-weight: 700; text-anchor: middle; }
#table .key.rip { fill: var(--muted); font-weight: 600; font-size: 13px; }
#table .idx { font-size: 12px; fill: var(--muted); text-anchor: middle; }
#table .idx.on { fill: var(--ink); font-weight: 700; }
#table .home { font-size: 12px; font-weight: 700; fill: var(--ink); text-anchor: middle; }
.arc { fill: none; stroke: var(--ink); stroke-opacity: .45; stroke-width: 1.6; }
.arc.now { stroke: var(--accent); stroke-opacity: 1; stroke-width: 2.4; }
.head { fill: var(--ink); fill-opacity: .45; }
.head.now { fill: var(--accent); fill-opacity: 1; }
#ops { list-style: none; margin: 0; padding: 0 8px 10px; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#ops li { display: grid; grid-template-columns: 6.5ch 4ch 1fr; gap: 8px; padding: 5px 8px; border-radius: 6px; }
#ops .o { color: var(--muted); }
#ops .k { font-weight: 700; }
#ops .r { text-align: right; border-radius: 4px; padding: 0 4px; }
#ops li.now { background: var(--hl); }
#ops li.hit .r { background: color-mix(in srgb, var(--neg) 16%, var(--card)); }
#ops li.miss .r { background: color-mix(in srgb, var(--ink) 9%, var(--card)); }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-fast .slot, .sw-fast .ring { transition: none; }
@media (max-width: 820px) {
  .ht { grid-template-columns: minmax(0, 1fr); grid-template-areas: "table" "ops" "code"; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
  #table .phase, #table .calc, #table .idx, #table .home, #table .key.rip, #table .sw-callout-text { font-size: 20px; }
  #table .key { font-size: 20px; }
  #table .op { font-size: 24px; }
}
`;

const checks = checked(check);
const H = run();
const n = (op) => OPS.filter(([o]) => o === op).length;
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "Hash table",
  fig: "Fig 5",
  heading: "A hash table with linear probing, one probe at a time",
  intro: { title: `A ${SIZE}-slot hash table with open addressing.`, text: "Each key is hashed to a home slot. When the slot is taken, the key walks right to the next free one. Watch emu end up two slots from home, and why a delete leaves a tombstone." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole event · drag to scrub",
  legend: [
    { color: "var(--neg)", label: "key in its home slot" },
    { color: "var(--pos)", label: "key pushed along by a collision" },
    { color: "var(--mid)", label: "tombstone" },
    { color: "var(--accent)", label: "the slot probed now · the probe path" },
  ],
  caption: `A hash table of ${SIZE} slots with open addressing and linear probing. The hash of a key is the sum of its character codes mod ${SIZE} (so "cat" is 99 + 97 + 116 = 312, and 312 mod 11 = 4). The figure runs ${OPS.length} operations in order: ${OPS.map(([o, k]) => `${o} ${k}`).join(", ")}. A probe looks at one slot: a lookup or delete stops at the key or at an empty slot and steps over other keys and tombstones; an insert stops at the first empty slot (it does not reuse tombstones, and an insert of a key already present stops at it). A delete replaces the key with a tombstone. Each event is either hashing a key (sum, then mod) or one probe (look, then act), in two phases. <code>build.mjs --check</code> replays the operations on an independent reimplementation and compares the final table and the probe count of every operation; checks that every inserted key not deleted is found, and that the deleted key and three keys never inserted are not; repeats the comparison on 200 seeded random sequences of inserts, lookups and deletes, also against a JavaScript Set for membership; and checks that two runs are identical.`,
  about: {
    lead: `An ${SIZE}-slot hash table with linear probing runs ${OPS.length} inserts, lookups and deletes, one probe at a time. Each key is hashed to a home slot; when that slot is taken, the key walks right to the next free one, and a delete leaves a tombstone so the keys behind it can still be found.`,
    proof: `<p><code>build.mjs --check</code> replays the ${OPS.length} operations on an independent reimplementation and compares the final table and the probe count of every operation. It checks that every inserted key that was not deleted is found, and that the deleted key and three keys never inserted are not. It repeats the comparison on 200 seeded random sequences of inserts, lookups and deletes, and also compares membership with a JavaScript Set.</p>`,
    facts: [
      ["table", `${SIZE} slots · open addressing`],
      ["hash", `Σ character codes mod ${SIZE}`],
      ["operations", `${OPS.length}: ${n("insert")} inserts · ${n("lookup")} lookups · ${n("delete")} delete`],
      ["probes", `${H.probes} in all · longest ${Math.max(...H.results.map((x) => x.probes))}`],
      ["collisions", `${H.results.filter((x) => x.op === "insert" && x.probes > 1).length} inserts find their home slot taken`],
      ["at the end", `${H.table.filter((c) => c.state === "full").length} keys · ${H.table.filter((c) => c.state === "tomb").length} tombstone · ${H.table.filter((c) => c.state === "empty").length} empty`],
    ],
    phases: [
      ["Sum the character codes", "Add up the codes of the key's letters."],
      [`Take it mod ${SIZE}`, "The remainder is the key's home slot, where every probe for this key starts."],
      ["Probe a slot", "Look at the slot: it holds this key, another key, a tombstone, or nothing."],
      ["Act on what is there", "The key: found, or replaced by a tombstone on a delete. Empty: an insert stores the key here, a lookup gives up. Anything else: step right to the next slot, wrapping round at the end."],
    ],
    read: ["The row of slots is the table; arcs above it trace the probe path from the key's home slot.", "The list on the right is every operation in order, with its result once it has run."],
    sections: [
      { title: "The operations", html: `<pre>${[`${" ".repeat(15)}slots  probes`, ...H.results.map((x, k) => `${String(k + 1).padStart(2)} ${x.op.padEnd(6)} ${x.key}  ${`${x.home}→${x.slot}`.padStart(5)}  ${x.probes}  ${{ place: "stored", found: "found", miss: "not found", delete: "tombstone", exists: "already there", full: "table full" }[x.outcome]}`)].join("\n")}</pre><p>The slots column is the home slot, then the slot where probing stopped. owl, elk and emu all hash to slot 8, and ant shares slot 4 with cat, so they spill into the slots to their right.</p>` },
      { title: "Why a delete leaves a tombstone", note: true, html: `<p>A lookup stops at the first empty slot, because an insert would have used it. emu hashes to 8 but sits at 10, past elk at 9. If deleting elk emptied slot 9, the next lookup for emu would stop there and report it missing. The tombstone tells a lookup to keep walking, so operation ${OPS.length - 1} still finds emu.</p>` },
      { title: "What is left out", html: '<ul class="sw-list"><li>The hash, a plain sum of character codes, is weak: anagrams always collide. Real tables use a hash that mixes the bits.</li><li>The table never grows. Real tables resize and rehash once the load factor passes a limit, which also clears tombstones.</li><li>An insert does not reuse a tombstone, and only keys are stored, no values.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "hash-table.html"), html);
console.log(`wrote hash-table.html (${(html.length / 1024).toFixed(1)} KB)`);
