import { el, set, mixRgb, ease, lerp, clamp, createCallout } from "../../kit/draw.mjs";
import { createIso } from "../../kit/iso.mjs";
import { STAGES, LATCHES, SHOWN, PROGRAM, sources } from "./model.mjs";

const PITCH = 6.3;
const LONG = 5.4;
const DEEP = 4.45;
const CELL = 1.8;
const REGX = 4.4;
const MEMX = 20;
const REGY = -3.4;
const DUTIES = ["fetch", "read regs", "compute", "memory", "write back"];

export function createScene(svg, addrs, fmtv) {
  const iso = createIso(svg, { scale: 30, origin: [84, 128] });
  const at = (k) => k * PITCH;
  STAGES.forEach((s, k) => {
    iso.floor(at(k), -0.15, LONG, DEEP, "tray");
    iso.floorText(at(k) + LONG / 2, 0.32, `${s} · ${DUTIES[k]}`, "ftext strong");
  });
  const details = STAGES.map((_, k) => [3.1, 3.8].map((y) => iso.floorText(at(k) + LONG / 2, y, "", "ftext value")));
  LATCHES.forEach((l, j) => iso.floorText(at(j) + LONG + 0.45, -0.95, l, "ftext"));
  iso.floor(REGX - 0.3, REGY - 1.4, SHOWN.length * CELL + 0.48, 3, "tray");
  iso.floor(MEMX - 0.3, REGY - 1.4, addrs.length * 2.6 + 0.4, 3, "tray");
  SHOWN.forEach((r, k) => iso.floorText(REGX + k * CELL + 0.8, REGY - 0.9, `x${r}`, "ftext"));
  addrs.forEach((a, k) => iso.floorText(MEMX + k * 2.6 + 1.2, REGY - 0.9, `[${fmtv(a)}]`, "ftext"));
  const title = (x, text) => {
    const [px, py] = iso.point(x, REGY - 1.85);
    el("text", { x: px, y: py, class: "stitle", text }, svg);
  };
  title(REGX - 0.3, "register file");
  title(MEMX - 0.3, "data memory");

  const gWires = el("g", {}, svg);
  svg.insertBefore(gWires, svg.children[1]);
  const defs = el("defs", {}, svg);
  el("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" }, el("marker", { id: "pipe-head", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 4.5, markerHeight: 4.5, orient: "auto" }, defs));
  const wire = () => el("path", { class: "trail", "marker-end": "url(#pipe-head)", visibility: "hidden" }, gWires);
  const fwdWires = [wire(), wire()];
  const writeWire = wire();
  const memWire = wire();
  for (const w of [writeWire, memWire]) set(w, { class: "trail plain", "marker-end": "url(#pipe-head-plain)" });
  el("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow plain" }, el("marker", { id: "pipe-head-plain", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 4.5, markerHeight: 4.5, orient: "auto" }, defs));

  const cells = Object.fromEntries(SHOWN.map((r, k) => [r, iso.box({ x: REGX + k * CELL, y: REGY, w: 1.64, d: 1.2, h: 0.3 })]));
  const store = Object.fromEntries(addrs.map((a, k) => [a, iso.box({ x: MEMX + k * 2.6, y: REGY, w: 2.4, d: 1.2, h: 0.3 })]));
  const walls = LATCHES.map((_, j) => iso.box({ x: at(j) + LONG + 0.27, y: -0.15, w: 0.36, d: DEEP, h: 0.34 }));
  const blocks = STAGES.map(() => iso.box({ w: LONG - 0.3, d: 1.2, h: 0.5 }));
  const parcels = [0, 1, 2].map(() => iso.box({ w: 1, d: 0.8, h: 0.4 }));
  const note = createCallout(svg, el("g", {}, svg), "scene-note");

  const along = (pts, t) => {
    const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let d = t * len.reduce((a, b) => a + b, 0);
    for (let i = 0; i < len.length; i++) {
      if (d <= len[i] || i === len.length - 1) return [0, 1].map((c) => lerp(pts[i][c], pts[i + 1][c], len[i] ? clamp(d / len[i], 0, 1) : 1));
      d -= len[i];
    }
  };
  const draw = (path, pts) => set(path, pts ? { d: iso.line(pts), visibility: "visible" } : { visibility: "hidden" });
  const hide = (b, T) => b.move({ x: 0, y: 0 }).paint(T.card, { text: "", show: false });

  function render(cards, cy, before, ph, frac, T, call) {
    const e = ease(frac);
    const plain = mixRgb(T.card, T.ink, 0.13);
    const value = mixRgb(T.card, T.neg, 0.5);
    const enter = ph === 0 ? e : 1;

    cards.forEach((c, k) => {
      const b = blocks[k];
      const id = c.i === undefined ? null : c.i;
      const was = before && id !== null ? STAGES.findIndex((s) => before.occ[s] && before.occ[s].i === id) : before && c.kind === "bubble" ? k - 1 : k;
      const from = was < 0 ? k - 0.35 : was;
      b.move({ x: lerp(at(from), at(k), enter) + 0.15, y: 1.42 });
      if (c.kind === "empty") b.paint(T.card, { text: "", show: false });
      else b.paint(c.kind === "bubble" ? T.mid : c.kind === "held" ? mixRgb(T.card, T.pos, 0.42) : plain, { text: c.ins, toward: T.card, on: c.on, alpha: was < 0 ? 0.2 + 0.8 * enter : 1 });
      details[k][0].textContent = c.d1;
      details[k][1].textContent = c.d2;
      details[k][0].setAttribute("class", c.soft ? "ftext" : "ftext value");
    });

    const reading = ph === 0 && cy.occ.ID && !cy.occ.ID.bubble ? sources(PROGRAM[cy.occ.ID.i]) : [];
    const landed = ph === 2 && frac >= 1;
    for (const r of SHOWN) {
      const written = ph === 2 && cy.write && cy.write.reg === r;
      const v = written && !landed ? cy.write.old : ph === 2 ? cy.regsAfter[r] : cy.regsBefore[r];
      cells[r].paint(v ? value : plain, { text: fmtv(v), toward: T.card, on: (reading.includes(r) && !cy.stall) || Boolean(written && landed) });
    }
    for (const a of addrs) {
      const hit = ph === 2 && cy.access && cy.access.addr === a;
      const v = ph === 2 && !(hit && !landed) ? cy.memAfter[a] : cy.memBefore[a];
      store[a].paint(v ? value : plain, { text: fmtv(v), toward: T.card, on: Boolean(hit) });
    }

    parcels.forEach((p) => hide(p, T));
    const used = (cy.ops || []).map((o, k) => ({ ...o, k })).filter((o) => o.from !== "ID/EX");
    walls.forEach((w, j) => {
      const bubble = cy.stall && ph === 2 && j === 1;
      const src = ph === 1 && used.some((o) => o.from === LATCHES[j]);
      w.paint(src ? T.accent : bubble ? T.mid : mixRgb(T.card, T.ink, 0.34), { on: bubble });
    });
    fwdWires.forEach((w, k) => {
      const o = ph === 1 && used.find((u) => u.k === k);
      if (!o) return draw(w, null);
      const x0 = at(LATCHES.indexOf(o.from)) + LONG + 0.45;
      const x1 = at(2) + (k ? 3.9 : 1.5);
      const y = o.from === "EX/MEM" ? 6.5 : 7.3;
      const pts = [[x0, DEEP - 0.1], [x0, y], [x1, y], [x1, DEEP - 0.1]];
      draw(w, pts);
      const p = along([...pts.slice(0, 3), [x1, 5.75]], e);
      parcels[k].move({ x: p[0] - 0.5, y: p[1] - 0.4 }).paint(value, { text: fmtv(o.value), toward: T.card });
    });

    if (ph === 2 && cy.write) {
      const x0 = at(4) + LONG / 2;
      const x1 = REGX + SHOWN.indexOf(cy.write.reg) * CELL + 0.82;
      const pts = [[x0, -0.2], [x0, -1.5], [x1, -1.5], [x1, REGY + 1.35]];
      draw(writeWire, pts);
      if (!landed) {
        const p = along(pts, e);
        parcels[2].move({ x: p[0] - 0.5, y: p[1] - 0.4 }).paint(value, { text: fmtv(cy.write.value), toward: T.card });
      }
    } else draw(writeWire, null);

    if (ph === 2 && cy.access) {
      const x = MEMX + addrs.indexOf(cy.access.addr) * 2.6 + 1.2;
      const pts = [[x, REGY + 1.35], [x, -0.2]];
      draw(memWire, cy.access.kind === "load" ? pts : pts.reverse());
    } else draw(memWire, null);
    iso.sort();

    if (!call || frac < 0.5) return note.hide();
    note.show(iso.point(at(call.stage) + (call.dx ?? LONG / 2), call.y ?? 1.4, 0.6), call.text, { gap: 12 });
  }

  return { render, insText: (k) => blocks[k].label, regText: (r) => cells[r].label };
}
