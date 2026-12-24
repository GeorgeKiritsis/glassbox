import { readTokens, narrate, createCode, readout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { createScene } from "./scene.mjs";
import { run, CACHE, LAYOUTS, PHASES, OFFSET_BITS, INDEX_BITS, TAG_BITS } from "./model.mjs";

const GLOSSARY = {
  tag: "The high bits of an address. Stored next to each line, they say which part of memory the line holds.",
  index: "The middle bits of an address. They pick the one set where the line may live.",
  offset: "The low bits of an address: which byte inside the 16-byte line.",
  set: "A group of ways. A line can only live in the set its index picks, but in any way of that set.",
  way: "One slot in a set that holds one line, with its tag, a valid bit and a dirty bit.",
  lru: "Least recently used: on a miss in a full set, evict the line that was used longest ago.",
  dirty: "The line was written while in the cache, so memory is out of date until it is written back.",
  "compulsory miss": "The first access to a line always misses: it has never been in the cache.",
  "conflict miss": "The line was in the cache before but was evicted because too many lines map to the same set.",
  "spatial locality": "Programs tend to use addresses close to ones they just used, like the next element of an array.",
};

const hex = (v, d = 3) => "0x" + v.toString(16).toUpperCase().padStart(d, "0");
const bits = (v, n) => v.toString(2).padStart(n, "0");
const owner = (line) => {
  for (const [name, base] of Object.entries(current.L)) {
    if (name === "label") continue;
    const i = (line - base) / CACHE.wordBytes;
    if (i >= 0 && i < CACHE.n) return `${name}[${i}..${Math.min(CACHE.n - 1, i + CACHE.lineBytes / CACHE.wordBytes - 1)}]`;
  }
  return "";
};
let current = null;

function main() {
  const root = document.querySelector(".sw-card");
  let layout = "apart";
  let result = run(layout);
  current = { L: LAYOUTS[layout] };

  const addrEl = document.getElementById("addr");
  const parts = { tag: addrEl.querySelector(".tag"), index: addrEl.querySelector(".index"), offset: addrEl.querySelector(".offset") };
  const access = document.getElementById("access");

  const tokens = ["card", "ink", "pos", "neg", "c3"];
  let T = readTokens(tokens);
  const scene = createScene(document.getElementById("scene"));

  const tbody = document.querySelector("#cache tbody");
  const cells = [];
  for (let s = 0; s < CACHE.sets; s++) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th>set ${s}</th>` + Array.from({ length: CACHE.ways }, () => `<td><span class="vd"></span><span class="tg"></span><span class="ln"></span><span class="lru"></span></td>`).join("");
    tbody.appendChild(tr);
    cells.push({ tr, ways: [...tr.querySelectorAll("td")].map((td) => ({ td, vd: td.querySelector(".vd"), tg: td.querySelector(".tg"), ln: td.querySelector(".ln"), lru: td.querySelector(".lru") })) });
  }

  const list = document.getElementById("list");
  let items = [];
  function buildList() {
    list.textContent = "";
    items = result.accesses.map((a) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="no">${a.k + 1}</span><span class="op"></span><span class="nm"></span><span class="ad"></span><span class="hm"></span>`;
      li.querySelector(".op").textContent = a.op === "load" ? "load" : "store";
      li.querySelector(".nm").textContent = a.name;
      li.querySelector(".ad").textContent = hex(a.addr);
      list.appendChild(li);
      return { li, hm: li.querySelector(".hm") };
    });
  }
  buildList();

  const layoutBtns = [...document.querySelectorAll("[data-layout]")];
  const code = createCode();
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  function story(a, ph) {
    const t = hex(a.tag, 2);
    const culprit = result.accesses.findLast((x) => x.k < a.k && x.evicted && x.evicted.line === a.line);
    if (ph === 0) {
      return {
        what: `${a.op === "load" ? "Load" : "Store"} ${a.name} at ${hex(a.addr)}. Its ${TAG_BITS} high bits are the [[tag]] ${t}, the next ${INDEX_BITS} the [[index]] ${a.index}, the low ${OFFSET_BITS} the [[offset]] ${a.offset}.`,
        why: `A ${CACHE.lineBytes}-byte line needs ${OFFSET_BITS} offset bits and ${CACHE.sets} sets need ${INDEX_BITS} index bits. Whatever is left is the tag.`,
      };
    }
    if (ph === 1) {
      return {
        what: `Index ${a.index} picks [[set]] ${a.index}. Only its ${CACHE.ways} [[ways|way]] can hold this line.`,
        why: `That is what ${CACHE.ways}-way set-associative means: the lookup compares ${CACHE.ways} tags, not every line in the cache.`,
      };
    }
    if (ph === 2) {
      if (a.hit) {
        return {
          what: `Way ${a.way} is valid and its tag is ${t}: a hit.`,
          why: a.loadedBy === a.k
            ? "The line is already here."
            : `The whole line was loaded by access ${a.loadedBy + 1} (${result.accesses[a.loadedBy].name}). Its neighbours came along for free: [[spatial locality]].`,
        };
      }
      return {
        what: `No valid way in set ${a.index} has tag ${t}: a miss.`,
        why: a.kind === "compulsory"
          ? `A [[compulsory miss]]: no access has touched this line before.`
          : `A [[conflict miss]]: the line was here until access ${culprit.k + 1} (${culprit.name}) pushed it out. ${CACHE.ways + 1} lines are competing for the ${CACHE.ways} ways of set ${a.index}.`,
      };
    }
    if (ph === 3) {
      if (a.hit) {
        return {
          what: `${a.op === "load" ? "Read" : "Write"} the word at offset ${a.offset} of way ${a.way}${a.op === "store" ? " and mark the line [[dirty]]" : ""}. Memory is not touched.`,
          why: "This is the point of a cache: most accesses are served from it without the long trip to memory.",
        };
      }
      const ev = a.evicted;
      const again = ev && result.accesses.find((x) => x.k > a.k && x.line === ev.line);
      const range = `${hex(a.line)}–${hex(a.line + CACHE.lineBytes - 1)}`;
      return {
        what: ev
          ? `Set ${a.index} is full. Evict way ${a.way}, the [[LRU]] line (tag ${hex(ev.tag, 2)}, ${owner(ev.line)})${ev.dirty ? ", which is [[dirty]], so it is written back first" : ", never written, so nothing to write back"}. Then load ${range} into it.`
          : `Way ${a.way} is empty: load the line ${range} (${owner(a.line)}) into it${a.op === "store" ? ", then write the word and mark it dirty" : ""}.`,
        why: ev
          ? `LRU bets that the line used longest ago will not be needed soon. ${again ? `Here it loses: access ${again.k + 1} (${again.name}) needs that line again.` : "Here it wins: the loop never uses that line again."}`
          : `The whole ${CACHE.lineBytes}-byte line comes in, so the next ${CACHE.lineBytes / CACHE.wordBytes - 1} words of the array will hit.`,
      };
    }
    return {
      what: `Way ${a.way} is now the most recently used in set ${a.index}, so way ${1 - a.way} becomes the LRU.`,
      why: `With ${CACHE.ways} ways, one bit per set is enough to remember which way to evict next.`,
    };
  }

  function render(s) {
    const A = result.accesses;
    const a = A[s.step];
    const ph = s.phase;
    const state = ph < 3 ? a.before : a.after;

    parts.tag.textContent = bits(a.tag, TAG_BITS);
    parts.index.textContent = bits(a.index, INDEX_BITS);
    parts.offset.textContent = bits(a.offset, OFFSET_BITS);
    addrEl.querySelector(".tagv").textContent = hex(a.tag, 2);
    addrEl.querySelector(".indexv").textContent = String(a.index);
    addrEl.querySelector(".offsetv").textContent = String(a.offset);
    access.textContent = `${a.op} ${a.name} · ${hex(a.addr)}`;

    cells.forEach((row, si) => {
      const set = state[si];
      row.tr.className = ph >= 1 && si === a.index ? "pick" : "";
      row.ways.forEach((c, w) => {
        const way = set.ways[w];
        const here = ph >= 1 && si === a.index;
        const evicting = here && !a.hit && w === a.way && ph === 3 && a.evicted;
        c.vd.textContent = way.valid ? (way.dirty ? "V D" : "V") : "–";
        c.tg.textContent = evicting ? `${hex(a.evicted.tag, 2)} → ${hex(a.tag, 2)}` : way.valid ? hex(way.tag, 2) : "empty";
        c.ln.textContent = way.valid ? owner((way.tag << (OFFSET_BITS + INDEX_BITS)) | (si << OFFSET_BITS)) : "";
        c.lru.textContent = way.valid && set.lru === w && set.ways.every((x) => x.valid) ? "LRU" : "";
        let cls = "";
        if (here && ph === 2) cls = a.hit && w === a.way ? "match" : way.valid ? "nomatch" : "";
        if (here && ph >= 3 && w === a.way) cls = a.hit ? "match" : "fill";
        c.td.className = cls;
      });
    });

    items.forEach((it, k) => {
      const done = k < s.step || (k === s.step && ph >= 2);
      const ak = A[k];
      it.hm.textContent = done ? (ak.hit ? "hit" : "miss") : "";
      it.li.className = (k === s.step ? "now " : "") + (done ? (ak.hit ? "hit" : "miss") : "");
    });
    const li = items[s.step].li;
    if (li.offsetTop < list.scrollTop || li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = li.offsetTop - list.clientHeight / 2;
    }

    layoutBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layout === layout)));

    const t = hex(a.tag, 2);
    const text = [
      `${hex(a.addr)} → tag ${t}, index ${a.index}, offset ${a.offset}`,
      `set ${a.index}`,
      a.hit ? `way ${a.way} matches` : "no match",
      a.hit ? `hit: way ${a.way}` : a.evicted ? `tag ${hex(a.evicted.tag, 2)} out${a.evicted.dirty ? " (write back)" : ""}, tag ${t} in` : `tag ${t} into way ${a.way}`,
      `LRU = way ${1 - a.way}`,
    ];
    code.show(ph, text.map((t, n) => n <= ph && t));

    if (!s.narrow) scene.render(layout, a, ph, s.frac, T);
    narrate(say, story(a, ph), GLOSSARY);

    const counted = s.step + (ph >= 2 ? 1 : 0);
    const hits = A.slice(0, counted).filter((x) => x.hit).length;
    const misses = counted - hits;
    readout(out, [
      `access ${s.step + 1}/${A.length}`,
      `${hits} hits`,
      `${misses} misses`,
      `hit rate ${counted ? Math.round((100 * hits) / counted) : 0}%`,
    ]);
  }

  render.facts = (s) => {
    const A = result.accesses;
    const a = A[s.step];
    const counted = s.step + (s.phase >= 2 ? 1 : 0);
    const prevAcc = counted ? A[counted - 1] : null;
    const facts = [
      { node: out, text: `${prevAcc ? prevAcc.hits : 0} hits`, what: "hit count" },
      { node: addrEl.querySelector(".tagv"), text: hex(a.addr >> (OFFSET_BITS + INDEX_BITS), 2), what: "tag of the address" },
    ];
    if (s.phase >= 3) facts.push({ node: cells[a.index].ways[a.way].tg, text: hex(a.tag, 2), what: "tag stored in the chosen way" });
    if (s.phase >= 3 && !s.narrow) facts.push({ node: scene.tagText(a.index, a.way), text: a.tag.toString(16).toUpperCase().padStart(2, "0"), what: "tag drawn on the chosen way" });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(tokens);
  };

  document.querySelector(".layouts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-layout]");
    if (!b || b.dataset.layout === layout) return;
    layout = b.dataset.layout;
    result = run(layout);
    current = { L: LAYOUTS[layout] };
    buildList();
    player.reload(result.accesses.length);
  });

  const player = createPlayer({
    root,
    steps: result.accesses.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 5, detail: true },
    ],
    render,
    tour: { explainSteps: 4, fastSpeed: 1, hold: 3000 },
  });
}
