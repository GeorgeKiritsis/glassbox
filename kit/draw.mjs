export const NS = "http://www.w3.org/2000/svg";

export function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  set(node, attrs);
  if (parent) parent.appendChild(node);
  return node;
}

export function set(node, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") node.textContent = v;
    else if (k === "style") Object.assign(node.style, v);
    else node.setAttribute(k, v);
  }
  return node;
}

export function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function readTokens(names) {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const n of names) out[n] = hexToRgb(cs.getPropertyValue("--" + n).trim());
  return out;
}

export function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function css(rgb) {
  return `rgb(${Math.round(rgb[0])} ${Math.round(rgb[1])} ${Math.round(rgb[2])})`;
}

export function diverging(v, scale, T) {
  const t = Math.min(1, Math.abs(v) / scale) ** 0.75;
  return mixRgb(T.mid, v >= 0 ? T.pos : T.neg, t);
}

export function fmt(v, d = 2) {
  const s = Math.abs(v).toFixed(d);
  return (v < 0 && Number(s) !== 0 ? "−" : "+") + s;
}

export const ease = (t) => 1 - (1 - t) ** 3;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function contour(values, n, level) {
  const segs = [];
  const at = (i, j) => values[j * n + i];
  const cross = (a, b) => (level - a) / (b - a);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const pts = [];
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (let e = 0; e < 4; e++) {
        const a = v[e];
        const b = v[(e + 1) % 4];
        if ((a < level) !== (b < level)) {
          const t = cross(a, b);
          const [x0, y0] = corners[e];
          const [x1, y1] = corners[(e + 1) % 4];
          pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        }
      }
      if (pts.length === 2) segs.push(pts);
      if (pts.length === 4) segs.push([pts[0], pts[1]], [pts[2], pts[3]]);
    }
  }
  return segs;
}

export function clipLine(a, b, c, lo, hi) {
  const pts = [];
  const add = (x, y) => {
    if (x >= lo - 1e-9 && x <= hi + 1e-9 && y >= lo - 1e-9 && y <= hi + 1e-9) pts.push([x, y]);
  };
  if (Math.abs(b) > 1e-9) {
    add(lo, -(a * lo + c) / b);
    add(hi, -(a * hi + c) / b);
  }
  if (Math.abs(a) > 1e-9) {
    add(-(b * lo + c) / a, lo);
    add(-(b * hi + c) / a, hi);
  }
  if (pts.length < 2) return null;
  let best = [pts[0], pts[1]];
  let bestD = -1;
  for (const p of pts) for (const q of pts) {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d > bestD) { bestD = d; best = [p, q]; }
  }
  return best;
}

export function luminance(rgb) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

export function inkOn(fill) {
  const l = luminance(fill);
  const dark = (l + 0.05) / (luminance([29, 28, 25]) + 0.05);
  const light = (luminance([250, 249, 245]) + 0.05) / (l + 0.05);
  return dark >= light ? "ink-dark" : "ink-light";
}

export function terms(node, text, glossary = {}) {
  node.textContent = "";
  for (const part of text.split(/(\[\[[^\]]+\]\])/)) {
    const m = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(part);
    if (!m) {
      node.appendChild(document.createTextNode(part));
      continue;
    }
    const word = m[1];
    const key = (m[2] || word).toLowerCase();
    const def = glossary[key];
    if (!def) {
      node.appendChild(document.createTextNode(word));
      continue;
    }
    const t = document.createElement("span");
    t.className = "sw-term";
    t.tabIndex = 0;
    t.dataset.def = def;
    t.textContent = word;
    node.appendChild(t);
  }
}

export function narrate(node, { what, why }, glossary) {
  let w = node.querySelector(".sw-what");
  let y = node.querySelector(".sw-why");
  if (!w) {
    w = document.createElement("span");
    w.className = "sw-what";
    y = document.createElement("span");
    y.className = "sw-why";
    node.append(w, y);
  }
  terms(w, what || "", glossary);
  terms(y, why || "", glossary);
  const tallest = (node.tallest ??= {});
  const width = node.clientWidth;
  node.style.minHeight = tallest[width] ? tallest[width] + "px" : "";
  if (node.offsetHeight > (tallest[width] || 0)) {
    tallest[width] = node.offsetHeight;
    node.style.minHeight = tallest[width] + "px";
  }
}

export function createCurve(svg, { series, yTicks, xTicks, scale, left = 36, inset = 0 }) {
  const { width: W, height: H } = svg.viewBox.baseVal;
  const pad = { l: left, r: 12, t: 14, b: 26 };
  const n = series[0].values.length;
  const x = (k) => pad.l + ((k + inset) / (n - 1 + 2 * inset)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - clamp(scale(v), 0, 1)) * (H - pad.t - pad.b);
  svg.classList.add("sw-curve");
  for (const [v, text] of yTicks) {
    el("line", { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: "axis" }, svg);
    el("text", { x: pad.l - 7, y: y(v) + 4, class: "tick end", text }, svg);
  }
  for (const [k, text] of xTicks) el("text", { x: x(k), y: H - 7, class: "tick mid", text }, svg);
  for (const { values, tone = "" } of series) {
    el("path", { d: values.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(""), class: `curve ${tone}` }, svg);
  }
  const marks = el("g", {}, svg);
  const cursor = el("line", { y1: pad.t, y2: H - pad.b, class: "cursor" }, svg);
  const dots = series.map(({ tone = "" }) => el("circle", { r: 3.8, class: `dot ${tone}` }, svg));
  return {
    x,
    y,
    marks,
    move(k, at = []) {
      set(cursor, { x1: x(k), x2: x(k) });
      dots.forEach((d, i) => set(d, { cx: x(k), cy: y(at[i] ?? series[i].values[k]) }));
    },
  };
}

export function createCode(panel = document.getElementById("code")) {
  const rows = [...panel.querySelectorAll(".row")];
  const code = rows.map((r) => r.querySelector("code"));
  const vals = rows.map((r) => r.querySelector(".v"));
  return {
    vals,
    show(active, values, lines) {
      const on = Array.isArray(active) ? active : [active];
      rows.forEach((row, k) => {
        row.classList.toggle("on", on.includes(k));
        vals[k].textContent = values[k] || "";
        if (lines) code[k].textContent = lines[k];
      });
    },
  };
}

export function readout(node, parts) {
  const key = parts.map((p) => (typeof p === "string" ? p : p.text)).join("|");
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.textContent = "";
  parts.forEach((p, k) => {
    if (k) node.appendChild(document.createTextNode(" · "));
    const s = document.createElement("span");
    s.dataset.nowrap = "";
    s.textContent = typeof p === "string" ? p : p.text;
    if (p.changed) s.className = "sw-changed";
    node.appendChild(s);
  });
}

export function createCallout(svg, layer, id) {
  const g = el("g", { class: "sw-callout", "data-on": id, visibility: "hidden" }, layer);
  const plate = el("rect", { rx: 5, class: "sw-callout-plate" }, g);
  const text = el("text", { class: "sw-callout-text" }, g);
  const pad = { x: 7, y: 4 };

  function obstacles(avoid) {
    const out = { boxes: [...avoid], plates: [], circles: [], segs: [] };
    const inv = svg.getScreenCTM().inverse();
    const local = (el) => {
      const m = inv.multiply(el.getScreenCTM());
      return (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
    };
    const seen = (el, attr) => {
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && cs[attr] !== "none" && Number(cs.opacity) * Number(attr === "fill" ? cs.fillOpacity : cs.strokeOpacity) >= 0.2;
    };
    for (const t of svg.querySelectorAll("text")) {
      if (g.contains(t) || !t.textContent.trim() || getComputedStyle(t).visibility === "hidden") continue;
      const bb = t.getBBox();
      if (!bb.width) continue;
      const at = local(t);
      const c = [at(bb.x, bb.y), at(bb.x + bb.width, bb.y), at(bb.x, bb.y + bb.height), at(bb.x + bb.width, bb.y + bb.height)];
      const [xs, ys] = [c.map((p) => p[0]), c.map((p) => p[1])];
      out.boxes.push({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
    }
    const vb = svg.viewBox.baseVal;
    for (const r of svg.querySelectorAll("rect")) {
      if (g.contains(r) || !seen(r, "fill")) continue;
      const bb = r.getBBox();
      if (bb.width * bb.height > 0.4 * vb.width * vb.height) continue;
      const at = local(r);
      const [x0, y0] = at(bb.x, bb.y);
      const [x1, y1] = at(bb.x + bb.width, bb.y + bb.height);
      out.plates.push({ x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) });
    }
    for (const f of svg.querySelectorAll("polygon.iso-top")) {
      if (seen(f, "fill") && getComputedStyle(f.parentNode).visibility !== "hidden") out.plates.push(f.getBBox());
    }
    for (const c of svg.querySelectorAll("circle")) {
      if (g.contains(c) || (getComputedStyle(c).fill === "none" && Number(c.getAttribute("opacity") ?? 1) === 0)) continue;
      const [cx, cy] = local(c)(c.cx.baseVal.value, c.cy.baseVal.value);
      out.circles.push([cx, cy, c.r.baseVal.value]);
    }
    for (const l of svg.querySelectorAll("line")) {
      const cs = getComputedStyle(l);
      if (g.contains(l) || Number(cs.opacity) < 0.2 || cs.visibility === "hidden") continue;
      const at = local(l);
      out.segs.push([...at(l.x1.baseVal.value, l.y1.baseVal.value), ...at(l.x2.baseVal.value, l.y2.baseVal.value)]);
    }
    for (const p of svg.querySelectorAll("path, polyline")) {
      if (g.contains(p) || !seen(p, "stroke") || typeof p.getTotalLength !== "function") continue;
      const len = p.getTotalLength();
      if (!len) continue;
      const at = local(p);
      const n = Math.min(400, Math.ceil(len / 8));
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const pt = p.getPointAtLength((len * k) / n);
        const q = at(pt.x, pt.y);
        if (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) < 30) out.segs.push([...prev, ...q]);
        prev = q;
      }
    }
    return out;
  }

  function cost(b, obs, view) {
    let c = 0;
    if (b.x < view.x || b.y < view.y || b.x + b.width > view.x + view.width || b.y + b.height > view.y + view.height) c += 1e6;
    for (const o of obs.boxes) {
      const w = Math.min(b.x + b.width, o.x + o.width) - Math.max(b.x, o.x);
      const h = Math.min(b.y + b.height, o.y + o.height) - Math.max(b.y, o.y);
      if (w > 0 && h > 0) c += 5000 + w * h;
    }
    for (const o of obs.plates) {
      const w = Math.min(b.x + b.width, o.x + o.width) - Math.max(b.x, o.x);
      const h = Math.min(b.y + b.height, o.y + o.height) - Math.max(b.y, o.y);
      if (w > 0 && h > 0) c += 400;
    }
    for (const [cx, cy, r] of obs.circles) {
      const nx = Math.max(b.x, Math.min(cx, b.x + b.width));
      const ny = Math.max(b.y, Math.min(cy, b.y + b.height));
      if (Math.hypot(nx - cx, ny - cy) < r + 2) c += 3000;
    }
    for (const [x1, y1, x2, y2] of obs.segs) {
      const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4);
      for (let k = 0; k <= n; k++) {
        const x = x1 + ((x2 - x1) * k) / n;
        const y = y1 + ((y2 - y1) * k) / n;
        if (x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height) {
          c += 6;
          break;
        }
      }
    }
    return c;
  }

  return {
    show([ax, ay], label, { gap = 10, short, avoid = [] } = {}) {
      const vb = svg.viewBox.baseVal;
      const view = { x: vb.x + 2, y: vb.y + 2, width: vb.width - 4, height: vb.height - 4 };
      g.setAttribute("visibility", "hidden");
      const obs = obstacles(avoid);
      const place = (words) => {
        text.textContent = words;
        set(text, { x: 0, y: 0 });
        const tb = text.getBBox();
        const w = tb.width + 2 * pad.x;
        const h = tb.height + 2 * pad.y;
        let best = null;
        for (const d of [gap, gap + 14, gap + 30, gap + 50, gap + 75, gap + 105]) {
          for (let a = 0; a < 24; a++) {
            const ang = (a / 24) * 2 * Math.PI;
            const x = Math.max(view.x, Math.min(view.x + view.width - w, ax + Math.cos(ang) * (d + w / 2) - w / 2));
            const y = Math.max(view.y, Math.min(view.y + view.height - h, ay + Math.sin(ang) * (d + h / 2) - h / 2));
            const b = { x, y, width: w, height: h };
            const c = cost(b, obs, view) + d * 0.5 + Math.hypot(x + w / 2 - ax, y + h / 2 - ay) * 0.2;
            if (!best || c < best.c) best = { c, b, w, h, tb, words };
          }
          if (best.c < 100) break;
        }
        return best;
      };
      let best = place(label);
      if (best.c >= 1000 && short) {
        const alt = place(short);
        if (alt.c < best.c) best = alt;
      }
      text.textContent = best.words;
      set(plate, { x: best.b.x, y: best.b.y, width: best.w, height: best.h });
      set(text, { x: best.b.x + pad.x, y: best.b.y + pad.y - best.tb.y });
      g.setAttribute("visibility", "visible");
    },
    hide() {
      g.setAttribute("visibility", "hidden");
    },
  };
}

export function legible(fill, toward, min = 4.6) {
  const dark = luminance([29, 28, 25]);
  const light = luminance([250, 249, 245]);
  let f = fill;
  for (let k = 0; k < 14; k++) {
    const l = luminance(f);
    if (Math.max((l + 0.05) / (dark + 0.05), (light + 0.05) / (l + 0.05)) >= min) return f;
    f = mixRgb(f, toward, 0.1);
  }
  return f;
}
