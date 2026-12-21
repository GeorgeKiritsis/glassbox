import { el, set, narrate, readout, createCallout } from "../../kit/draw.mjs";
import { createPlayer } from "../../kit/player.mjs";
import { run, table, filledAt, PHASES, OPS } from "./model.mjs";

const GLOSSARY = {
  "edit distance": "The fewest single-letter insertions, deletions and substitutions that turn one word into another.",
  prefix: "The first few letters of a word: “lis” is a prefix of “listen”, and so is the empty word.",
  recurrence: "A rule that computes a cell from cells already filled: here from the three neighbours above and to the left.",
  traceback: "Walking back from the last cell to the first, each time to a neighbour whose candidate gave the cell its value.",
  alignment: "The two words written one above the other, with a gap wherever a letter is inserted or deleted.",
};

const NAME = { up: "delete", left: "insert" };
const WHERE = { diag: "the diagonal", up: "above", left: "the left" };

function main() {
  const root = document.querySelector(".sw-card");
  const result = run();
  const { a, b, D, steps, distance, ops } = result;
  const m = a.length;
  const n = b.length;
  const L = ops.length;

  const svg = document.getElementById("grid");
  const C = 50;
  const X0 = 52;
  const Y0 = 72;
  const cx = (j) => X0 + j * C;
  const cy = (i) => Y0 + i * C;
  const phaseText = el("text", { x: 14, y: 26, class: "phase" }, svg);
  const gCells = el("g", {}, svg);
  const gNotes = el("g", {}, svg);

  const colHdr = Array.from({ length: n + 1 }, (_, j) => el("text", { x: cx(j) + C / 2, y: Y0 - 12, class: "hdr", text: j ? b[j - 1] : "ε" }, svg));
  const rowHdr = Array.from({ length: m + 1 }, (_, i) => el("text", { x: 30, y: cy(i) + C / 2 + 6, class: "hdr", text: i ? a[i - 1] : "ε" }, svg));

  const cells = [];
  for (let i = 0; i <= m; i++) {
    const row = [];
    for (let j = 0; j <= n; j++) {
      const g = el("g", {}, gCells);
      const box = el("rect", { x: cx(j) + 2, y: cy(i) + 2, width: C - 4, height: C - 4, rx: 6, class: "cell" }, g);
      const val = el("text", { class: "val" }, g);
      const add = el("text", { class: "add" }, g);
      row.push({ box, val, add, at: [cx(j) + C / 2, cy(i) + C / 2] });
    }
    cells.push(row);
  }
  const note = createCallout(svg, gNotes, "note");

  const cand = {};
  for (const d of ["up", "left", "diag"]) {
    const r = document.querySelector(`#cands [data-d="${d}"]`);
    cand[d] = { r, nm: r.querySelector(".nm"), ex: r.querySelector(".ex"), eq: r.querySelector(".eq") };
  }
  const candNote = document.getElementById("cand-note");

  const alignBox = document.getElementById("align");
  const alignEmpty = document.getElementById("align-empty");
  const cols = ops.map((o) => {
    const c = document.createElement("div");
    c.className = "acol " + o.op;
    c.innerHTML = `<span class="top"></span><span class="op"></span><span class="bot"></span>`;
    c.querySelector(".top").textContent = o.ca ?? "–";
    c.querySelector(".op").textContent = OPS[o.op].label;
    c.querySelector(".bot").textContent = o.cb ?? "–";
    alignBox.appendChild(c);
    return c;
  });

  const code = [...document.querySelectorAll("#code .row")];
  const vals = code.map((r) => r.querySelector(".v"));
  const say = document.getElementById("say");
  const out = document.getElementById("readout");

  const pre = (w, k) => `“${w.slice(0, k)}”`;
  const nameOf = (st, d) => (d === "diag" ? (st.same ? "match" : "substitute") : NAME[d]);
  const sum = (c) => `${c.from}+${c.cost}`;

  function story(st, ph) {
    if (st.kind === "init") {
      if (ph === 0) {
        return {
          what: `Row 0 turns the empty word into “s”, “si”, … “${b}”. That takes j insertions, so D[0][j] = j.`,
          why: `D[i][j] is the [[edit distance]] from the first i letters of “${a}” to the first j letters of “${b}”: one cell per pair of [[prefixes|prefix]].`,
        };
      }
      return {
        what: `Column 0 turns “l”, “li”, … “${a}” into the empty word: i deletions, so D[i][0] = i.`,
        why: "The borders need no choices. Every other cell is computed from cells above and to its left, so the table can fill row by row.",
      };
    }
    if (st.kind === "cell") {
      const { i, j, ca, cb, same } = st;
      if (ph === 0) {
        return {
          what: `Cell (${i}, ${j}): turn ${pre(a, i)} into ${pre(b, j)}. The last letters are ${ca} and ${cb}: ${same ? "equal, so lining them up costs 0" : "different, so substituting costs 1"}.`,
          why: `The cheapest script ends in one of three ways: delete ${ca}, insert ${cb}, or ${same ? `match ${ca}` : `substitute ${ca} → ${cb}`}. Each leaves a smaller problem already in the table.`,
          call: [cells[i][j].at, `min(${sum(st.up)}, ${sum(st.left)}, ${sum(st.diag)})`, `min(${st.up.total}, ${st.left.total}, ${st.diag.total})`],
        };
      }
      const last = i === m && j === n;
      return {
        what: `The cheapest is ${st.best.map((d) => nameOf(st, d)).join(" or ")}: min(${st.up.total}, ${st.left.total}, ${st.diag.total}) = ${st.v}, so D[${i}][${j}] = ${st.v}.`,
        why: last
          ? `This is the corner: “${a}” becomes “${b}” in ${st.v} edits, the edit distance. Next, trace back which choices got there.`
          : "One of the three must be the last edit, so the cheapest of them is the cheapest script overall. That is the whole [[recurrence]].",
        call: [cells[i][j].at, `min(${sum(st.up)}, ${sum(st.left)}, ${sum(st.diag)}) = ${st.v}`, `min(${st.up.total}, ${st.left.total}, ${st.diag.total}) = ${st.v}`],
      };
    }
    const { i, j, v, dir, to, op, ca, cb, cost } = st;
    const c = st[dir];
    if (ph === 0) {
      const ties = ["diag", "up", "left"].filter((d) => st[d] && st[d].total === v);
      return {
        what: `D[${i}][${j}] = ${v} came from ${WHERE[dir]}, cell (${to[0]}, ${to[1]}): ${c.from} + ${c.cost} = ${v}.${ties.length > 1 ? ` ${ties.map((d) => WHERE[d]).join(" and ")} tie.` : ""}`,
        why: st.found === 1
          ? "The [[traceback]] starts in the corner and walks back to (0, 0), each time to a neighbour whose candidate equals the cell."
          : "Any neighbour whose candidate equals the cell lies on a cheapest script. Ties go to the diagonal first, then up, then left.",
        call: [cells[i][j].at, `${c.from} + ${c.cost} = ${v}`],
      };
    }
    const act = op === "match" ? `Match ${ca} with ${cb}: no cost` : op === "sub" ? `Substitute ${ca} → ${cb}: cost 1` : op === "del" ? `Delete ${ca}: cost 1` : `Insert ${cb}: cost 1`;
    const done = st.found === L;
    const count = (k) => ops.filter((o) => o.op === k).length;
    return {
      what: `${act}. Move to (${to[0]}, ${to[1]}); the edits found so far cost ${cost}.`,
      why: done
        ? `Done: ${count("match")} matches, ${count("sub")} substitutions, ${count("del")} deletion${count("del") === 1 ? "" : "s"}, ${count("ins")} insertion${count("ins") === 1 ? "" : "s"}. Read left to right they turn “${a}” into “${b}” at cost ${distance}.`
        : "The traceback finds the edits last to first, so the [[alignment]] below fills from the right.",
    };
  }

  function placeVal(c, i, j, role) {
    const x = cx(j);
    const y = cy(i);
    set(c.val, { x: role ? x + 17 : x + C / 2, y: role ? y + 25 : y + 31 });
    if (role) set(c.add, { x: x + C - 9, y: y + C - 10 });
  }

  function render(s) {
    const st = steps[s.step];
    const ph = s.phase;
    const kind = st.kind;
    const cur = kind === "init" ? null : [st.i, st.j];
    const nb = {};
    if (cur) {
      if (st.up) nb.up = [st.i - 1, st.j];
      if (st.left) nb.left = [st.i, st.j - 1];
      if (st.diag) nb.diag = [st.i - 1, st.j - 1];
    }
    const path = new Set();
    if (kind === "trace") {
      for (let k = 0; k < st.found; k++) path.add(result.path[k].join());
      if (ph === 1) path.add(st.to.join());
    }
    const picked = new Set();
    if (kind === "cell" && ph === 1) for (const d of st.best) picked.add(nb[d].join());
    if (kind === "trace") picked.add(nb[st.dir].join());

    phaseText.textContent = kind === "init" ? (ph === 0 ? "1/2  fill row 0" : "2/2  fill column 0") : kind === "cell" ? (ph === 0 ? `1/2  look at the neighbours of (${st.i}, ${st.j})` : `2/2  take the minimum`) : ph === 0 ? `1/2  where did D[${st.i}][${st.j}] come from?` : "2/2  record the edit and move";

    for (let i = 0; i <= m; i++) {
      for (let j = 0; j <= n; j++) {
        const c = cells[i][j];
        const filled = filledAt(st, ph, n, i, j);
        const isCur = cur && cur[0] === i && cur[1] === j;
        const role = Object.keys(nb).find((d) => nb[d][0] === i && nb[d][1] === j);
        const showAdd = role && (kind === "cell" || ph === 0);
        placeVal(c, i, j, showAdd ? role : null);
        c.val.textContent = filled ? String(D[i][j]) : isCur ? "?" : "";
        c.add.textContent = showAdd ? `+${st[role].cost}` : "";
        const key = i + "," + j;
        let cls = "cell";
        if (filled) cls += " filled";
        if (kind === "init" && ((ph === 0 && i === 0) || (ph === 1 && j === 0))) cls += " fresh";
        if (path.has(key)) cls += " path";
        if (showAdd) cls += " nb";
        if (picked.has(key)) cls += " pick";
        if (isCur) cls += kind === "cell" && ph === 1 ? " cur done" : " cur";
        c.box.setAttribute("class", cls);
        c.val.setAttribute("class", isCur && !filled ? "val q" : "val");
      }
    }
    colHdr.forEach((t, j) => t.setAttribute("class", kind === "cell" && j === st.j ? "hdr on" : kind === "trace" && j === st.j && st.cb !== null && j > 0 ? "hdr on" : "hdr"));
    rowHdr.forEach((t, i) => t.setAttribute("class", kind === "cell" && i === st.i ? "hdr on" : kind === "trace" && i === st.i && st.ca !== null && i > 0 ? "hdr on" : "hdr"));

    if (kind === "init") {
      for (const d of ["up", "left", "diag"]) {
        cand[d].r.className = "cand off";
        cand[d].nm.textContent = d === "diag" ? "match / substitute" : NAME[d];
        cand[d].ex.textContent = "";
        cand[d].eq.textContent = "";
      }
      candNote.textContent = ph === 0 ? `Row 0: D[0][j] = j, all ${n + 1} cells.` : `Column 0: D[i][0] = i, all ${m + 1} cells.`;
    } else {
      const { i, j } = st;
      const ex = { up: `D[${i - 1}][${j}] + 1`, left: `D[${i}][${j - 1}] + 1`, diag: `D[${i - 1}][${j - 1}] + ${st.same ? 0 : 1}` };
      for (const d of ["up", "left", "diag"]) {
        const c = st[d];
        const on = kind === "cell" ? ph === 1 && st.best.includes(d) : d === st.dir;
        cand[d].r.className = "cand" + (c ? "" : " off") + (on ? " win" : "");
        cand[d].nm.textContent = d === "diag" ? (i && j ? (st.same ? `match ${a[i - 1]}` : `sub ${a[i - 1]} → ${b[j - 1]}`) : "match / substitute") : d === "up" ? (i ? `delete ${a[i - 1]}` : "delete") : j ? `insert ${b[j - 1]}` : "insert";
        cand[d].ex.textContent = c ? ex[d] : "";
        cand[d].eq.textContent = c ? `${c.from} + ${c.cost} = ${c.total}` : "off the table";
      }
      candNote.textContent = kind === "cell" ? (ph === 0 ? `D[${i}][${j}] = min of these three` : `D[${i}][${j}] = ${st.v}`) : `which one equals D[${i}][${j}] = ${st.v}?`;
    }

    const revealed = kind === "trace" ? st.found - (ph === 0 ? 1 : 0) : 0;
    cols.forEach((c, k) => {
      const shown = k >= L - revealed;
      c.classList.toggle("slot", kind === "trace");
      c.classList.toggle("shown", shown);
      c.classList.toggle("now", shown && kind === "trace" && ph === 1 && k === L - st.found);
    });
    alignEmpty.hidden = kind === "trace";

    const line = kind === "init" ? ph : kind === "cell" ? (ph === 0 ? 3 : 5) : ph === 0 ? 7 : 8;
    const lines = kind === "cell" && ph === 0 ? [3, 4] : [line];
    const text = [
      `D[0][·] = 0 … ${n}`,
      `D[·][0] = 0 … ${m}`,
      kind === "cell" ? `i = ${st.i}, j = ${st.j}:  ${st.ca} vs ${st.cb}` : "",
      kind === "cell" ? `del ${sum(st.up)} = ${st.up.total},  ins ${sum(st.left)} = ${st.left.total}` : "",
      kind === "cell" ? `sub ${sum(st.diag)} = ${st.diag.total}  (${st.ca} ${st.same ? "=" : "≠"} ${st.cb})` : "",
      kind === "cell" ? `D[${st.i}][${st.j}] = ${st.v}` : "",
      kind === "trace" ? `(i, j) = (${st.i}, ${st.j})` : "",
      kind === "trace" ? `${WHERE[st.dir]}: ${st[st.dir].from} + ${st[st.dir].cost} = ${st.v}` : "",
      kind === "trace" ? (st.op === "match" ? `match ${st.ca}` : st.op === "sub" ? `sub ${st.ca} → ${st.cb}` : st.op === "del" ? `del ${st.ca}` : `ins ${st.cb}`) : "",
    ];
    const ran = (k) => {
      if (k <= 1) return kind !== "init" || k <= ph;
      if (k <= 5) return kind === "cell" && (k === 2 || k <= (ph === 0 ? 4 : 5));
      return kind === "trace" && (k === 6 || k <= line);
    };
    code.forEach((row, k) => {
      row.classList.toggle("on", lines.includes(k));
      vals[k].textContent = ran(k) ? text[k] : "";
    });

    const tale = story(st, ph);
    narrate(say, tale, GLOSSARY);
    if (tale.call && s.frac >= 0.5) note.show(tale.call[0], tale.call[1], { gap: C / 2 + 4, short: tale.call[2] });
    else note.hide();

    const where = kind === "init" ? (ph === 0 ? "row 0" : "column 0") : `cell (${st.i}, ${st.j})`;
    const value = kind === "init" ? `${ph === 0 ? n + 1 : m + n + 1} cells filled` : kind === "cell" ? (ph === 0 ? `D[${st.i}][${st.j}] = ?` : { text: `D[${st.i}][${st.j}] = ${st.v}`, changed: true }) : `traceback cost ${ph === 0 ? st.cost - OPS[st.op].cost : st.cost}/${distance}`;
    readout(out, [`step ${s.step + 1}/${steps.length}`, where, value]);
  }

  render.facts = (s) => {
    const st = steps[s.step];
    const fresh = table(a, b);
    const facts = [{ node: out, text: `step ${s.step + 1}/`, what: "readout step" }];
    if (st.kind === "cell" && s.phase === 1) {
      facts.push({ node: cells[st.i][st.j].val, text: String(fresh[st.i][st.j]), what: `D[${st.i}][${st.j}] in the table` });
      facts.push({ node: out, text: `D[${st.i}][${st.j}] = ${fresh[st.i][st.j]}`, what: "D in the readout" });
    }
    if (st.kind !== "init") {
      facts.push({ node: cand.up.eq, text: st.i ? String(fresh[st.i - 1][st.j] + 1) : "off", what: "delete candidate" });
      facts.push({ node: cand.left.eq, text: st.j ? String(fresh[st.i][st.j - 1] + 1) : "off", what: "insert candidate" });
    }
    if (st.kind === "trace") facts.push({ node: cells[m][n].val, text: String(fresh[m][n]), what: "distance in the corner" });
    return facts;
  };

  createPlayer({
    root,
    steps: steps.length,
    phases: PHASES,
    speeds: [
      { label: "explain", rate: 0.5, detail: true },
      { label: "fast", rate: 4, detail: true },
    ],
    render,
    tour: { explainSteps: 3, fastSpeed: 1, hold: 3000 },
  });
}
