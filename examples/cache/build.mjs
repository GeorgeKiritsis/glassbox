import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline } from "../../kit/figure.mjs";
import { run, program, split, CACHE, LAYOUTS, OFFSET_BITS, INDEX_BITS } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function reference(layout) {
  const sets = Array.from({ length: CACHE.sets }, () => []);
  let clock = 0;
  let writebacks = 0;
  const out = [];
  for (const acc of program(layout)) {
    const lineNo = Math.floor(acc.addr / CACHE.lineBytes);
    const index = lineNo % CACHE.sets;
    const tag = Math.floor(lineNo / CACHE.sets);
    const set = sets[index];
    let line = set.find((l) => l.tag === tag);
    const hit = Boolean(line);
    let evicted = null;
    if (!hit) {
      if (set.length === CACHE.ways) {
        const victim = set.reduce((a, l) => (l.last < a.last ? l : a));
        evicted = victim.tag;
        if (victim.dirty) writebacks++;
        set.splice(set.indexOf(victim), 1);
      }
      line = { tag, last: 0, dirty: false };
      set.push(line);
    }
    line.last = ++clock;
    if (acc.op === "store") line.dirty = true;
    out.push({ hit, evicted, index, tag });
  }
  return { out, writebacks, sets };
}

function check() {
  const fails = [];
  for (const layout of Object.keys(LAYOUTS)) {
    const r = run(layout);
    const ref = reference(layout);
    let same = true;
    r.accesses.forEach((a, k) => {
      const b = ref.out[k];
      if (a.hit !== b.hit || a.index !== b.index || a.tag !== b.tag || (a.evicted?.tag ?? null) !== b.evicted) same = false;
      const back = (a.tag << (OFFSET_BITS + INDEX_BITS)) | (a.index << OFFSET_BITS) | a.offset;
      if (back !== a.addr) fails.push(`${layout}: address ${a.addr} does not split and rejoin`);
    });
    if (!same) fails.push(`${layout}: hits, misses or evictions differ from the reference simulator`);
    if (r.writebacks !== ref.writebacks) fails.push(`${layout}: write-backs differ`);
    for (let s = 0; s < CACHE.sets; s++) {
      const mine = r.final[s].ways.filter((w) => w.valid).map((w) => w.tag + (w.dirty ? "d" : "")).sort().join();
      const theirs = ref.sets[s].map((l) => l.tag + (l.dirty ? "d" : "")).sort().join();
      if (mine !== theirs) fails.push(`${layout}: final contents of set ${s} differ`);
    }
    const lines = new Set(r.accesses.map((a) => a.line)).size;
    const compulsory = r.accesses.filter((a) => a.kind === "compulsory").length;
    if (compulsory !== lines) fails.push(`${layout}: compulsory misses (${compulsory}) should equal distinct lines (${lines})`);
    console.log(`${LAYOUTS[layout].label}: ${r.hits} hits, ${r.misses} misses (${compulsory} compulsory), ${r.writebacks} write-backs, same as the reference simulator`);
  }
  const again = JSON.stringify(run("clash")) === JSON.stringify(run("clash"));
  console.log(`determinism: ${again ? "two runs identical" : "runs differ"}`);
  if (!again) fails.push("determinism");
  if (split(0xabc).offset !== 0xc) fails.push("split");
  if (fails.length) {
    for (const f of new Set(fails)) console.log("  ✗ " + f);
    console.log("check failed");
    process.exit(1);
  }
  console.log("check passed");
}

const CODE = [
  "tag, index, offset ← split(addr)",
  "set ← cache[index]",
  "way ← the valid way in set whose tag = tag",
  "if none: way ← LRU(set); write back if dirty; load the line",
  "mark way as most recently used",
];

const body = `<div class="ca">
  <div class="sw-panel addr-panel"><span class="sw-plabel">address</span>
    <div class="access" id="access"></div>
    <div id="addr" class="addr">
      <div class="field f-tag"><span class="bits tag"></span><span class="name">tag</span><span class="tagv val"></span></div>
      <div class="field f-index"><span class="bits index"></span><span class="name">index</span><span class="indexv val"></span></div>
      <div class="field f-offset"><span class="bits offset"></span><span class="name">offset</span><span class="offsetv val"></span></div>
    </div>
  </div>
  <div class="sw-panel cache-panel"><span class="sw-plabel">cache · ${CACHE.sets} sets × ${CACHE.ways} ways × ${CACHE.lineBytes} B</span>
    <div class="layouts" role="group" aria-label="Where c lives">${Object.entries(LAYOUTS).map(([k, l]) => `<button data-layout="${k}" aria-pressed="false">${l.label}</button>`).join("")}</div>
    <table id="cache"><thead><tr><th></th>${Array.from({ length: CACHE.ways }, (_, w) => `<th>way ${w}</th>`).join("")}</tr></thead><tbody></tbody></table>
    <p class="sw-say" id="say" aria-live="polite"></p>
  </div>
  <div class="sw-panel list-panel"><span class="sw-plabel">c[i] = a[i] + b[i]</span><ol id="list"></ol></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">one access</span><div id="code">${CODE.map((c) => `<div class="row"><code>${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.ca { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); grid-template-areas: "addr list" "cache list" "code code"; gap: 14px; }
.addr-panel { grid-area: addr; padding: 34px 16px 16px; } .cache-panel { grid-area: cache; padding-top: 34px; } .list-panel { grid-area: list; padding-top: 34px; } .code-panel { grid-area: code; }
.access { font: 600 14px ui-monospace, "SF Mono", Menlo, monospace; margin-bottom: 12px; }
.addr { display: flex; gap: 6px; font-family: ui-monospace, "SF Mono", Menlo, monospace; }
.field { display: grid; justify-items: center; gap: 4px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); }
.field .bits { font-size: 20px; font-weight: 700; letter-spacing: .12em; }
.field .name { font-size: 11.5px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); }
.field .val { font-size: 13px; }
.f-tag { flex: 6; background: color-mix(in srgb, var(--pos) 13%, var(--card)); }
.f-index { flex: 2.6; background: color-mix(in srgb, var(--accent) 15%, var(--card)); }
.f-offset { flex: 4; background: color-mix(in srgb, var(--neg) 12%, var(--card)); }
.layouts { position: absolute; top: 6px; right: 10px; display: flex; gap: 4px; }
.layouts button { font: 600 12px ui-monospace, Menlo, monospace; height: 28px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; }
.layouts button[aria-pressed="true"] { background: var(--ink); color: var(--card); border-color: var(--ink); }
#cache { width: calc(100% - 24px); margin: 6px 12px 12px; border-collapse: separate; border-spacing: 6px; font: 12.5px/1.35 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#cache thead th { color: var(--muted); font-weight: 600; text-align: left; padding: 0 8px; }
#cache tbody th { color: var(--muted); font-weight: 600; text-align: left; white-space: nowrap; padding-right: 4px; }
#cache td { border: 1px solid var(--line); border-radius: 8px; padding: 7px 9px; display: table-cell; vertical-align: top; transition: background .25s, border-color .25s; }
#cache td span { display: block; }
#cache .vd { color: var(--muted); font-size: 11.5px; }
#cache .tg { font-weight: 700; font-size: 14px; }
#cache .ln { color: var(--muted); }
#cache .lru { color: var(--muted); font-size: 11.5px; min-height: 1.2em; }
#cache tr.pick th { color: var(--ink); }
#cache tr.pick td { border-color: var(--accent); }
#cache td.match { background: color-mix(in srgb, var(--accent) 18%, var(--card)); }
#cache td.nomatch { background: color-mix(in srgb, var(--ink) 6%, var(--card)); }
#cache td.fill { background: var(--hl); }
#list { list-style: none; margin: 0; padding: 0 8px 10px; max-height: 560px; overflow-y: auto; position: relative; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#list li { display: grid; grid-template-columns: 4.5ch 4.5ch 1fr 4.5ch; gap: 8px; padding: 5px 8px; border-radius: 6px; }
#list .op, #list .ad { color: var(--muted); }
#list li.now { background: var(--hl); }
#list .hm { border-radius: 4px; text-align: center; font-weight: 700; }
#list li.hit .hm { background: color-mix(in srgb, var(--accent) 22%, var(--card)); }
#list li.miss .hm { background: color-mix(in srgb, var(--pos) 24%, var(--card)); }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; }
@media (max-width: 820px) {
  .ca { grid-template-columns: minmax(0, 1fr); grid-template-areas: "addr" "cache" "list" "code"; }
  .layouts { position: static; margin: 0 12px 6px; }
  #list { max-height: 300px; }
  .field { padding: 6px; } .field .bits { font-size: 15px; letter-spacing: .06em; }
  #cache { border-spacing: 4px; width: calc(100% - 12px); margin: 4px 6px 10px; }
  #cache td { padding: 5px 6px; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
}
`;

if (process.argv.includes("--check")) {
  check();
} else {
  const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
  const html = page({
    title: "Set-associative cache",
    fig: "Fig 3",
    heading: "A 2-way set-associative cache, one access at a time",
    intro: { title: "A small cache running c[i] = a[i] + b[i].", text: "Each access splits its address into tag, index and offset, then hits or misses. Watch three arrays share the cache, then switch c to 0x180 and watch every access miss." },
    hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole access · switch where c lives at the top right",
    hintTouch: "tap ▶ to play, ◀ ▶︎| to step, switch where c lives above the cache",
    legend: [
      { color: "var(--pos)", label: "tag bits · a miss" },
      { color: "var(--accent)", label: "index bits · the set and way in use · a hit" },
      { color: "var(--neg)", label: "offset bits" },
    ],
    caption: `A ${CACHE.sets * CACHE.ways * CACHE.lineBytes}-byte cache: ${CACHE.sets} sets of ${CACHE.ways} ways, ${CACHE.lineBytes}-byte lines, LRU replacement, write-back with write-allocate, ${CACHE.addrBits}-bit addresses. The program adds two arrays of ${CACHE.n} four-byte ints into a third. <code>build.mjs --check</code> replays both layouts on an independent simulator (division instead of bit masks, timestamps instead of an LRU bit) and compares every hit, miss, eviction and write-back.`,
    body,
    css,
    script,
    speeds: [{ label: "explain" }, { label: "fast" }],
  });
  writeFileSync(join(here, "cache.html"), html);
  console.log(`wrote cache.html (${(html.length / 1024).toFixed(1)} KB)`);
}
