import { el, set, mixRgb, css, legible, inkOn } from "./draw.mjs";

export function createIso(svg, { azimuth = 22, elevation = 38, scale = 30, origin = [0, 0] } = {}) {
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  const X = [Math.cos(a), Math.sin(a) * Math.sin(e)];
  const Y = [-Math.sin(a), Math.cos(a) * Math.sin(e)];
  const Z = -Math.cos(e);
  const base = el("g", {}, svg);
  const solids = el("g", {}, svg);
  const boxes = [];
  let ids = 0;

  const point = (x, y, z = 0) => [origin[0] + scale * (x * X[0] + y * Y[0]), origin[1] + scale * (x * X[1] + y * Y[1] + z * Z)];
  const pts = (list) => list.map((p) => point(...p).map((v) => v.toFixed(1)).join(",")).join(" ");
  const onPlane = (x, y, z) => `matrix(${[...X, ...Y, ...point(x, y, z)].map((v) => v.toFixed(4)).join(" ")})`;
  const depth = (b) => (b.x + b.w / 2) * Math.sin(a) * Math.cos(e) + (b.y + b.d / 2) * Math.cos(a) * Math.cos(e) + (b.z + b.h / 2) * Math.sin(e);
  const dark = [0, 0, 0];

  const rect = (x, y, w, d, z = 0) => pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]);

  function floor(x, y, w, d, cls, z = 0) {
    return el("polygon", { points: rect(x, y, w, d, z), class: cls }, base);
  }

  const line = (list) => "M" + list.map(([x, y, z]) => point(x, y, z).map((v) => v.toFixed(1)).join(",")).join("L");

  function floorText(x, y, text, cls, z = 0) {
    return el("text", { transform: onPlane(x, y, z), class: cls, text }, base);
  }

  function box({ x = 0, y = 0, z = 0, w = 1, d = 1, h = 0.45, cls = "" } = {}) {
    const id = `iso${ids++}`;
    const g = el("g", { class: `iso-box ${cls}`, "data-on": id }, solids);
    const side = el("polygon", { class: "iso-face" }, g);
    const front = el("polygon", { class: "iso-face" }, g);
    const top = el("polygon", { class: "iso-face iso-top" }, g);
    const label = el("text", { class: "iso-text" }, g);
    const b = { g, x, y, z, w, d, h, label, top };
    b.move = (at) => {
      Object.assign(b, at);
      const { x: x0, y: y0, z: z0 } = b;
      const [x1, y1, z1] = [x0 + b.w, y0 + b.d, z0 + b.h];
      set(top, { points: pts([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) });
      set(front, { points: pts([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]) });
      set(side, { points: pts([[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]]) });
      set(label, { transform: onPlane((x0 + x1) / 2, (y0 + y1) / 2, z1) });
      return b;
    };
    b.paint = (rgb, { text: words = label.textContent, toward = rgb, on = false, show = true, alpha = 1 } = {}) => {
      const fill = words ? legible(rgb, toward) : rgb;
      set(g, { visibility: show ? "visible" : "hidden", opacity: alpha, class: `iso-box ${cls}${on ? ` on ${on === true ? "" : on}` : ""}` });
      set(top, { fill: css(fill) });
      set(front, { fill: css(mixRgb(fill, dark, 0.14)) });
      set(side, { fill: css(mixRgb(fill, dark, 0.26)) });
      label.textContent = show ? words : "";
      label.setAttribute("class", "iso-text " + inkOn(fill));
      return b;
    };
    boxes.push(b);
    return b.move({});
  }

  function sort() {
    const order = [...boxes].sort((p, q) => depth(p) - depth(q));
    if (order.some((b, k) => solids.children[k] !== b.g)) solids.append(...order.map((b) => b.g));
  }

  return { point, line, rect, floor, floorText, box, sort };
}
