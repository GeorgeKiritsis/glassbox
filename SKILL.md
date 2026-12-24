---
name: glassbox
description: 'Build interactive, step-through figures that explain a computer science idea by actually running it: algorithms (sorting, graphs, dynamic programming, hashing), machine learning (backprop, gradient descent, attention, k-means, decision trees) and computer architecture (pipelines, caches, branch prediction, virtual memory). The real computation runs in the page from one small pure model, every phase of it is tied to a line of pseudocode with live values, and a build check proves the model is correct (gradient checks, reference implementations, invariants). Use this whenever someone wants to visualize, animate or explain how an algorithm, model or hardware mechanism works, wants a figure for a blog post, lecture, course notes or docs about CS, or asks for an "interactive explainer" or "algorithm visualization", even if they never say "glassbox".'
license: MIT
compatibility: Written for Claude Code. Needs Node.js 20.10+ for the builds and checks, and Chrome or Chromium for the screenshots.
---

# Glassbox

A glassbox figure is the opposite of a black box: the reader watches the computation itself, one step at a time, and every number on the page is one the computation really produced.

Fourteen complete examples ship with the skill. Open the closest one before you start; each has `model.mjs`, `view.mjs`, `build.mjs` and the built page.

- `examples/dijkstra/` runs Dijkstra on a 10-node graph. Steps are events of two kinds (pick and settle the closest node, or relax one edge), each with two phases; clicking a node restarts from it (`player.reload`). The reference for graphs, tables and callouts on edges.
- `examples/cache/` runs `c[i] = a[i] + b[i]` through a 2-way set-associative cache, with a switch between two memory layouts (75% hits, or a conflict miss on every access). Its `scene.mjs` is the reference for isometric scenes, with a flat table on phones, and for comparing scenarios.
- `examples/backprop-mlp/` is a 2-4-1 network learning XOR with SGD. Each training step is split into six phases (pick a sample, forward hidden, forward output, output error, hidden error, update), each with a narration, a callout at the computation that decides it, and its line of pseudocode with live values. The network, the input space with its decision boundary and the loss curve all render from the same state. `node build.mjs --check` gradient-checks the model, `node build.mjs` writes `backprop-mlp.html`, and `check-ui` passes with 0 problems. It is the reference for everything below.
- Algorithms: `examples/quicksort/` (bars with the live partition invariant and an explicit stack), `examples/hash-table/` (linear probing, collisions, a tombstone, probe arrows), `examples/edit-distance/` (a DP table filled cell by cell, then the traceback and the alignment), `examples/min-heap/` (a tree and its array moving together).
- Machine learning: `examples/gradient-descent/` (two methods on one contour plot, with vectors drawn to scale), `examples/k-means/` (a plane shaded by nearest centroid, centroid trails, inertia that never rises), `examples/attention/` (Q, the scores, the weights and V sharing columns), `examples/conv2d/` (a window over a grid, three scenarios).
- Computer architecture: `examples/pipeline/` (an isometric scene: stages in a row, register file and memory behind, values travelling on wires; forwarding on and off), `examples/tlb/` (address bit fields, a TLB, a page table and a page fault), `examples/branch-predictor/` (a state machine, a history strip and two predictors on one curve).

## The one idea that matters

**The figure is the computation running.** Don't draw a diagram of an algorithm and animate it by hand. Implement the real thing as a small pure model, run it, and make the figure a pure function of its state at step `t`.

That gives you three things for free, and a figure without them is not done:

1. **Truth.** Every value, colour, width and position comes from the model. If the readout says the loss is 0.083, it is.
2. **Any moment.** The reader can stop, step one phase, step back, or scrub to step 1,500, because `render(state)` doesn't depend on history.
3. **A check.** The model can be tested in Node before anything is drawn.

Two ways this fails, both common:

- **Fake motion.** Tweened boxes that move "like" a sort but don't come from a real run. The numbers drift from the picture and the reader learns something false.
- **A wall of state.** Every variable drawn at once with nothing saying what changes now. Each phase must have one place to look, marked with the accent colour.

## Workflow

Work in this order. Most of the quality is decided in steps 2 and 3.

1. **Size it.**
   - **Figure**: one algorithm or mechanism, one main view and one or two side views (pseudocode, a curve, a table). Build it without asking.
   - **Lesson**: several linked figures, or one figure with modes (e.g. compare three replacement policies). Say it will take a few hours, then build it unless the user asked for something quick.
   - Have a page that opens in the browser early, and deepen it from there.

   - **Where it goes:** a folder named after the topic in the user's project (`min-heap/`), never inside the skill's own folder. Copy the skill's `kit/` into it, so `build.mjs` imports `./kit/...` and the figure can be rebuilt, moved or committed without the skill. Write screenshots to a `shots/` folder and delete it when you are done.

2. **Truth first: write `model.mjs`.** A pure ES module with no DOM: the data, the algorithm, and a `run()` that returns the whole trace. Rules:
   - Deterministic. Seed every random choice with `kit/rng.mjs` (`mulberry32`, `gaussian`, `shuffled`).
   - Real sizes and real numbers. Small enough to see (8–40 items, a 2-4-1 network, a 4-set cache), but the actual algorithm, not a simplification that behaves differently.
   - The trace stores what the figure needs to draw any step without replaying: the state before and after, and the intermediate values of each phase.
   - If the page should run it live (training, interactive inputs), the same module runs in the page. Never write the algorithm twice.

3. **Split a step into phases, one per pseudocode line, and write what each one says.** A phase is the smallest change a reader can follow. Name it (`"forward · hidden layer"`) and give it a line in the pseudocode panel with its live values. Six phases is plenty; if you need more, the step is too big. Then write the narration for every phase, as a function of the state, before you draw anything:
   - **what**: what happens in this phase, in plain words, with the real numbers. "F is the closest node not yet settled, at distance 9."
   - **why**: why it is correct or why it matters, naming the invariant or the idea. "Every other route to F passes through a node at least 9 away, so 9 can no longer improve."
   - Each under 30 words. A reader who has never seen the algorithm must be able to follow from the narration alone. Mark jargon as `[[term]]` and define it in a glossary (`narrate` turns it into a hover/tap definition).
   - **The deciding computation goes where it happens**, as a callout: `9 + 3 = 12 < 14` on the edge being relaxed, `0.53 − 1 = −0.47` at the output node. This is usually the single most useful thing on the page.
   - Show what changed as `old → new` (`14 → 12`, `loss 0.717 → 0.724`), not just the new value.

4. **Pick the views.**
   - **Main view**: the structure being changed (the array, the graph, the network, the pipeline, the cache sets).
   - **Side views**: the pseudocode with live values is almost always one. Add a curve (loss, comparisons, hit rate) or a second space (input space, address breakdown) when it shows the effect of the steps.
   - Style: clean 2D for algorithms and ML. For computer architecture, use the isometric scene when **where things sit** is part of the explanation: a line that can only go to one set, a value that goes the long way round or takes a shortcut. If position means nothing, a flat table or datapath is clearer; don't use depth as decoration. See "Isometric scenes" in `references/craft.md`.
   - Read `references/craft.md` for layout, colour and text rules before you draw.

5. **Build the page** with the kit:
   - `kit/figure.mjs`: `page({...})` writes the standalone HTML: the card with `Fig n`, a title and three tabs (**Animation**, the live figure with its legend; **About**, the `caption` and any `about` HTML: what is run, sizes, assumptions, simplifications; **Checks**, the lines `--check` printed), an optional `intro` card shown during the idle tour (`{ title, text }`: what the figure shows and what to watch), controls, hint (keyboard on desktop, touch on phones), readout, legend, caption, light and dark themes. Panels are `.sw-panel` with a `.sw-plabel`; the narration is a `<p class="sw-say">`. `inline([...files])` turns ES modules into one inline script. `checked(check)` runs your `check()` (which returns `true` or `false`), prints its lines and exits under `--check`, refuses to build when it fails, and returns the lines for the Checks tab. Keep long explanations out of the Animation tab: it holds the figure, the narration and the legend, and everything else goes to About.
   - `kit/player.mjs`: `createPlayer({ root, steps, phases, speeds, render, tour })` owns time: play and pause, one phase forward and back, whole steps with Shift, scrubbing, speeds, the idle tour, keyboard, reduced motion, pausing offscreen, resizing, and `#step=&phase=&theme=&scenario=` in the URL. It calls `render({ step, phase, frac, detail })`, and exposes `window.__sw` for the checks.
   - `kit/draw.mjs`:
     - SVG `el`/`set`, theme `readTokens`, `diverging` colours, `fmt` for signed numbers, `ease`, `lerp`, `contour` (marching squares), `clipLine`.
     - `narrate(node, { what, why }, glossary)` for the narration, with `[[term]]` and `[[shown|key]]` glossary links.
     - `createCallout(svg, layer, id)` → `.show([x, y], text, { gap, short, avoid })` places a label on a plate near an anchor where it covers no text, node, filled rect, line or path (and none of the `avoid` boxes, in SVG units), and falls back to `short` when the full text doesn't fit (phones). `.hide()`.
     - `readout(node, parts)` writes the readout as unbreakable segments; `{ text, changed: true }` flashes a segment that just changed.
     - `inkOn(fill)` picks the dark or light text class for a filled shape, and `legible(fill, toward)` lightens or darkens a fill until text on it reaches 4.5:1.
   - Pseudocode: `codePanel(label, lines, { stacked })` in `build.mjs` (each line a string or `[code, indent]`; `stacked` puts values under the code in a narrow column) and `createCode()` in the view → `.show(activeLine, values)`, where a falsy value hides that line's value. `activeLine` can be an array, or -1 for none. `.vals` are the value nodes, for `facts`.
   - A curve over the run (loss, hits, misses): `createCurve(svg, { series: [{ values, tone }], scale, yTicks, xTicks, left, inset })`, where `scale` maps a value to 0–1 and ticks are `[value, label]` pairs → `.move(k)`. `tone` is `"pos"`, `"neg"` or omitted.
   - `kit/iso.mjs`: `createIso(svg, { azimuth, elevation, scale, origin })` in world units (x along the row, y towards the reader, z up) → `floor(x, y, w, d, cls)` and `floorText(x, y, text, cls)` for things printed on the ground, `box({ x, y, z, w, d, h })` → `.move({...})` and `.paint(rgb, { text, on, show, alpha })`, `line([[x, y], ...])` for wires, `point(x, y, z)` to anchor callouts, and `sort()` after moving anything. Give the `<svg>` the class `sw-iso`; floors, labels and wires have ready classes there (`tray`, `ftext`, `ftext strong`, `ftext value`, `stitle`, `trail`). Put the scene in its own `scene.mjs`.
   - The files given to `inline` share one scope: top-level names must differ between them. The build stops if the script does not parse.
   - Your `view.mjs` defines `main()`: build the DOM once, then `render(state)` only sets attributes. No re-creating nodes per frame. Set `render.retheme` to re-read colours.
   - Set `render.facts(state)` to a list of `{ node, text, what }`: numbers the page must show, recomputed from the model (not copied from what `render` wrote). `check-ui` fails when the page disagrees.
   - `narrow` is true under 820 px: use it when the SVG needs a different arrangement or shorter numbers on phones, instead of calling `matchMedia` yourself.
   - Colours for categories beyond two: `--pos`, `--neg`, then `--c3` and `--c4`.
   - `detail` is true at explain speed: show the phase. When false (fast speeds), show the settled state after each step, narrate the trend, and skip phase decoration.
   - `frac` (0→1 after entering a phase) is for easing what that phase changes, e.g. weights moving from before to after. Show the callout once `frac` passes 0.5.

6. **Check the truth: `node build.mjs --check`.** It must end `check passed`. Write each check as one line a reader can understand (`distances: equal to Bellman-Ford … from all 10 sources`): they are shown on the page. Always check determinism (two runs identical) and that every value is finite, plus the checks for the domain:

   | Domain | Check |
   |---|---|
   | Sorting | output is sorted and a permutation of the input; counts match a reference |
   | Graphs | distances, order or tree equal a plain reference implementation |
   | Dynamic programming | table equals a brute force on small inputs |
   | ML | gradient check against central differences (relative error < 1e-6), loss falls, final accuracy |
   | Caches | hits, misses and evictions equal an independent simple simulator |
   | Pipelines | final registers and memory equal an ISA-level interpreter; cycle count is what the hazards predict |

7. **Check the page: `node scripts/check-ui.mjs examples/<name>/<name>.html --out shots`.** It must end `ui: 0 problems`. It steps through every phase of the first three steps, a middle and the last step, and one fast frame, in both themes, at 1280 and 390 px, plus the About and Checks tabs, and fails on:
   - text on text, text crossed by a line or path, text half on a shape or hidden behind one (text inside a node, or on an opaque plate drawn above the lines, is fine; mark a label that belongs to a line or shape with `data-on="<id>"`),
   - text spilling out of its SVG or panel, text rendered under 11 px (10 px on phones),
   - contrast under 4.5:1 against what is really behind it (3:1 for large text), measured from the screenshot,
   - anything marked `data-nowrap` that wraps, controls under 28 px on phones,
   - `render.facts` disagreeing with the page, console or page errors, horizontal overflow.

   If the figure has scenarios (a switch that reloads a different trace, like the cache's two layouts), mark each scenario button with `data-scenario="<name>"`: `check-ui` clicks each one and checks it too.

   Fix the figure, never the check. Then **read the contact sheets** it writes (`shots/contact-<width>-<theme>.png`, problems boxed in red) like a critic: is it obvious where to look in each phase? Does the narration match the picture? Does the light theme look designed, not like the dark one inverted? For a single frame at full size use `scripts/capture.mjs page.html --shot name:1280:'step=0&phase=2&theme=light'`.

   If `check-ui` prints "UI checks did not run" (no Chrome or Chromium, as in some sandboxes), say so plainly in your answer: the model was checked, the layout was not.

8. **Check that a newcomer understands it.** If you can start a subagent, follow `references/comprehension.md`: a fresh one sees only the screenshots of one step, says what happened and where the page says so, and redoes every printed calculation by hand. Fix what it finds in the figure, then recapture. If you cannot start one, go through the "Understanding" rules in `references/craft.md` yourself against the captured frames.

## Deliverable

One standalone HTML file with no external requests, next to its `build.mjs`, `model.mjs` and `view.mjs`. Tell the user how to open it, what each control does, what `--check` proved, and the result of `check-ui`.

## Limits

- It is not a chart library and not a slide tool. If there is no step to take, there is nothing to run.
- Keep traces small enough to hold in memory: thousands of steps, not millions.
- The isometric scene is for desktop widths. Under 820 px, show a flat table or datapath of the same state instead.
