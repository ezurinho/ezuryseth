# Round 54 research: the Today brief

The brief is a short, flat strip at the top of the window. It shows the state
of this PC before the reader scrolls, and it copies a plain-text summary for a
support message.

## Sources

- [Electron accessibility](https://www.electronjs.org/docs/latest/tutorial/accessibility): Electron apps are HTML, so the same focus, name and keyboard rules apply. The app must expose a usable accessibility tree.
- [WCAG 2.2 focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible): a keyboard user must see where focus is. The new button keeps the solid lime focus ring.
- [WCAG 2.2 non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html): state cues need 3:1 contrast. The strip uses text labels, not color alone.
- [Material 3 type roles](https://m3.material.io/styles/typography/applying-type): a small role set (display, title, label, body) gives clear hierarchy. The strip uses a display sentence, mono labels and tabular values.
- [Nielsen Norman Group: dashboards and preattentive processing](https://www.nngroup.com/articles/dashboards-preattentive/): an operational dashboard is read at a glance. Put the few numbers that answer "is this PC OK?" at the top.

## Three ideas

1. **A Today strip with one sentence and three facts.** The health score lives in
   one card, free space in another and battery in a third. A short strip joins
   them at the top. The sentence carries the meaning ("Good condition"); the
   facts carry the numbers. This follows the glance-first dashboard source.
2. **Tabular figures for the changing numbers.** Score, free space and battery
   update in place. `font-variant-numeric: tabular-nums` keeps each digit the
   same width, so the text does not jump when `9` becomes `10`. Material's
   type roles and the dashboard source both support a stable numeric column.
3. **Copy brief.** A support message needs the same facts in plain text. A
   single button copies the version, score, free space and battery with clear
   labels. The button is a normal focusable control, so it works with Tab and
   Enter, and it says `Copied` after a successful copy.

## What the round uses

- The strip is in `renderer/index.html`, the flat rules are in
  `renderer/flat.css`, and the text is built in `renderer/app.js`.
- The values come from the existing cards. The brief does not start a new scan.
- The tests cover the text, the copy, the disabled state and the 390 px layout.
