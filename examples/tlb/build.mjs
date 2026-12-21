import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { page, inline, checked } from "../../kit/figure.mjs";
import { run, split, initialTable, initialFree, ACCESSES, VM, PAGES, OFFSET_BITS, VPN_BITS, PFN_BITS } from "./model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const kit = join(here, "../../kit");

function translate() {
  const frameOf = new Map(initialTable().filter((p) => p.valid).map((p) => [p.vpn, p.pfn]));
  const free = initialFree();
  const out = [];
  for (const { va } of ACCESSES) {
    const page = Math.floor(va / VM.pageBytes);
    let fault = false;
    if (!frameOf.has(page)) {
      fault = true;
      frameOf.set(page, free.shift());
    }
    out.push({ pa: frameOf.get(page) * VM.pageBytes + (va % VM.pageBytes), fault });
  }
  return out;
}

function lruList() {
  const frameOf = new Map(initialTable().filter((p) => p.valid).map((p) => [p.vpn, p.pfn]));
  const free = initialFree();
  const list = [];
  const out = [];
  for (const { va } of ACCESSES) {
    const page = Math.floor(va / VM.pageBytes);
    const at = list.findIndex((e) => e.page === page);
    const hit = at >= 0;
    let entry;
    if (hit) entry = list.splice(at, 1)[0];
    else {
      if (!frameOf.has(page)) frameOf.set(page, free.shift());
      if (list.length === VM.tlbEntries) list.shift();
      entry = { page, frame: frameOf.get(page) };
    }
    list.push(entry);
    out.push({ hit, contents: list.map((e) => `${e.page}:${e.frame}`).sort().join(" ") });
  }
  return out;
}

function check() {
  const fails = [];
  const fail = (m) => {
    if (!fails.includes(m)) fails.push(m);
  };
  const r = run();
  const ref = translate();
  r.accesses.forEach((a, k) => {
    if (a.pa !== ref[k].pa) fail(`access ${k + 1}: physical address ${a.pa} differs from the direct translation ${ref[k].pa}`);
    if (a.fault !== ref[k].fault) fail(`access ${k + 1}: page fault differs`);
    const { vpn, offset } = split(a.va);
    if (((vpn << OFFSET_BITS) | offset) !== a.va) fail(`access ${k + 1}: address does not split and rejoin`);
    if ((a.pa & (VM.pageBytes - 1)) !== offset) fail(`access ${k + 1}: offset changed in translation`);
  });
  console.log(`physical addresses: all ${ACCESSES.length} equal a direct page-table translation without the TLB (division, not bit masks)`);

  const lru = lruList();
  const seq = r.accesses.map((a) => (a.hit ? "H" : "M")).join("");
  r.accesses.forEach((a, k) => {
    if (a.hit !== lru[k].hit) fail(`access ${k + 1}: hit or miss differs from the reference`);
    const mine = a.tlbAfter.filter((e) => e.valid).map((e) => `${e.vpn}:${e.pfn}`).sort().join(" ");
    if (mine !== lru[k].contents) fail(`access ${k + 1}: TLB contents differ from the reference`);
    for (const e of a.tlbAfter) if (e.valid && a.ptAfter[e.vpn].pfn !== e.pfn) fail(`access ${k + 1}: a TLB entry disagrees with the page table`);
  });
  console.log(`TLB: hits and misses ${seq} and the contents after every access equal an independent LRU list (move to back, evict the front)`);
  console.log(`TLB entries: every valid entry agrees with the page table after every access`);

  const touched = new Set(ACCESSES.map((a) => split(a.va).vpn));
  const absent = [...touched].filter((v) => !initialTable()[v].valid).length;
  if (r.faults !== absent) fail(`faults (${r.faults}) should equal pages touched but not present (${absent})`);
  if (r.hits + r.misses !== ACCESSES.length) fail("hits + misses should equal accesses");
  console.log(`counts: ${r.hits} hits, ${r.misses} misses, ${r.faults} page fault${r.faults === 1 ? "" : "s"} (one per page touched that was not in memory)`);

  const again = JSON.stringify(run()) === JSON.stringify(run());
  console.log(`determinism: ${again ? "two runs identical" : "runs differ"}`);
  if (!again) fail("determinism");
  if (fails.length) {
    for (const f of fails) console.log("  ✗ " + f);
    console.log("check failed");
    return false;
  }
  console.log("check passed");
  return true;
}

const CODE = [
  `vpn, offset ← va >> ${OFFSET_BITS}, va & 0x${(VM.pageBytes - 1).toString(16).toUpperCase()}`,
  "entry ← the valid TLB entry whose vpn matches",
  "if none: pte ← page_table[vpn] (fault if invalid); TLB[LRU] ← pte",
  `pa ← pfn << ${OFFSET_BITS} | offset`,
];

const body = `<div class="vm">
  <div class="sw-panel addr-panel"><span class="sw-plabel">address</span>
    <div class="access" id="access"></div>
    <div class="arow"><span class="alabel">virtual</span><div id="va" class="addr">
      <div class="field f-vpn"><span class="bits"></span><span class="name">vpn</span><span class="val"></span></div>
      <div class="field f-off"><span class="bits"></span><span class="name">offset</span><span class="val"></span></div>
    </div></div>
    <div class="arow"><span class="alabel">physical</span><div id="pa" class="addr">
      <div class="field f-pfn"><span class="bits"></span><span class="name">pfn</span><span class="val"></span></div>
      <div class="field f-off"><span class="bits"></span><span class="name">offset</span><span class="val"></span></div>
    </div></div>
  </div>
  <div class="sw-panel tlb-panel"><span class="sw-plabel">TLB · ${VM.tlbEntries} entries · LRU</span>
    <table id="tlb"><thead><tr><th></th><th>valid</th><th>vpn</th><th>pfn</th><th>last use</th></tr></thead><tbody></tbody></table>
    <p class="sw-say" id="say" aria-live="polite"></p>
  </div>
  <div class="sw-panel pt-panel"><span class="sw-plabel">page table · ${PAGES} entries</span>
    <table id="pt"><thead><tr><th>vpn</th><th>valid</th><th>pfn</th><th></th></tr></thead><tbody></tbody></table>
    <div class="free" id="free"></div>
  </div>
  <div class="sw-panel list-panel"><span class="sw-plabel">accesses</span><ol id="list"></ol></div>
  <div class="sw-panel code-panel"><span class="sw-plabel">translate(va)</span><div id="code">${CODE.map((c) => `<div class="row"><code>${c}</code><span class="v"></span></div>`).join("")}</div></div>
</div>`;

const css = `
.vm { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 0.85fr); grid-template-areas: "addr pt list" "tlb pt list" "code code code"; gap: 14px; }
.addr-panel { grid-area: addr; padding: 34px 16px 16px; } .tlb-panel { grid-area: tlb; padding-top: 34px; } .pt-panel { grid-area: pt; padding: 34px 12px 12px; } .list-panel { grid-area: list; padding-top: 34px; } .code-panel { grid-area: code; }
.access { font: 600 14px ui-monospace, "SF Mono", Menlo, monospace; margin-bottom: 12px; }
.arow { display: grid; grid-template-columns: 8.5ch minmax(0, 1fr); align-items: center; gap: 8px; margin-top: 8px; }
.alabel { font: 600 11.5px ui-monospace, Menlo, monospace; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); }
.addr { display: flex; gap: 6px; font-family: ui-monospace, "SF Mono", Menlo, monospace; }
.field { display: grid; justify-items: center; gap: 4px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); transition: background .25s, border-color .25s; }
.field .bits { font-size: 19px; font-weight: 700; letter-spacing: .1em; min-height: 1.3em; }
.field .name { font-size: 11.5px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); }
.field .val { font-size: 13px; min-height: 1.3em; }
.f-vpn, .f-pfn { flex: 1.6; background: color-mix(in srgb, var(--pos) 13%, var(--card)); }
.f-off { flex: 4; background: color-mix(in srgb, var(--neg) 12%, var(--card)); }
.f-pfn.wait { background: var(--card); border-style: dashed; }
.field.on { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
#tlb { width: calc(100% - 24px); margin: 6px 12px 12px; border-collapse: collapse; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#tlb th, #tlb td { text-align: left; padding: 8px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
#tlb thead th { color: var(--muted); font-weight: 600; }
#tlb tbody th { color: var(--muted); font-weight: 600; }
#tlb td.vpn { font-weight: 700; }
#tlb td.lru { color: var(--muted); }
#tlb tr.match { background: color-mix(in srgb, var(--accent) 18%, var(--card)); }
#tlb tr.nomatch td.vpn { color: var(--muted); }
#tlb tr.fill { background: var(--hl); }
#pt { width: 100%; border-collapse: collapse; font: 12px/1.1 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#pt th, #pt td { text-align: left; padding: 3.5px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
#pt thead th { color: var(--muted); font-weight: 600; }
#pt td.use { color: var(--muted); }
#pt tr.none td, #pt tr.none th { color: var(--muted); }
#pt tr.walk { background: color-mix(in srgb, var(--accent) 18%, var(--card)); }
#pt tr.fault { background: color-mix(in srgb, var(--pos) 22%, var(--card)); }
#pt tr.walk th, #pt tr.fault th, #pt tr.walk td, #pt tr.fault td { color: var(--ink); }
.free { margin: 10px 2px 0; font: 12px ui-monospace, Menlo, monospace; color: var(--muted); }
.free b { color: var(--ink); }
#list { list-style: none; margin: 0; padding: 0 8px 10px; font: 12.5px/1.2 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#list li { display: grid; grid-template-columns: 6.5ch 1fr 5ch; gap: 8px; padding: 5px 8px; border-radius: 6px; }
#list .nm { color: var(--muted); }
#list li.now { background: var(--hl); }
#list .hm { border-radius: 4px; text-align: center; font-weight: 700; }
#list li.hit .hm { background: color-mix(in srgb, var(--accent) 22%, var(--card)); }
#list li.miss .hm { background: color-mix(in srgb, var(--pos) 24%, var(--card)); }
#list li.fault .hm { background: color-mix(in srgb, var(--pos) 24%, var(--card)); box-shadow: inset 0 0 0 1.5px var(--pos); }
.code-panel #code { padding: 34px 10px 10px; font: 12.5px/1.45 ui-monospace, "SF Mono", Menlo, monospace; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 3px 8px; border-radius: 6px; transition: background .25s; }
.row.on { background: var(--hl); }
.row.on .v { color: var(--ink); }
.row code { font: inherit; white-space: pre; }
.row .v { color: var(--muted); font-size: 12px; white-space: nowrap; }
@media (max-width: 820px) {
  .vm { grid-template-columns: minmax(0, 1fr); grid-template-areas: "addr" "tlb" "pt" "list" "code"; }
  .arow { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .field { padding: 6px; } .field .bits { font-size: 14px; letter-spacing: .04em; }
  #tlb { width: calc(100% - 12px); margin: 4px 6px 10px; }
  #tlb th, #tlb td { padding: 7px 5px; }
  .row { flex-direction: column; gap: 0; }
  .row code { white-space: pre-wrap; }
  .row .v { white-space: normal; }
}
`;

const checks = checked(check);
const script = inline([join(here, "model.mjs"), join(kit, "draw.mjs"), join(kit, "player.mjs"), join(here, "view.mjs")]) + "\nmain();";
const html = page({
  title: "TLB and page table",
  fig: "Fig 11",
  heading: "Address translation through a TLB, one access at a time",
  intro: { title: "Twelve virtual addresses become physical ones.", text: "Each access splits off its page number, looks it up in a 4-entry TLB, walks the page table on a miss, and joins the frame number to the offset. Watch the heap page fault." },
  hint: "<kbd>space</kbd> play · <kbd>←</kbd><kbd>→</kbd> one phase · <kbd>⇧</kbd> whole access",
  hintTouch: "tap ▶ to play, ◀ ▶︎| to step, drag to scrub",
  legend: [
    { color: "var(--pos)", label: "page and frame numbers · a miss · a page fault" },
    { color: "var(--neg)", label: "offset bits, copied unchanged" },
    { color: "var(--accent)", label: "the entry in use · a hit" },
  ],
  caption: `A ${VM.vaBits}-bit virtual address space with ${VM.pageBytes / 1024} KiB pages: a ${VPN_BITS}-bit virtual page number (vpn) and a ${OFFSET_BITS}-bit offset, so a single-level page table of ${PAGES} entries. Physical memory has ${VM.frames} frames of ${VM.pageBytes / 1024} KiB (${PFN_BITS}-bit frame numbers, ${PFN_BITS + OFFSET_BITS}-bit physical addresses); frame 0 belongs to the kernel. A fully associative TLB of ${VM.tlbEntries} entries with LRU replacement sits in front of the page table. The ${ACCESSES.length} accesses touch code, an array that crosses a page boundary, the stack and a heap page that is not in memory yet. On a page fault the OS is modelled in one step: it takes the lowest free frame, loads the page into it, marks the entry valid and the access retries; disk time, dirty bits and permission bits are left out. <code>build.mjs --check</code> recomputes every physical address straight from the page table without the TLB, replays the TLB on an independent LRU list and compares every hit, miss and the TLB contents after each access, and checks that every TLB entry agrees with the page table.`,
  about: {
    lead: `Twelve virtual addresses are translated to physical ones through a ${VM.tlbEntries}-entry TLB in front of a single-level page table. The accesses have locality, so most pages are reused soon; one of them lands on a heap page that is not in memory and causes a page fault.`,
    proof: "<p><code>build.mjs --check</code> recomputes every physical address straight from the page table without the TLB, using division instead of bit masks. It replays the TLB on an independent LRU list (move to the back on use, evict the front) and compares every hit and miss and the TLB contents after each access, and it checks that every TLB entry agrees with the page table and that there is one fault per page touched that was not in memory.</p>",
    facts: [
      ["virtual address", `${VM.vaBits} bits`],
      ["page size", `${VM.pageBytes / 1024} KiB · ${OFFSET_BITS}-bit offset`],
      ["page table", `${PAGES} entries, one level`],
      ["physical memory", `${VM.frames} frames · ${PFN_BITS + OFFSET_BITS}-bit addresses`],
      ["TLB", `${VM.tlbEntries} entries · fully associative · LRU`],
      ["result", `${run().hits} hits · ${run().misses} misses · ${run().faults} fault`],
    ],
    phases: [
      ["Split", `The top ${VPN_BITS} bits of the virtual address are the page number (vpn), the low ${OFFSET_BITS} bits the offset inside the page.`],
      ["Look up the TLB", "Compare the vpn with every valid TLB entry at once. A match is a hit and gives the frame number straight away."],
      ["Walk the page table, or fault", "On a miss, read the page table entry for the vpn. If it is valid, copy it into the TLB, replacing the least recently used entry. If not, it is a page fault: the OS loads the page into a free frame first."],
      ["Form the physical address", "Put the frame number in front of the unchanged offset."],
    ],
    read: ["The address panel shows the bits: the page number changes in translation, the offset is copied across.", "The access list on the right marks each access hit, miss or fault once it has been looked up."],
    sections: [
      { title: "The accesses", html: `<pre>${run().accesses.map((a) => `${String(a.k + 1).padStart(2)}  0x${a.va.toString(16).toUpperCase().padStart(4, "0")}  ${a.note.padEnd(8)} ${a.hit ? "hit" : a.fault ? "page fault" : "miss"}`).join("\n")}</pre><p>Page 0x1 holds code, 0x4 and 0x5 the array a, 0x7 the heap (on disk at first) and 0xF the stack. Frame 0 belongs to the kernel.</p>` },
      { title: "Why the offset never changes", note: true, html: `<p>Pages and frames are the same size and aligned, so byte n of a page is byte n of whatever frame holds it. Only the page number is looked up, which is why ${VM.tlbEntries} TLB entries cover ${VM.tlbEntries * VM.pageBytes / 1024} KiB of memory at once.</p>` },
      { title: "Locality, and when it runs out", html: "<p>Accesses 3, 5, 6, 10 and 12 hit because they reuse a page used shortly before. Accesses 9 and 11 miss only because the TLB is full: their pages were translated earlier and evicted, not new.</p>" },
      { title: "What is left out", html: '<ul class="sw-list"><li>Real TLBs hold 64 to a few thousand entries, and real page tables have several levels.</li><li>The OS handles a page fault in one step: no disk time, no eviction from physical memory.</li><li>No dirty, accessed or permission bits, and a single process.</li></ul>' },
    ],
  },
  body,
  css,
  script,
  checks,
  speeds: [{ label: "explain" }, { label: "fast" }],
});
writeFileSync(join(here, "tlb.html"), html);
console.log(`wrote tlb.html (${(html.length / 1024).toFixed(1)} KB)`);
