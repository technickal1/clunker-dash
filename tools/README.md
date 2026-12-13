# Playtest tools

Nothing here ships with the game (the Pages publish skips `tools/`).

- `node tools/sim.mjs` runs the real `game.js` in Node with a fake page and clock, no drawing. Bots (pro, average, kid)
  play hundreds of runs, buy upgrades between runs, and it reports runs and minutes to each car rebuild, coins and
  distance per run, what each upgrade is worth on its own, and what steering is worth. With more than one road it
  plays on as roads open (the game moves to a new road on the next OK) and adds a table per road, plus how far the car
  that opened each road goes there with no glider and with a full one. Use `--runs 400` for a whole six-road career. `--quick` is the short CI
  version; `--json out.json` keeps every number; `--no-glider` keeps the glider's parts out of reach, to compare with the game; `--six-roads` fills the roads not built yet with copies of the last real road stretched to economy.js's lengths, so whole careers can be played; `--stuck 40` is how many runs in a row with everything bought (and the road not finished) count as a stuck career
  before it. It also reports when each glider part is found and how long cars spend in the air. It fails if the game throws, a run never ends, or a number goes NaN.
- `node tools/smoke.mjs` opens the game in headless Chromium, plays a run with keys (desktop) and with the TV remote
  bridge at 1080p (`rrTV`), pauses and resumes, checks the end card, and fails on any page or console error. It times
  every frame the game draws; `--slow 4` adds a pass with the CPU slowed 4x. Screenshots land in `tools/out/`.
- `node tools/roads.mjs [shots]` drives roads 3 to 6 (Snowy Pass, Beach Boardwalk, City Rooftops, Volcano) in Chromium:
  things on each road, the most triangles in view (keep it near 22k for the Chromecast), and checks that ice slides,
  a rooftop gap's net ends the run and a kicker clears a gap. `shots` saves screenshots along each road to `tools/out/`.
- `node tools/sky.mjs [shots]` drives the bonus road, Sky Hop: triangles in view, a short jump falls into the clouds and
  ends the run at the edge, a fast kicker clears a 15 m gap, the fans and bumpers are in each lane some of the time, a
  ring boosts, Sky Hop opens when Volcano is finished, and its garage has no extra card. `shots` saves `tools/out/sky-*.png`.
- `node tools/econ-real.mjs [careers] [profiles]` plays whole six-road careers on the real game (pro, average, kid bots)
  and reports minutes per road, dry spells, how far the bare car gets on a new road, and when it first finishes.
  `node tools/econ-real.mjs probe ROAD [SPEED,...]` shows how far bots get on one road at bare, middle and full levels.
- First time on a new machine: `cd tools && npm install && npx playwright install chromium`.
- `.github/workflows/test.yml` runs both on every push and pull request.
- `node tools/idle-sim.mjs [vendor-cart|bun-baron] [taps a second] [minutes]` plays the idle prototypes' economy
  (`prototypes/idle-kit`) with a bot and reports when each helper is hired and when the first prestige is worth it.
- `node tools/idle.mjs [shots]` opens both idle prototypes in Chromium: the remote, buying, helpers, prestige, time
  away, pretend phones in Teamwork and Rivals, portrait "Play on this phone" and the controller, with frame times.
