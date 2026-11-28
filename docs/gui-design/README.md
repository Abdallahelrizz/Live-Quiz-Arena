# Fat-Rat GUI design (from Claude Design)

These are the source files of the Claude Design canvas: https://claude.ai/artifact/Xm91Rfims9BpGSd2QNKTsJ
They were copied on 2026-11-28. If the canvas is edited later, copy the files again.

## Status

Only three screens are designed so far. The rest of `docs/gui-design-brief.md` is not designed yet.

| File | Screen | Size |
|---|---|---|
| `Main.dc.html` | Host: question open (projector), with the pause/editing/host-disconnected overlay, End room confirmation and inline host errors | 1920×1080, usable at 1280×720 |
| `Player-AnswerPad.dc.html` | Player: answer pad (2–8 cheese buttons), answer locked in, time's up | 1280×800, usable at 1024×700 |
| `Results.dc.html` | Host: results (correct answer, close reason, top 10 with rats, Next / Show final ranking) | 1920×1080 |
| `Cheese.dc.html` | Component: the 8 cheese symbols (`n` 1–8, `size` px) | |
| `Rat.dc.html` | Component: Mr Fat Rat (`fat` 0–1, `size` px, `crown`) | |
| `CheeseKey.dc.html` | Reference sheet of all 8 cheeses | |
| `canvas.json` | Canvas layout only; not needed for implementing | |

## The file format

The `.dc.html` files are **not** plain HTML. They are templates for the Claude Design runtime (`support.js`, which is not included and must not be used):

- `<x-dc>` holds the markup; `<helmet><style>` holds the page CSS and keyframes.
- `{{name}}` reads a value returned by `renderVals()` in the `<script type="text/x-dc">` block at the bottom.
- `<sc-if value="{{flag}}">` shows its content only when `flag` is true; `<sc-for list="{{items}}" as="x">` repeats its content for each item.
- `<dc-import name="Cheese" n="{{2}}" size="{{96}}">` inserts `Cheese.dc.html` with those props.
- `onClick="{{handler}}"` binds a function from `renderVals()`.
- `data-props` on the script tag lists design-time tweaks (for example `choices`, `estimated`, `pausedReason`). In the real app these come from server STATE, not tweaks.
- `<a href="Results.dc.html">` links between screens are prototype navigation only.

The timers and the "answered" counter in the script blocks are fake data. In the real app every value comes from `fatrat/client/core.py` (STATE and LIVE_STATUS events).

## Rules to keep when implementing

- Offline: system font stack, inline SVG and CSS animations only. No web fonts, CDNs or external scripts.
- Colours and shapes: copy the hex values and SVG paths exactly from `Cheese.dc.html`. Shape is the main cue (square, circle, wide wheel, triangle, diamond, drop, hexagon, star); colour and the number 1–8 back it up.
- Players never see the question or answer text.
- At zero time, show "Waiting for results", never a result. Show "≈" before the time when the server marks it as an estimate.
- The projector shows only the answered count, never who chose what. Results show the correct answer only, never how many chose each answer.
- Leaderboard ranks are shared for equal scores (1, 2, 2, 3). Players who left or were removed keep a "left" or "removed" tag.
- Rat size is decoration only, from the total score.
- Errors appear next to what caused them, not as blocking pop-ups.
