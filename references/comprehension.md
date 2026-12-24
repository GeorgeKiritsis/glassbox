# Comprehension check

`check-ui` proves the labels are legible. It cannot tell whether a newcomer understands them. This check can, and it is cheap: one fresh subagent, one step of the figure.

1. Capture every phase of one representative step at full size (one where something interesting happens: a stall, a collision, an update), named `p1.png`, `p2.png`, ...
2. Give a fresh subagent only those files and the prompt below. No code, no narration source, no explanation from you.
3. Fix what it finds in the figure or the model, not in the prompt. Then recapture and look at the result yourself.

A strong model already knows most algorithms, so "explain what happened" proves nothing. The prompt makes it point at evidence and redo the arithmetic instead.

```text
Read these screenshots in order, and nothing else: <files>

They are consecutive moments of an interactive teaching figure. Words with a dotted underline show a definition on hover; here they are: <glossary>. The reader can program but has never met this topic. You probably know it, so your own knowledge is not evidence: answer only from what is visible, and say where on the page each answer comes from.

1. For each screenshot: what happened, with the exact numbers, and why, according to the page.
2. Redo by hand every calculation the page displays, using only numbers visible on the page. Report any that does not come out the same, and any whose inputs are not shown.
3. List every word, symbol, abbreviation or visual encoding that is not explained at that moment.
4. List places where it is unclear where to look, where text and picture disagree, or where a sentence is literally false.
5. Rank the three most confusing things, each with a one-sentence fix.

Be blunt; do not praise.
```

What it has caught in figures that passed every other check:

- `e^0.58 / 4.29 = 0.41` printed on the page, which is 0.42 on a calculator: the model was right, the rounded operands were not.
- A grid labelled "softmax" that showed raw scores for one phase, then overwrote them, so the reader never saw input and output together.
- A register shown as 5 in the diagram and 0 in the table, both correct, with nothing saying that one is about to be written.
- IF, ID, EX, MEM and WB used in every sentence and never expanded.
- "The largest of the 9 products is −18", which was the smallest.
- "A bubble enters EX" narrated one cycle before any bubble was drawn.
