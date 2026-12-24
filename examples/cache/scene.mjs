import { el, set, mixRgb, ease, lerp, createCallout } from "../../kit/draw.mjs";
import { createIso } from "../../kit/iso.mjs";
import { CACHE, LAYOUTS, OFFSET_BITS, INDEX_BITS } from "./model.mjs";

const TAGW = 1.9;
const WAYW = 7.3;
const ROW = 1.8;
const MEMX = 18.9;
const COL = 4.7;
const WORDS = CACHE.lineBytes / CACHE.wordBytes;
const ARRAYS = ["a", "b", "c"];

export function createScene(svg) {
  const iso = createIso(svg, { scale: 27, origin: [150, 86] });
  const depth = CACHE.sets * ROW - (ROW - 1);
  const memW = ARRAYS.length * COL - (COL - WORDS);
  iso.floor(-2.3, -1.95, CACHE.ways * WAYW + 2.5, depth + 2.4, "tray");
  iso.floor(MEMX - 2.1, -1.95, memW + 2.4, depth + 2.4, "tray");
  const lane = iso.floor(-1.9, 0, 1, 1, "lane");
  const memLane = iso.floor(MEMX, 0, 1, 1, "lane");
  for (let w = 0; w < CACHE.ways; w++) {
    iso.floorText(w * WAYW + TAGW / 2, -1.35, "tag", "ftext");
    iso.floorText(w * WAYW + TAGW + WORDS / 2, -1.35, `way ${w}`, "ftext strong");
    for (let s = 0; s < CACHE.sets; s++) iso.floor(w * WAYW, s * ROW, TAGW + WORDS, 1, "slot");
  }
  const setNames = Array.from({ length: CACHE.sets }, (_, s) => iso.floorText(-1.3, s * ROW + 0.55, `set ${s}`, "ftext"));
  const rowNames = setNames.map((_, s) => iso.floorText(MEMX - 1.15, s * ROW + 0.55, `set ${s}`, "ftext"));
  ARRAYS.forEach((n, c) => iso.floorText(MEMX + c * COL + WORDS / 2, -1.35, `array ${n}`, "ftext strong"));
  const lru = Array.from({ length: CACHE.sets }, (_, s) => Array.from({ length: CACHE.ways }, (_, w) => iso.floorText(w * WAYW + TAGW + WORDS + 0.62, s * ROW + 0.5, "", "ftext lru")));
  const title = (x, y, text) => {
    const [px, py] = iso.point(x, y);
    el("text", { x: px, y: py, class: "stitle", text }, svg);
  };
  title(-2.3, -2.4, "cache");
  title(MEMX - 2.1, -2.4, "memory, each line in the row of its set");

  const GAP = [CACHE.ways * WAYW + 0.45, MEMX - 2.35];
  const defs = el("defs", {}, svg);
  el("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" }, el("marker", { id: "scene-head", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto" }, defs));
  const arrow = () => el("path", { class: "trail", "marker-end": "url(#scene-head)" }, svg);
  const inArrow = arrow();
  const outArrow = arrow();
  const line = () => Array.from({ length: WORDS }, () => iso.box({ w: 1 }));
  const slots = Array.from({ length: CACHE.sets }, (_, s) => Array.from({ length: CACHE.ways }, (_, w) => ({
    tag: iso.box({ x: w * WAYW, y: s * ROW, w: TAGW - 0.12 }),
    words: line().map((b, k) => b.move({ x: w * WAYW + TAGW + k, y: s * ROW })),
  })));
  const memory = Array.from({ length: ARRAYS.length * 2 }, line);
  const incoming = line();
  const outgoing = line();
  const note = createCallout(svg, el("g", {}, svg), "scene-note");

  const indexOf = (addr) => (addr >> OFFSET_BITS) & (CACHE.sets - 1);
  const lineOf = (layout, addr) => {
    for (const [c, n] of ARRAYS.entries()) {
      const k = (addr - LAYOUTS[layout][n]) / CACHE.lineBytes;
      if (k >= 0 && k < 2) return { n, c, k, addr, x: MEMX + c * COL, y: indexOf(addr) * ROW };
    }
    return null;
  };
  const lineAt = (layout, way, s) => lineOf(layout, (way.tag << (OFFSET_BITS + INDEX_BITS)) | (s << OFFSET_BITS));

  function render(layout, a, ph, frac, T) {
    const tone = { a: T.neg, b: T.pos, c: T.c3 };
    const colour = (n, near) => mixRgb(T.card, tone[n], near ? 0.62 : 0.26);
    const e = ph === 3 && !a.hit ? ease(frac) : 1;
    const moving = e < 1;
    const state = ph < 3 || moving ? a.before : a.after;
    const word = a.offset / CACHE.wordBytes;
    const src = lineOf(layout, a.line);

    const lit = ph >= 1 ? "visible" : "hidden";
    set(lane, { points: iso.rect(-2.3, a.index * ROW - 0.2, CACHE.ways * WAYW + 2.5, 1.4), visibility: lit });
    set(memLane, { points: iso.rect(MEMX - 2.1, a.index * ROW - 0.2, memW + 2.4, 1.4), visibility: lit });
    [setNames, rowNames].forEach((names) => names.forEach((t, s) => t.setAttribute("class", ph >= 1 && s === a.index ? "ftext strong" : "ftext")));

    memory.forEach((boxes, m) => {
      const l = lineOf(layout, LAYOUTS[layout][ARRAYS[m >> 1]] + (m % 2) * CACHE.lineBytes);
      const wanted = l.addr === a.line;
      const near = wanted || (ph >= 1 && indexOf(l.addr) === a.index);
      boxes.forEach((b, k) => {
        const on = wanted && k === word && ph === 0;
        b.move({ x: l.x + k, y: l.y, z: on ? 0.25 * ease(frac) : 0 });
        b.paint(colour(l.n, near), { text: `${l.n}${l.k * WORDS + k}`, toward: T.card, on });
      });
    });

    slots.forEach((ways, s) => ways.forEach((slot, w) => {
      const st = state[s].ways[w];
      const target = s === a.index && w === a.way;
      const gone = moving && target;
      const here = ph >= 1 && s === a.index;
      const l = st.valid && !gone ? lineAt(layout, st, s) : null;
      const compared = here && ph === 2 && Boolean(l);
      slot.tag.move({ z: 0 }).paint(mixRgb(T.card, T.ink, here || ph === 0 ? 0.16 : 0.07), { text: l ? `${st.tag.toString(16).toUpperCase().padStart(2, "0")}${st.dirty ? " D" : ""}` : "", toward: T.card, on: compared && (a.hit && target ? true : "plain"), show: Boolean(l) });
      slot.words.forEach((b, k) => {
        const lift = l && target && k === word && ((ph === 3 && a.hit) || (ph === 3 && !moving));
        b.move({ z: lift ? 0.25 * (a.hit ? ease(frac) : 1) : 0 });
        b.paint(l ? colour(l.n, here || ph === 0) : T.card, { text: l ? `${l.n}${l.k * WORDS + k}` : "", toward: T.card, on: Boolean(lift), show: Boolean(l) });
      });
      const now = ph === 4 ? a.after[s] : a.before[s];
      lru[s][w].textContent = now.lru === w && now.ways.every((x) => x.valid) && !(ph === 3 && s === a.index) ? "LRU" : "";
    }));

    const fly = (boxes, l, x, y, z, alpha) => boxes.forEach((b, k) => b.move({ x: x + k, y, z }).paint(colour(l.n, true), { text: `${l.n}${l.k * WORDS + k}`, toward: T.card, alpha }));
    const hide = (boxes) => boxes.forEach((b) => b.move({ z: 0 }).paint(T.card, { text: "", show: false }));
    const slotX = a.way * WAYW + TAGW;
    const slotY = a.index * ROW;
    if (moving) fly(incoming, src, lerp(src.x, slotX, e), slotY, 2.2 * Math.sin(Math.PI * e), 1);
    else hide(incoming);
    if (moving && a.evicted) {
      const o = lineOf(layout, a.evicted.line);
      if (a.evicted.dirty) fly(outgoing, o, lerp(slotX, o.x, e), slotY, 0.9 * Math.sin(Math.PI * e), 1);
      else fly(outgoing, o, slotX, slotY + 0.9 * e, 0, 1 - e);
    } else hide(outgoing);
    iso.sort();

    const filled = ph === 3 && !a.hit;
    const wire = (path, x0, x1, y, on) => set(path, { d: iso.line([[x0, y], [x1, y]]), visibility: on ? "visible" : "hidden" });
    const back = filled && a.evicted && a.evicted.dirty;
    wire(inArrow, GAP[1], GAP[0], slotY + (back ? 0.2 : 0.5), filled);
    wire(outArrow, GAP[0], GAP[1], slotY + 0.85, back);

    if (frac < 0.5) return note.hide();
    const hex = (v) => v.toString(16).toUpperCase().padStart(2, "0");
    const tags = a.before[a.index].ways.filter((w) => w.valid).map((w) => hex(w.tag));
    const over = (x, y) => iso.point(x, y, 0.9);
    const calls = [
      [over(src.x + word + 0.5, src.y + 0.5), `${a.name} at 0x${a.addr.toString(16).toUpperCase()}`],
      [over(-1.3, slotY), `index ${a.index} → set ${a.index}`],
      a.hit ? [over(a.way * WAYW + 1, slotY), `tag ${hex(a.tag)} = ${hex(a.tag)} → hit`] : [over(1, slotY), tags.length ? `tag ${hex(a.tag)} ≠ ${tags.join(", ")} → miss` : `set ${a.index} is empty → miss`],
      a.hit ? [over(slotX + word + 0.5, slotY), `${a.op} ${a.name} from the cache`] : [over(slotX + 2, slotY), a.evicted ? `tag ${hex(a.evicted.tag)} out${a.evicted.dirty ? ", written back" : ""} · ${hex(a.tag)} in` : `all ${WORDS} words come in`],
      [over((1 - a.way) * WAYW + TAGW + WORDS + 0.6, slotY), `the line in way ${1 - a.way} is next to go`],
    ];
    note.show(calls[ph][0], calls[ph][1], { gap: 14 });
  }

  return { render, tagText: (s, w) => slots[s][w].tag.label };
}
