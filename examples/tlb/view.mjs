import { narrate, readout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, VM, PHASES, PAGES, OFFSET_BITS, VPN_BITS, PFN_BITS } from "./model.mjs";

const GLOSSARY = {
  "virtual address": "The address a program uses. Every process has its own; the hardware translates it to a physical address on each access.",
  vpn: "Virtual page number: the high bits of a virtual address, saying which 4 KiB page it is in.",
  offset: "The low 12 bits: which byte inside the 4 KiB page. Translation never changes them.",
  frame: "A 4 KiB slot of physical memory that can hold one page.",
  pfn: "Physical frame number: which frame of physical memory holds the page.",
  tlb: "Translation lookaside buffer: a tiny cache of recent vpn → pfn translations, checked on every access.",
  "page table": "The table in memory, one entry per virtual page, that says which frame holds each page, if any.",
  "page walk": "Reading the page table in memory to find a translation the TLB did not have. It costs an extra memory access.",
  "page fault": "The page table entry is not valid: the page is not in memory. The CPU traps to the operating system to bring it in.",
  lru: "Least recently used: when the TLB is full, replace the entry that was used longest ago.",
  "temporal locality": "A program tends to reuse the addresses, and so the pages, it used recently.",
};

const hex = (v, d) => "0x" + v.toString(16).toUpperCase().padStart(d, "0");
const bits = (v, n) => v.toString(2).padStart(n, "0");
const vh = (v) => hex(v, 1);

function main() {
  const root = document.querySelector(".sw-card");
  const result = run();
  const A = result.accesses;

  const access = document.getElementById("access");
  const field = (id) => [...document.querySelectorAll(`#${id} .field`)].map((f) => ({ f, bits: f.querySelector(".bits"), val: f.querySelector(".val") }));
  const [vVpn, vOff] = field("va");
  const [pPfn, pOff] = field("pa");

  const tlbBody = document.querySelector("#tlb tbody");
  const tlbRows = Array.from({ length: VM.tlbEntries }, (_, k) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>${k}</th><td class="ok"></td><td class="vpn"></td><td class="pfn"></td><td class="lru"></td>`;
    tlbBody.appendChild(tr);
    return { tr, ok: tr.querySelector(".ok"), vpn: tr.querySelector(".vpn"), pfn: tr.querySelector(".pfn"), lru: tr.querySelector(".lru") };
  });

  const ptBody = document.querySelector("#pt tbody");
  const ptRows = Array.from({ length: PAGES }, (_, v) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>${vh(v)}</th><td class="ok"></td><td class="pfn"></td><td class="use"></td>`;
    ptBody.appendChild(tr);
    return { tr, ok: tr.querySelector(".ok"), pfn: tr.querySelector(".pfn"), use: tr.querySelector(".use") };
  });
  const free = document.getElementById("free");

  const list = document.getElementById("list");
  const items = A.map((a) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="ad"></span><span class="nm"></span><span class="hm"></span>`;
    li.querySelector(".ad").textContent = hex(a.va, 4);
    li.querySelector(".nm").textContent = a.note;
    list.appendChild(li);
    return { li, hm: li.querySelector(".hm") };
  });

  const code = [...document.querySelectorAll("#code .row")];
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  function story(a, ph) {
    const v = vh(a.vpn);
    const o = hex(a.offset, 3);
    if (ph === 0) {
      return {
        what: `[[Virtual address]] ${hex(a.va, 4)} (${a.note}): the top ${VPN_BITS} bits are the [[vpn]] ${v}, the low ${OFFSET_BITS} bits the [[offset]] ${o}.`,
        why: `A page is ${VM.pageBytes} = 2^${OFFSET_BITS} bytes, so ${OFFSET_BITS} bits pick the byte inside it. Only the page number gets translated.`,
      };
    }
    if (ph === 1) {
      if (a.hit) {
        const was = a.tlbBefore[a.entry].last;
        return {
          what: `TLB entry ${a.entry} holds vpn ${v} → pfn ${a.pfn}: a hit.`,
          why: `Access ${was} used page ${v}, and this one reuses it: [[temporal locality]]. The [[TLB]] answers without touching memory.`,
        };
      }
      const before = A.slice(0, a.k).some((b) => b.vpn === a.vpn);
      return {
        what: `None of the ${VM.tlbEntries} valid entries holds vpn ${v}: a TLB miss.`,
        why: before
          ? `Page ${v} was translated before, but its entry was evicted: ${VM.tlbEntries} entries are too few for every page in use.`
          : `This is the first access to page ${v}, so no translation for it can be cached yet.`,
      };
    }
    if (ph === 2) {
      if (a.hit) {
        return {
          what: `Hit: no [[page walk]]. Entry ${a.entry} is now the most recently used.`,
          why: "Recording the time of each use is what lets [[LRU]] pick a victim later.",
        };
      }
      const ev = a.evicted;
      const fill = ev ? `It replaces entry ${a.entry} (vpn ${vh(ev.vpn)}, unused since access ${ev.last}, the [[LRU]] one).` : `It goes into empty entry ${a.entry}.`;
      if (a.fault) {
        return {
          what: `Page table entry ${v} is not valid: a [[page fault]]. The OS loads page ${v} into free [[frame]] ${a.frame} and marks it valid. ${fill}`,
          why: "The page was never loaded into memory. After the OS fills the entry, the access retries and translates normally.",
        };
      }
      return {
        what: `[[Page walk]]: entry ${v} in the [[page table]] is valid, [[pfn]] ${a.pfn}. ${fill}`,
        why: "The walk is an extra memory access. Caching its answer means the next access to this page hits.",
      };
    }
    return {
      what: `Physical address = pfn ${a.pfn} followed by offset ${o} = ${hex(a.pa, 4)}.`,
      why: "The offset is copied unchanged: a page and a frame have the same size, so byte n of the page is byte n of the frame.",
    };
  }

  function render(s) {
    const a = A[s.step];
    const ph = s.phase;
    const tlb = ph < 2 ? a.tlbBefore : a.tlbAfter;
    const pt = ph < 2 ? a.ptBefore : a.ptAfter;
    const fr = ph < 2 ? a.freeBefore : a.freeAfter;

    access.textContent = `access ${a.k + 1} · ${a.note} · ${hex(a.va, 4)}`;
    vVpn.bits.textContent = bits(a.vpn, VPN_BITS);
    vVpn.val.textContent = vh(a.vpn);
    vOff.bits.textContent = bits(a.offset, OFFSET_BITS);
    vOff.val.textContent = hex(a.offset, 3);
    const formed = ph === 3;
    pPfn.bits.textContent = ph >= 2 ? bits(a.pfn, PFN_BITS) : "?";
    pPfn.val.textContent = ph >= 2 ? String(a.pfn) : "";
    pOff.bits.textContent = formed ? bits(a.offset, OFFSET_BITS) : "";
    pOff.val.textContent = formed ? `${hex(a.offset, 3)} → ${hex(a.pa, 4)}` : "";
    pPfn.f.className = "field f-pfn" + (ph < 2 ? " wait" : "") + (ph === 2 || formed ? " on" : "");
    pOff.f.className = "field f-off" + (formed ? " on" : "");
    vVpn.f.className = "field f-vpn" + (ph === 0 || ph === 1 ? " on" : "");
    vOff.f.className = "field f-off" + (ph === 0 ? " on" : "");

    tlbRows.forEach((row, k) => {
      const e = tlb[k];
      const lru = tlb.every((x) => x.valid) && tlb.reduce((m, x, i) => (x.last < tlb[m].last ? i : m), 0) === k;
      const filled = ph >= 2 && !a.hit && k === a.entry;
      row.ok.textContent = e.valid ? "1" : "0";
      row.vpn.textContent = filled && a.evicted ? `${vh(a.evicted.vpn)} → ${vh(e.vpn)}` : e.valid ? vh(e.vpn) : "–";
      row.pfn.textContent = filled && a.evicted ? `${a.evicted.pfn} → ${e.pfn}` : e.valid ? String(e.pfn) : "–";
      row.lru.textContent = e.valid ? `#${e.last}${lru ? " · LRU" : ""}` : "";
      let cls = "";
      if (ph >= 1 && k === a.entry && a.hit) cls = "match";
      else if (ph === 1 && e.valid) cls = "nomatch";
      if (filled) cls = "fill";
      row.tr.className = cls;
    });

    ptRows.forEach((row, v) => {
      const p = pt[v];
      row.ok.textContent = p.valid ? "1" : "0";
      const faulting = ph === 2 && a.fault && v === a.vpn;
      row.pfn.textContent = faulting ? `– → ${p.pfn}` : p.valid ? String(p.pfn) : "–";
      row.use.textContent = p.use ? (p.valid ? p.use : `${p.use}, on disk`) : "";
      let cls = p.use ? "" : "none";
      if (ph === 2 && !a.hit && v === a.vpn) cls = a.fault ? "fault" : "walk";
      row.tr.className = cls;
    });
    free.innerHTML = `free frames: <b>${fr.length ? fr.join(", ") : "none"}</b>${ph === 2 && a.fault ? ` · frame ${a.frame} → page ${vh(a.vpn)}` : ""}`;

    items.forEach((it, k) => {
      const done = k < s.step || (k === s.step && ph >= 1);
      const ak = A[k];
      const tag = ak.hit ? "hit" : ak.fault && (k < s.step || ph >= 2) ? "fault" : "miss";
      it.hm.textContent = done ? tag : "";
      it.li.className = (k === s.step ? "now " : "") + (done ? tag : "");
    });

    const text = [
      `${hex(a.va, 4)} → vpn ${vh(a.vpn)}, offset ${hex(a.offset, 3)}`,
      a.hit ? `hit: entry ${a.entry}` : "miss",
      a.hit ? "no walk" : a.fault ? `fault: page ${vh(a.vpn)} → frame ${a.frame}; entry ${a.entry}` : `pte ${vh(a.vpn)} → pfn ${a.pfn}; entry ${a.entry}`,
      `pa = ${hex(a.pa, 4)}`,
    ];
    code.forEach((row, k) => {
      row.classList.toggle("on", k === ph);
      vals[k].textContent = k <= ph ? text[k] : "";
    });

    narrate(say, story(a, ph), GLOSSARY);

    const counted = s.step + (ph >= 1 ? 1 : 0);
    const prev = counted ? A[counted - 1] : null;
    const hits = prev ? prev.hits : 0;
    const faults = ph >= 2 ? a.faults : s.step ? A[s.step - 1].faults : 0;
    readout(out, [
      `access ${s.step + 1}/${A.length}`,
      `${hits} TLB hits`,
      `${counted - hits} misses`,
      `hit rate ${counted ? Math.round((100 * hits) / counted) : 0}%`,
      `${faults} page fault${faults === 1 ? "" : "s"}`,
    ]);
  }

  render.facts = (s) => {
    const a = A[s.step];
    const facts = [
      { node: vVpn.val, text: vh(Math.floor(a.va / VM.pageBytes)), what: "vpn of the address" },
      { node: out, text: `${A.slice(0, s.step + (s.phase >= 1 ? 1 : 0)).filter((x) => x.hit).length} TLB hits`, what: "TLB hit count" },
    ];
    if (s.phase === 3) facts.push({ node: pOff.val, text: hex(a.pfn * VM.pageBytes + (a.va % VM.pageBytes), 4), what: "physical address" });
    if (s.phase >= 2) facts.push({ node: tlbRows[a.entry].vpn, text: vh(a.vpn), what: "vpn in the TLB entry used" });
    return facts;
  };

  createPlayer({
    root,
    steps: A.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 4, detail: true },
    ],
    render,
    tour: { explainSteps: 3, fastSpeed: 1, hold: 3000 },
  });
}
