# Round 1.69.0 - UI polish references

Checked 22 December 2026. Goal: make the app prettier and easier to use
without changing the logic, and without the usual AI look (glows, gradients,
coloured shadows, glass cards).

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Aniq UI - Best Dark Mode Dashboard Designs 2026](https://www.aniq-ui.com/en/blog/dark-mode-dashboard-designs-2026) | Use a scale of near-black surfaces, not one black. Off-white text, softer accents, chart contrast, tabular numbers. Empty states designed for dark. | A darker page ground (`#0b0d12`) with a lighter card surface (`#151821`) and a third step for tiles (`#11141b`). A hairline top edge on cards instead of shadows. Tabular numbers stay on every metric. |
| [Abizvo - Technical Dark](https://design.abizvo.com/styles/technical-dark) | Near-black ground, separation by hairline, one accent, monospace for figures, 4 px spacing, fast motion, focus ring never removed. | One accent (rose) for every active and primary state. Hairline borders and a single radius scale. Short 120-160 ms transitions. Focus ring kept. |
| [Abizvo - Dark Technical UI](https://design.abizvo.com/library/dark-technical-ui) | Near-invisible hairlines disappear in daylight; pure black smears on OLED. | Lines stay visible (`#252a36` on `#151821`) and the ground keeps a trace of blue instead of pure black. |
| Dribbble bento grid dashboards and Mobbin dashboard screens (visual browsing) | Grouped tiles, one clear primary action, quiet secondary rows. | Brief facts and quick facts became tiles. The next step became a tinted callout with one solid pill button. The section nav became a floating pill bar with a solid active tab. |

## What changed in the sheet

- Tokens: darker ground, clearer surface steps, radius 14 / 9 / 18 px.
- Brief: tile facts, a tinted next-step callout that follows its state
  (idle, ready, attention, problem), a pill copy button and a 6 px meter.
- Section nav: a floating pill bar with a solid accent active tab.
- Cards: a hairline top edge, larger section titles and a tinted index chip.
- Health: rounded gauge ends, a coloured left edge on the bottleneck strip,
  dashed `nothing read yet` placeholders on the stability, devices and
  Windows updates cards, and dot bullets on the recommendations.
- Startup and storage: chart gridline, rounded bars, a coloured left edge on
  the fill runway, and panels around the large files, disk breakdown,
  duplicate files and recycle bin blocks.
- Motion: hover, press and focus states on buttons, rows and chips; bars and
  the gauge ease to their value; every new transition stops under reduced
  motion. The old quick fact fade-in is turned off.
- Mode: the simple/advanced toggle in the header is now an accent pill with a
  dot, so it reads as a mode switch. Simple hides the advanced panel and its
  nav link; advanced shows every tool. The choice stays in localStorage.

## Rules kept

`test/style.test.js`, `test/redesign.test.js` and `test/theme.test.js` keep
the flat rules: no colour gradients, no coloured shadows, no glow, no
`box-shadow` other than `none` in `redesign.css`, no text below 11 px, the
full light token set, and reduced motion support.
