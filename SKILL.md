---
name: glassbox
description: Build interactive, step-through figures that explain a computer science idea by actually running it: algorithms (sorting, graphs, dynamic programming, hashing), machine learning (backprop, gradient descent, attention, k-means, decision trees) and computer architecture (pipelines, caches, branch prediction, virtual memory). The real computation runs in the page from one small pure model, every phase of it is tied to a line of pseudocode with live values, and a build check proves the model is correct (gradient checks, reference implementations, invariants). Use this whenever someone wants to visualize, animate or explain how an algorithm, model or hardware mechanism works, wants a figure for a blog post, lecture, course notes or docs about CS, or asks for an "interactive explainer" or "algorithm visualization", even if they never say "glassbox".
license: MIT
compatibility: Written for Claude Code. Needs Node.js 20.10+ for the builds and checks, and Chrome or Chromium for the screenshots.
---

# Glassbox

A glassbox figure is the opposite of a black box: the reader watches the computation itself, one step at a time, and every number on the page is one the computation really produced.

One complete example ships with the skill. Open it before you start:

- `examples/backprop-mlp/` is a 2-4-1 network learning XOR with SGD. Each training step is split into six phases (pick a sample, forward hidden, forward output, output error, hidden error, update). The network, the input space with its decision boundary, the pseudocode with live values and the loss curve all render from the same state. `node build.mjs --check` gradient-checks the model; `node build.mjs` writes `backprop-mlp.html`.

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

2. **Truth first: write `model.mjs`.** A pure ES module with no DOM: the data, the algorithm, and a `run()` that returns the whole trace. Rules:
   - Deterministic. Seed every random choice with `kit/rng.mjs` (`mulberry32`, `gaussian`, `shuffled`).
   - Real sizes and real numbers. Small enough to see (8–40 items, a 2-4-1 network, a 4-set cache), but the actual algorithm, not a simplification that behaves differently.
   - The trace stores what the figure needs to draw any step without replaying: the state before and after, and the intermediate values of each phase.
   - If the page should run it live (training, interactive inputs), the same module runs in the page. Never write the algorithm twice.

3. **Split a step into phases, one per pseudocode line.** A phase is the smallest change a reader can follow. Name each one (`"forward · hidden layer"`) and give it a line in the pseudocode panel with its live values. Six phases is plenty; if you need more, the step is too big.

4. **Pick the views.**
   - **Main view**: the structure being changed (the array, the graph, the network, the pipeline, the cache sets).
   - **Side views**: the pseudocode with live values is almost always one. Add a curve (loss, comparisons, hit rate) or a second space (input space, address breakdown) when it shows the effect of the steps.
   - Style: clean 2D for algorithms and ML. For computer architecture, draw the hardware as a 2D datapath (stages as blocks, latches between them, buses as lines) until the isometric mode lands.
   - Read `references/craft.md` for layout, colour and text rules before you draw.

5. **Build the page** with the kit:
   - `kit/figure.mjs`: `page({...})` writes the standalone HTML (card with `Fig n`, title, controls, hint, readout, legend, caption, light and dark themes). `inline([...files])` turns ES modules into one inline script.
   - `kit/player.mjs`: `createPlayer({ root, steps, phases, speeds, render, tour })` owns time: play and pause, one phase forward and back, whole steps with Shift, scrubbing, speeds, the idle tour, keyboard, reduced motion, pausing offscreen, and `#step=&phase=&theme=` in the URL. It calls `render({ step, phase, frac, detail })`.
   - `kit/draw.mjs`: SVG `el`/`set`, theme `readTokens`, `diverging` colours, `fmt` for signed numbers, `ease`, `contour` (marching squares) and `clipLine`.
   - Your `view.mjs` defines `main()`: build the DOM once, then `render(state)` only sets attributes. No re-creating nodes per frame. Set `render.retheme` to re-read colours.
   - `detail` is true at explain speed: show the phase. When false (fast speeds), show the settled state after each step and skip phase decoration.
   - `frac` (0→1 after entering a phase) is for easing what that phase changes, e.g. weights moving from before to after.

6. **Check the truth: `node build.mjs --check`.** It must end `check passed`. Always check determinism (two runs identical) and that every value is finite, plus the checks for the domain:

   | Domain | Check |
   |---|---|
   | Sorting | output is sorted and a permutation of the input; counts match a reference |
   | Graphs | distances, order or tree equal a plain reference implementation |
   | Dynamic programming | table equals a brute force on small inputs |
   | ML | gradient check against central differences (relative error < 1e-6), loss falls, final accuracy |
   | Caches | hits, misses and evictions equal an independent simple simulator |
   | Pipelines | final registers and memory equal an ISA-level interpreter; cycle count is what the hazards predict |

7. **Verify like a critic.** Capture and read every PNG:

   ```sh
   node scripts/capture.mjs examples/<name>/<name>.html --out shots \
     --shot phase-light:1280:'step=0&phase=2&theme=light' \
     --shot phase-dark:1280:'step=0&phase=4&theme=dark' \
     --shot end:1280:'step=<last>&phase=<last>&theme=light' \
     --shot phone:390:'step=40&phase=3&theme=light'
   ```

   It exits 1 on any console error, page error or horizontal overflow. Capture every phase of one step in both themes, the last step, and a phone width. Then check, for each PNG: is it obvious where to look in this phase? Does every number agree with the pseudocode panel and the readout? Is all text readable at 1×, phone included? Does the light theme look designed, not like the dark one inverted? Iterate until yes.

## Deliverable

One standalone HTML file with no external requests, next to its `build.mjs`, `model.mjs` and `view.mjs`. Tell the user how to open it, what each control does, and what `--check` proved.

## Limits

- It is not a chart library and not a slide tool. If there is no step to take, there is nothing to run.
- Keep traces small enough to hold in memory: thousands of steps, not millions.
- The isometric hardware mode is planned, not built. Architecture figures are 2D datapaths for now.
