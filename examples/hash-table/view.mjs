import { el, set, readTokens, mixRgb, css, inkOn, legible, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, hash, SIZE, PHASES } from "./model.mjs";

const GLOSSARY = {
  "hash function": "A function from a key to a number. Here: add up the character codes, then take the remainder mod 11.",
  "home slot": "The slot a key's hash points to. The key goes there if it is free, otherwise further along.",
  collision: "Two different keys want the same slot.",
  "open addressing": "Every key is stored in the table's own slots, not in a list hanging off a slot.",
  "linear probing": "On a collision, try the next slot, then the next, wrapping from the last slot back to 0.",
  probe: "One look at one slot of the table.",
  tombstone: "A marker left where a key was deleted. Lookups step over it as if it were taken; it never ends a search.",
  "load factor": "Keys stored divided by slots. The higher it gets, the longer the probe paths become.",
};

const Op = { insert: "Insert", lookup: "Look up", delete: "Delete" };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const q = (k) => `"${k}"`;
const load = (live) => `${live}/${SIZE} = ${(live / SIZE).toFixed(2)}`;

function main() {
  const root = document.querySelector(".sw-card");
  const names = ["card", "ink", "muted", "line", "pos", "neg", "mid", "accent"];
  let T = readTokens(names);
  const result = run();
  const events = result.events;

  const svg = document.getElementById("table");
  const X0 = 17;
  const W = 57;
  const SW = 51;
  const TOP = 196;
  const SH = 52;
  const sx = (k) => X0 + W * k + W / 2;

  const phaseText = el("text", { x: 16, y: 28, class: "phase" }, svg);
  const opText = el("text", { x: 16, y: 66, class: "op" }, svg);
  const sumText = el("text", { x: 16, y: 96, class: "calc" }, svg);
  const modText = el("text", { x: 16, y: 122, class: "calc" }, svg);
  const gArcs = el("g", {}, svg);
  const gSlots = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const arcs = Array.from({ length: SIZE }, () => ({
    path: el("path", { class: "arc" }, gArcs),
    head: el("polygon", { class: "head" }, gArcs),
  }));
  const slots = Array.from({ length: SIZE }, (_, k) => {
    const g = el("g", { id: "slot" + k }, gSlots);
    const ring = el("rect", { x: sx(k) - SW / 2 - 4, y: TOP - 4, width: SW + 8, height: SH + 8, rx: 9, class: "ring" }, g);
    const box = el("rect", { x: sx(k) - SW / 2, y: TOP, width: SW, height: SH, rx: 6, class: "slot" }, g);
    const key = el("text", { x: sx(k), y: TOP + SH / 2 + 5, class: "key" }, g);
    const idx = el("text", { x: sx(k), y: TOP + SH + 20, class: "idx", text: String(k) }, svg);
    return { ring, box, key, idx };
  });
  const homeTag = el("text", { y: TOP + SH + 42, class: "home", text: "home" }, svg);
  const note = createCallout(svg, gNotes, "note");

  const list = document.getElementById("ops");
  const items = result.results.map((r) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="o"></span><span class="k"></span><span class="r"></span>`;
    li.querySelector(".o").textContent = r.op;
    li.querySelector(".k").textContent = r.key;
    list.appendChild(li);
    return { li, r: li.querySelector(".r") };
  });
  const code = [...document.querySelectorAll("#code .row")];
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const stateAt = (ev, ph) => (ph === 0 ? ev.before : ev.after);
  const lastOf = (n) => events.findLast((e) => e.n === n);
  const brief = (r) =>
    ({
      place: `slot ${r.slot}`,
      found: `slot ${r.slot}`,
      miss: "not found",
      delete: `tomb ${r.slot}`,
      exists: `slot ${r.slot}`,
      full: "full",
    })[r.outcome] + ` · ${r.probes}p`;

  function path(home, slot) {
    const out = [];
    for (let s = home; s !== slot; s = (s + 1) % SIZE) out.push(s);
    return out;
  }

  function story(ev, ph) {
    const st = stateAt(ev, ph);
    if (ev.kind === "hash") {
      if (ph === 0) {
        return {
          what: `${Op[ev.op]} ${q(ev.key)}: add up its character codes, ${ev.codes.join(" + ")} = ${ev.sum}.`,
          why: `A [[hash function]] turns a key into a number. The same key always gives the same number, so a lookup starts where the insert did.`,
        };
      }
      const twin = st.table.find((c) => c.state === "full" && c.key !== ev.key && hash(c.key).home === ev.home);
      return {
        what: `${ev.sum} mod ${SIZE} = ${ev.home}, so ${q(ev.key)} starts at slot ${ev.home}, its [[home slot]].`,
        why: twin
          ? `${q(twin.key)} also hashes to ${ev.home}: different keys can share a home slot. That is a [[collision]].`
          : `mod ${SIZE} folds any number onto the ${SIZE} slots, 0 to ${SIZE - 1}.`,
        call: [[sx(ev.home), TOP], `${ev.sum} mod ${SIZE} = ${ev.home}`],
      };
    }
    const at = [sx(ev.slot), TOP];
    if (ph === 0) {
      if (ev.seen === "empty") {
        return {
          what: `[[Probe]] ${ev.k}: slot ${ev.slot} is empty.`,
          why: ev.op === "insert" ? `An empty slot ends the search: ${q(ev.key)} can go here.` : `Had ${q(ev.key)} been inserted, its insert would have stopped here at the latest, so it cannot be further on.`,
          call: [at, ev.op === "insert" ? "empty → put it here" : "empty → stop"],
        };
      }
      if (ev.seen === "match") {
        return {
          what: `Probe ${ev.k}: slot ${ev.slot} holds ${q(ev.key)}, the key we want.`,
          why: "Keys are compared in full. The hash only says where to start looking.",
          call: [at, `${ev.key} = ${ev.key}`],
        };
      }
      if (ev.seen === "tomb") {
        return {
          what: `Probe ${ev.k}: slot ${ev.slot} holds a [[tombstone]], left when ${q(ev.other)} was deleted.`,
          why: "A tombstone is not empty: a key inserted while the slot was taken may sit further along.",
          call: [at, "tombstone → keep going"],
        };
      }
      return {
        what: `Probe ${ev.k}: slot ${ev.slot} holds ${q(ev.other)}, not ${q(ev.key)}.`,
        why: ev.op === "insert"
          ? `A [[collision]]. In [[open addressing]] every key lives in the table itself, so ${q(ev.key)} must go somewhere else.`
          : `${q(ev.key)} may have been pushed further along when it was inserted, so this does not end the search.`,
        call: [at, `${ev.other} ≠ ${ev.key}`],
      };
    }
    const before = ev.before;
    if (ev.outcome === "next") {
      return {
        what: `Move on to slot (${ev.slot} + 1) mod ${SIZE} = ${ev.next}.`,
        why: ev.next === 0
          ? "[[Linear probing]] wraps around: after the last slot comes slot 0."
          : "[[Linear probing]]: try the next slot until the key or an empty slot turns up.",
      };
    }
    if (ev.outcome === "place") {
      return {
        what: `Put ${q(ev.key)} in slot ${ev.slot} after ${plural(ev.k, "probe")}. [[Load factor]] ${load(before.live)} → ${load(st.live)}.`,
        why: ev.k > 1 ? `A lookup for ${q(ev.key)} will walk the same path from slot ${ev.home} and find it here.` : "It landed in its home slot, so a lookup will find it with one probe.",
      };
    }
    if (ev.outcome === "found") {
      const passed = path(ev.home, ev.slot).map((s) => before.table[s]);
      const tomb = path(ev.home, ev.slot).find((s) => before.table[s].state === "tomb");
      const others = passed.filter((c) => c.state === "full").map((c) => q(c.key));
      return {
        what: `Found ${q(ev.key)} in slot ${ev.slot} after ${plural(ev.k, "probe")}.`,
        why: tomb !== undefined
          ? `The tombstone in slot ${tomb} kept the path open. Had slot ${tomb} been emptied, the search would have stopped there and missed.`
          : ev.k > 1
            ? `It sits ${plural(ev.k - 1, "slot")} past its home ${ev.home} because ${others.join(" and ")} got there first. The probe path finds it anyway.`
            : "It sits in its home slot.",
      };
    }
    if (ev.outcome === "miss") {
      const gone = result.results.some((r, n) => n < ev.n && r.key === ev.key && r.outcome === "delete");
      return {
        what: `Slot ${ev.slot} is empty, so ${q(ev.key)} is not in the table: ${plural(ev.k, "probe")}.`,
        why: gone
          ? `${q(ev.key)} was deleted. Its tombstone no longer matches, and the search ended at the first empty slot.`
          : `Every key with home ${ev.home} sits before the first empty slot after it, so the search can stop.`,
      };
    }
    if (ev.outcome === "delete") {
      const beyond = before.table
        .map((c, s) => ({ c, s }))
        .filter(({ c, s }) => c.state === "full" && path(hash(c.key).home, s).includes(ev.slot));
      const b = beyond[0];
      return {
        what: `Replace ${q(ev.key)} in slot ${ev.slot} with a [[tombstone]], not an empty slot. Load factor ${load(before.live)} → ${load(st.live)}.`,
        why: b
          ? `${q(b.c.key)} in slot ${b.s} was pushed past slot ${ev.slot}. An empty slot ${ev.slot} would stop its lookup early, and miss it.`
          : "A key inserted later could be pushed past this slot, so the path through it must stay open.",
      };
    }
    return {
      what: ev.outcome === "exists" ? `${q(ev.key)} is already in slot ${ev.slot}: nothing to insert.` : `Every slot was probed: the table is full.`,
      why: "Keys in a hash table are unique.",
    };
  }

  function render(s) {
    const ev = events[s.step];
    const ph = s.phase;
    const st = stateAt(ev, ph);
    const n = ev.n;

    phaseText.textContent =
      ev.kind === "hash"
        ? ph === 0
          ? `hash ${q(ev.key)}`
          : `home slot ${ev.home}`
        : ph === 0
          ? `probe ${ev.k}: slot ${ev.slot}`
          : { next: `next: slot ${ev.next}`, place: `insert at slot ${ev.slot}`, found: `found at slot ${ev.slot}`, miss: "not found", delete: `tombstone at slot ${ev.slot}`, exists: "already there", full: "table full" }[ev.outcome];

    const h = hash(ev.key);
    opText.textContent = `${ev.op}(${q(ev.key)})`;
    sumText.textContent = [...ev.key].map((c, k) => `'${c}' ${h.codes[k]}`).join(" + ") + ` = ${h.sum}`;
    const showMod = ev.kind === "probe" || ph === 1;
    modText.textContent = showMod ? `${h.sum} mod ${SIZE} = ${h.home}   → home slot ${h.home}` : "";
    sumText.setAttribute("class", "calc" + (ev.kind === "hash" && ph === 0 ? " now" : ""));
    modText.setAttribute("class", "calc" + (ev.kind === "hash" && ph === 1 ? " now" : ""));

    const probes = events.filter((e, k) => e.kind === "probe" && e.n === n && (k < s.step || (k === s.step && ph === 1)) && e.outcome === "next");
    arcs.forEach((a, k) => {
      const e = probes[k];
      if (!e) {
        set(a.path, { visibility: "hidden" });
        set(a.head, { visibility: "hidden" });
        return;
      }
      const wrap = e.next < e.slot;
      const x1 = sx(e.slot) + (wrap ? 12 : 8);
      const x2 = sx(e.next) - 8;
      const y = TOP - 3;
      const c = wrap ? 76 : 122;
      const mx = (x1 + x2) / 2;
      set(a.path, { d: `M${x1},${y} Q${mx},${c} ${x2},${y}`, visibility: "visible" });
      const len = Math.hypot(x2 - mx, y - c);
      const ux = (x2 - mx) / len;
      const uy = (y - c) / len;
      const bx = x2 - ux * 9;
      const by = y + 1 - uy * 9;
      set(a.head, { points: `${x2},${y + 1} ${(bx - uy * 4.5).toFixed(1)},${(by + ux * 4.5).toFixed(1)} ${(bx + uy * 4.5).toFixed(1)},${(by - ux * 4.5).toFixed(1)}`, visibility: "visible" });
      const now = events[s.step] === e;
      a.path.setAttribute("class", "arc" + (now ? " now" : ""));
      a.head.setAttribute("class", "head" + (now ? " now" : ""));
    });

    st.table.forEach((c, k) => {
      const sl = slots[k];
      let raw = T.card;
      let cls = "slot empty";
      if (c.state === "full") {
        raw = hash(c.key).home === k ? mixRgb(T.card, T.neg, 0.32) : mixRgb(T.card, T.pos, 0.4);
        cls = "slot full";
      } else if (c.state === "tomb") {
        raw = T.mid;
        cls = "slot tomb";
      }
      const fill = legible(raw, T.card);
      set(sl.box, { fill: css(fill) });
      sl.box.setAttribute("class", cls);
      sl.key.textContent = c.state === "full" ? c.key : c.state === "tomb" ? "tomb" : "";
      sl.key.setAttribute("class", "key " + (c.state === "tomb" ? "rip" : inkOn(fill)));
      const focus = ev.kind === "probe" ? k === ev.slot : ph === 1 && k === ev.home;
      sl.ring.setAttribute("class", focus ? "ring on" : "ring");
      sl.idx.setAttribute("class", "idx" + (focus ? " on" : ""));
    });
    if (showMod) set(homeTag, { x: sx(h.home), visibility: "visible" });
    else set(homeTag, { visibility: "hidden" });

    items.forEach((it, k) => {
      const fin = k < n || (k === n && ev === lastOf(n) && ph === 1);
      const r = result.results[k];
      it.r.textContent = fin ? brief(r) : "";
      it.li.className = (k === n ? "now " : "") + (fin ? (r.outcome === "miss" ? "miss" : "hit") : "");
    });

    const line = ev.kind === "hash" ? ph : ph === 0 ? 2 : { found: 3, delete: 3, exists: 3, place: 4, miss: 4, full: 4, next: 5 }[ev.outcome];
    const looked = ev.kind === "probe" ? (ev.seen === "empty" ? "empty" : ev.seen === "tomb" ? "tombstone" : q(ev.other)) : "";
    const text = [
      `${h.sum}`,
      showMod ? `s = ${ev.kind === "probe" ? ev.slot : h.home}` : "",
      ev.kind === "probe" ? `table[${ev.slot}] = ${looked}` : "",
      ev.outcome === "delete" ? `tombstone in ${ev.slot}` : ev.outcome === "found" ? `found in ${ev.slot}` : ev.outcome === "exists" ? `already in ${ev.slot}` : "",
      ev.outcome === "place" ? `table[${ev.slot}] ← ${q(ev.key)}` : ev.outcome === "miss" ? "not found" : ev.outcome === "full" ? "full" : "",
      ev.outcome === "next" ? `s = ${ev.next}` : "",
    ];
    code.forEach((row, k) => {
      row.classList.toggle("on", k === line);
      const keep = k === line || (k === 0 && (ev.kind === "probe" || ph === 1)) || (k === 1 && ev.kind === "probe") || (k === 2 && ph === 1 && ev.kind === "probe");
      vals[k].textContent = keep ? text[k] : "";
    });

    const tale = story(ev, ph);
    narrate(say, tale, GLOSSARY);
    if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: 10, short: tale.call[2] });
    else note.hide();

    const tombs = st.tombs;
    const probed = ev.kind === "probe" ? ev.after.probes : st.probes;
    readout(out, [
      `op ${n + 1}/${result.results.length}`,
      { text: `load ${load(st.live)}`, changed: ph === 1 && (ev.outcome === "place" || ev.outcome === "delete") },
      { text: `probes ${probed}`, changed: ev.kind === "probe" && ph === 0 },
      ...(tombs ? [`${plural(tombs, "tombstone")}`] : []),
    ]);
  }

  render.facts = (s) => {
    const ev = events[s.step];
    const st = stateAt(ev, s.phase);
    const facts = [
      { node: out, text: `probes ${ev.kind === "probe" ? ev.after.probes : st.probes}`, what: "probe count" },
      { node: out, text: `load ${st.live}/${SIZE}`, what: "load factor" },
      { node: sumText, text: `= ${hash(ev.key).sum}`, what: "sum of character codes" },
    ];
    st.table.forEach((c, k) => {
      if (c.state === "full") facts.push({ node: slots[k].key, text: c.key, what: `key in slot ${k}` });
    });
    return facts;
  };

  render.retheme = () => {
    T = readTokens(names);
  };

  createPlayer({
    root,
    steps: events.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 3, detail: true },
    ],
    render,
    tour: { explainSteps: 6, fastSpeed: 1, hold: 3000 },
  });
}
