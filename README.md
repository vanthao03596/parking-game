# Đổ Cả Dàn

A one-tap puzzle about a jam-packed motorbike lot on a Vietnamese street. Tap a bike and it drives off to
collect the passenger with the matching helmet. If a row of bikes stands across its path, it rams them and the
whole row topples one cell over, clatter by clatter. Vite + TypeScript + Three.js, 50 levels, Vietnamese interface.

**To play:** open [`dist/index.html`](dist/index.html) in a browser. It is one self-contained file of about 0.8 MB:
engine, models, shaders, font, sounds, levels and license notices are all inside, and it never uses the network.

Add `?player=7` to the address to keep a tester's progress apart from everybody else's.

## Commands

| | |
|---|---|
| `npm install` | once; needs Node 22.18 or newer |
| `npm run dev` | development server |
| `npm run build` | type-check, then write `dist/index.html` |
| `npm test` | rules, solver, all 50 levels, session, saving and log |
| `npm run test:e2e` | plays the built file in Chromium with real touch and mouse input, network off. Needs Playwright: `npm install --no-save playwright && npx playwright install chromium`. Add words to run only matching tests: `npm run test:e2e -- gridlock` |
| `npm run levels:verify` | table of every level: par, solver result, win rate, nearest look-alike |
| `npm run levels:generate` | rebuild the 45 generated levels (about 20 minutes on 4 cores; same seed, same levels) |

**Vercel:** import the repository. `vercel.json` already sets the build command and the output folder. Any other static host
works too: upload `dist/index.html`.

## Where things are

```
src/core/     the rules, as pure functions: (level, state, tap) → new state. Shared by everything below.
  rules.ts      exits, matching, topples, winning and losing, stars
  solver.ts     can this position still be won, and with how few topples? Resumable, so it never blocks a frame
  player.ts     the simulated player that measures difficulty
  level.ts      reads a level from JSON
src/data/     levels.json (what the game loads), handmade.json (LEVEL DATA as given), guide.json (tutorial lines)
src/game/     input, one attempt with its history, saving, playtest log
src/view/     the 3D set. sdf.ts and toy.ts model everything from rounded shapes in code; world.ts animates it
src/ui/       plates, buttons and panels in HTML and CSS
src/audio/    synthesised sounds and vibration
tools/        level generator, its plan (size, par and win rate per level) and the verifier
tests/        unit/ (Vitest) and e2e/ (Playwright)
```

The rules decide a tap at once and the picture catches up. That is why the next bike can be tapped while the previous
one is still falling.

## Adding or changing a level

Add an entry to `levels` in `src/data/levels.json`. No code changes are needed. Then run `npm run levels:verify`.

```json
{ "id": 51, "par": 1, "queue": "BABA", "map": [
  "#  #  .  .",
  "A> B^ .  .",
  ".  Bv A< ." ] }
```

Cells are separated by spaces. The letter is the colour, `^ v < >` the direction, `.` an empty cell, `#` an obstacle.
`queue` lists the passengers from first to last and needs exactly one per bike of each colour.

Slots, pickable passengers and topples per level are in `config` at the top of the same file.

## Playtest log

The game keeps the latest 4,000 events on the device. Export them from the **?** panel: *Tải nhật ký chơi thử* saves a JSON
file and *Chép nhật ký* copies it. Every event has `time`, `session` and `player`.

| `type` | extra fields |
|---|---|
| `level_start` | `level`, `attempt` |
| `tap` | `row`, `col`, `result`: `exit`, `topple` or `shake` |
| `preview` | `row`, `col`, `predicted` |
| `topple` | `bikes` in the row, `topplesLeft`, `winnable` |
| `lose` | `reason`: `slots` or `gridlock`, `bikesLeft`, `brokenBy`: the move after which the level could no longer be won |
| `win` | `seconds`, `topples`, `stars` |
| `retry` | `when`: `mid_level` or `after_loss` |
| `undo` | `move`: index of the losing move that was removed, counting from 1 |
| `help` | `when`: `playing`, `after_loss` or `after_win` |
| `level_select` | `level` |

## Licenses

three.js (MIT) and the Baloo 2 font (SIL Open Font License 1.1). Both notices are embedded in the built file and can be read
in the game under **?** → *Giấy phép phần mềm*. All models, textures, sounds and characters are original and made in code.
