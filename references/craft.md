# Craft

Rules for how a glassbox figure looks and reads. `examples/backprop-mlp` follows all of them.

## Layout

- One card. `Fig n` top left, a short title top right, controls, then the hint bottom left and the live readout bottom right. The legend and a true caption go under the card.
- Inside the card, panels on a grid: the main view takes the largest cell, side views sit beside and under it. Each side panel has a small uppercase label in its top-left corner (`one SGD step`, `mean loss over the 48 points`).
- Under 820 px wide the grid becomes one column in reading order: main view, second space, pseudocode, curve. At 390 px every label must still be readable; raise SVG font sizes in the media query rather than letting the viewBox shrink them to 7 px.
- No horizontal scroll at any width. `capture.mjs` fails on it.

## Colour

All colours are tokens on `:root` in `kit/figure.mjs`, redefined for dark mode. Never hard-code a colour in a view.

| Token | Meaning |
|---|---|
| `--pos`, `--neg` | the two signs or the two classes: positive weight and class 1, negative weight and class 0 |
| `--accent` | **what is changing in this phase**: the active line's ring, the gradient flowing back, the sample being processed, the cursor on the curve. Nothing else uses it. |
| `--ink`, `--muted`, `--faint` | text and structure, in three strengths |
| `--mid` | a value not computed yet, or zero on a diverging scale |
| `--hl` | the background of the active pseudocode line |

- Magnitudes go on a diverging scale from `--mid` to `--pos` or `--neg` (`diverging(v, scale, T)`). Widths can carry magnitude too (edge width by |w|).
- Text inside a filled shape picks dark or light ink from the fill's luminance.
- Elements that are not part of the current phase drop to about a third of their opacity. Don't hide them: the reader needs the whole structure to see what moved.

## Text and numbers

- Numbers are monospaced and tabular. Signed values use a real minus sign (`fmt(v)` does both).
- The pseudocode panel is the spine: one line per phase, written like real code with the same names as the figure (`h`, `ŷ`, `δ₁`), and the live values right-aligned on the line (under it on phones). Values appear only once their phase has run.
- The readout is one line: where we are (epoch, step), then the one or two numbers that measure progress.
- The caption states exactly what is being run: sizes, hyperparameters, the data, and what `--check` proves.

## Motion

- Explain speed advances about one phase per second. Within a phase, ease only what the phase changes (`frac`, with `ease`), for at most 650 ms.
- Flows along edges are a dash pattern moving in the direction of the computation: forward in `--ink`, backward in `--accent`.
- Fast speeds show the settled state after each step and turn decoration and CSS transitions off (`.sw-fast`).
- The idle tour explains the first one or two steps at explain speed, then trains fast to the end, holds, and loops. Any interaction ends the tour for good.
- Under `prefers-reduced-motion` nothing plays by itself and nothing eases.

## Labels

- A label never sits on a line, an edge or another label. Put weights and values beside the edge, at a point where nothing else crosses, or on a plate (a filled rect drawn above the lines, like the callout's).
- Text inside a filled shape must fit inside it with room to spare. If a value is too long for its node, shorten it (two decimals, drop the prefix and move it to the node's label: `δh₁` above, `−0.05` inside), don't let it spill over the edge.
- A label that belongs to a line or a shape carries `data-on="<id>"` of that element, so `check-ui` lets it touch its owner and nothing else.
- On phones the SVG shrinks. Raise its font sizes in the 820 px media query until every label renders at 10 px or more, and give long callouts a `short` form.

## Narration

The narration under the main view is what turns a correct animation into an explanation.

- Two sentences per phase: **what** (ink) and **why** (muted). The what has the real numbers of this step. The why names the idea or the invariant that makes the step correct, and is true for every step, not just this one.
- Write for someone who knows programming but not this algorithm. No symbol appears in the narration before the figure has shown where it lives.
- Glossary terms (`[[chain rule]]`) for every word a beginner might not know, defined in one sentence. Don't link the same term twice in one phase.
- At fast speeds, narrate the trend ("Watch the boundary bend around the orange clusters"), not the step.
- The intro card says in two lines what the figure is and what to watch for, and disappears on the first interaction.

## Understanding

Every rule here comes from a figure that was correct, passed `check-ui`, and still lost a reader.

- **Printed arithmetic must work on a calculator.** If the page says `e^0.58 / 4.29 = 0.41`, a reader who types it in must get 0.41. Choose inputs that are exact at the precision you print (one-decimal weights, small integers), and add a check line that redoes every worked calculation from the rounded numbers beside it. Where rounding cannot be avoided, drop the `=`.
- **Show the inputs of every calculation you call out.** If a matrix, a table or a constant is not on the page, don't write an equation that uses it.
- **Keep input and output side by side.** Never overwrite the values a phase reads with the values it writes. Give each quantity its own row, cell or panel, and its own label.
- **Decode every abbreviation where it is drawn**, not only in a tooltip: `ID` with `read registers` under it, `lw x1, 0(x10)` with `x1 = mem[x10+0]`.
- **Narrate what is on the screen now.** Something that happens on the next tick is "next cycle", and the picture hints at it.
- **When two panels show one quantity at different moments, say so** (`0`, `5 arriving in WB`).
- **Mark the worked example.** If the callout computes one cell of five, outline that cell and its inputs, not all five.
- **Every sentence is literally true at every step.** Narration is a template filled with numbers, so try it on the awkward ones: "the largest product is −18" is false when the others are −9 and 2 (say "largest in size"), and "which way it has mostly gone" is false on the first visit. Write a separate sentence for the first step, the last step and the case where nothing happens.
- **Never let an index pass for a value.** `c = 4: 4 < 9` reads as one 4; write `a[4] = 4 < a[1] = 9`, or pick data where they differ.
- **One name, one thing, everywhere.** The pseudocode, the picture and the narration use the same symbol for a quantity, and no symbol means two things on one page (`i` for the loop and `i` for the table entry).
- **One colour, one meaning.** If the legend says blue is "parent > child", every such edge is blue in every phase, including the one being compared. Say what a colour means in each panel that uses it.
- **Show why it stops.** The step where a loop ends is where readers get lost: print the test that failed (`first child 2·4+1 = 9, not < n = 9`).

## Isometric scenes

`examples/cache` and `examples/pipeline` are the references. Both earn the third dimension with position:

- **Make position mean something.** In the cache, memory stands beside the cache with each line in the row of the only set it can go to, so three lines competing for two slots is something you see. In the pipeline, the register file stands behind the stages, so a write travels the long way round and forwarding is visibly the short way.
- **Show movement as movement.** What moves between two places (a line, a value, an instruction) is a box that travels there during `frac`, and is at rest, labelled, when the phase settles.
- **Text lies on the planes**, on the top face of a box or printed on the floor, short enough to fit with room around it. Titles and callouts stay flat. At 15 to 16 units a label still reads after the plane squashes it; `check-ui` measures the squashed size.
- **Leave a row free behind anything tall** for its label. A box hides what is printed right behind it, and `check-ui` reports text as hidden.
- **Keep the solids quiet.** Two or three greys for structure, one tint for data, the accent outline for what is in use now. Dim the rows and boxes the phase does not involve.
- **Nothing decorative.** No shadows, screws or logos: every solid is something the model has.
