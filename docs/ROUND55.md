# Round 55 research: one next step

The top strip already shows the state of this PC. This round makes the strip
point to one action. The reader should not have to scan seven setup rows to
find the first useful step.

## Sources

- [Windows design principles](https://learn.microsoft.com/en-us/windows/apps/design/design-principles):
  color and hierarchy must help the user focus. The next-step block uses one
  edge color and one filled button, not a field of new colors.
- [Windows commanding basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/commanding-basics):
  command feedback must say what happened and what the user can do next. The
  strip repeats the exact action from the setup row.
- [WCAG 2.2 status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html):
  a status change that does not take focus must reach assistive technology. The
  strip is a polite live region, and it keeps a text state for each row.
- [WCAG 2.2 target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
  pointer targets need enough size. The next-step button has a 40 px minimum
  height and a 44 px minimum width at narrow widths.

## Three ideas

1. **One next step.** Read the existing setup rows and show only the first fail,
   then the first warning. Give it a plain title, a short reason and one button.
   The button opens the battery report, the build history or the setup panel.
   This is the feature for this round. It adds no scan and no network call.
2. **A health meter in the brief.** The health fact is a number. A four-pixel
   flat meter under the facts makes the score visible at a glance. The number
   stays in text, so color is not the only signal. This is also in this round.
3. **A compact section rail.** A row of four jump links could help a reader move
   from the brief to Optimize, PC health, Startup and Storage. The page is long,
   but the rail needs a new focus order and a scroll spy. It is left for a later
   round so this round can stay small and testable.

## What the round uses

- The next-step text and action come from `renderer/app.js`.
- The strip and the health meter live in `renderer/index.html`; the flat rules
  live in `renderer/flat.css`.
- The setup panel is not opened on boot. The strip shows one safe action until
  the reader opens the panel; after that it uses the real rows.
- The tests cover the row choice, the action labels, the live status and the
  360 px layout.
