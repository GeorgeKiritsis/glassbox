<h1 align="center">glassbox</h1>

<p align="center"><b>A Claude Code skill that explains a computer science idea by running it.</b><br>Step-through figures for algorithms, machine learning and computer architecture, where every number on the page comes from the real computation.</p>

<p align="center">
  <a href="https://code.claude.com/docs/en/skills"><img src="https://img.shields.io/badge/Claude_Code-skill-1d1c19?style=flat-square" alt="Claude Code skill"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1d1c19?style=flat-square" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2020.10-1d1c19?style=flat-square" alt="Node 20.10 or later">
  <img src="https://img.shields.io/badge/dependencies-0-1d1c19?style=flat-square" alt="No dependencies">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#examples">Examples</a> ·
  <a href="#layout">Layout</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center"><img src=".github/assets/backprop-light.png" width="820" alt="A 2-4-1 neural network in the middle of a backward pass: gradients flow back from the output to the hidden units in green, the hidden units show their error terms, the input space shows the training points and the decision boundary, the pseudocode highlights the line computing the hidden errors with its live values, and a loss curve sits underneath."></p>

<p align="center"><sub><code>examples/backprop-mlp</code>, light theme, phase 5 of 6 of the first step: the hidden layer's error flowing back.</sub></p>

---

Most algorithm animations are drawings that move *like* the algorithm. glassbox has Claude implement the real thing as a small, deterministic model, check it, and make the figure a pure function of its state. You can stop at any phase, step back, or scrub to step 1,500, and the numbers in the picture, the pseudocode and the readout always agree, because they are the same numbers.

## Quick start

```sh
npx skills add GeorgeKiritsis/glassbox -g -a claude-code
```

or

```sh
git clone https://github.com/GeorgeKiritsis/glassbox.git ~/.claude/skills/glassbox
```

Then, in Claude Code:

```text
/glassbox show how Dijkstra's algorithm finds shortest paths, step by step
```

No API keys and nothing to `npm install`: the kit uses only Node's built-in modules.

## How it works

1. **Model.** Claude writes `model.mjs`: the data and the algorithm as a pure, seeded ES module that returns the whole trace.
2. **Phases.** Each step is split into phases, one per line of pseudocode (pick, forward, backward, update...).
3. **Check.** `node build.mjs --check` proves the model before anything is drawn: a gradient check for ML, a reference implementation for graphs and caches, an interpreter for pipelines, plus determinism.
4. **Figure.** `view.mjs` builds the DOM once and `render(state)` sets attributes for any `{ step, phase }`. The kit's player handles play, phase-by-phase stepping, scrubbing, speeds, keyboard, an idle tour, reduced motion, light and dark.
5. **Explain.** Every phase has a two-sentence narration (what happens, with the real numbers, and why it is correct), a callout at the computation that decides it (`0.53 − 1 = −0.47` at the output node), changes shown as `old → new`, and a glossary on hover.
6. **Verify.** `scripts/check-ui.mjs` steps through the figure in headless Chrome, in both themes, on desktop and phone, and fails on overlapping or clipped labels, text under 11 px, contrast under 4.5:1, wrapped readouts, small touch targets, and any number on the page that disagrees with the model. It writes a contact sheet of every frame, with problems boxed in red, and Claude reads it before it's done.

The result is one standalone HTML file with three tabs (the animation, an About page, and the checks that passed), plus the source that built it.

## Examples

| Example | What it shows | Build |
|---|---|---|
| [`backprop-mlp`](examples/backprop-mlp) | A 2-4-1 network learning XOR with SGD, one sample per step: forward pass, loss, the error flowing back, the update, the decision boundary and each hidden unit's line in input space. | `node examples/backprop-mlp/build.mjs` |
| [`dijkstra`](examples/dijkstra) | Shortest paths on a 10-node graph, one edge at a time, with the comparison drawn on the edge being relaxed. Click a node to start from it. Checked against Bellman-Ford and a brute force over every simple path. | `node examples/dijkstra/build.mjs` |
| [`cache`](examples/cache) | `c[i] = a[i] + b[i]` through a 2-way set-associative cache: tag, index and offset bits, LRU, write-back. Switch one array's address and watch 75% hits turn into a miss on every access. | `node examples/cache/build.mjs` |

Open [`examples/backprop-mlp/backprop-mlp.html`](examples/backprop-mlp/backprop-mlp.html) in a browser. <kbd>Space</kbd> plays, <kbd>←</kbd> <kbd>→</kbd> step one phase, <kbd>Shift</kbd> with an arrow steps a whole sample, and the slider scrubs through all 1,920 steps.

<table>
  <tr>
    <td width="50%"><img src=".github/assets/backprop-dark.png" alt="The same figure in the dark theme at step 151, during the output error phase."></td>
    <td width="50%"><img src=".github/assets/backprop-trained.png" alt="The figure after 40 epochs: the decision boundary separates the XOR clusters and the loss curve has flattened near zero."></td>
  </tr>
  <tr>
    <td><sub>Dark theme, step 151: the output error and the gradient of the output weights.</sub></td>
    <td><sub>After 40 epochs: 100% accuracy, loss 0.008.</sub></td>
  </tr>
</table>

```text
$ node examples/backprop-mlp/build.mjs --check
gradient check: worst relative error 6.24e-10
determinism: two runs identical
convergence: loss 0.7165 -> 0.0083, acc 100%
check passed
```

## Layout

```text
glassbox/
├── SKILL.md              what Claude reads: the idea, the workflow, the checks
├── kit/
│   ├── figure.mjs        page and card builder, themes, inline() for the page script
│   ├── player.mjs        time: play, phases, scrubbing, keyboard, tour, URL state
│   ├── draw.mjs          SVG helpers, narration, callouts, colour scales, contours
│   └── rng.mjs           seeded random numbers
├── references/craft.md   layout, colour, text and motion rules
├── scripts/
│   ├── check-ui.mjs      every phase, both themes, desktop and phone: layout, contrast, truth
│   ├── capture.mjs       screenshots of any step and phase
│   └── cdp.mjs           a small Chrome DevTools client, no dependencies
├── examples/             complete figures with their built pages
└── evals/evals.json      test prompts and what a good answer contains
```

## Requirements

- [Claude Code](https://code.claude.com/docs/en/overview)
- Node.js 20.10 or later
- Chrome or Chromium for the screenshots. `capture.mjs` also finds Playwright's Chromium; set `CHROME_PATH` for anything else.

## Roadmap

- More examples: Dijkstra, a set-associative cache, a 5-stage pipeline with hazards and forwarding, attention.
- An isometric mode for computer architecture, so hardware can be drawn as hardware.

## Credits

The format, a skill with a kit, worked examples and self-checks, is inspired by [anatomy](https://github.com/wheresryan22/anatomy), which does the same for physical machines.

## License

[MIT](LICENSE) © 2026 George Kiritsis
