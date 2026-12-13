# Playtest tools

Nothing here ships with the game (the Pages publish skips `tools/`).

- `node tools/sim.mjs` runs the real `game.js` in Node with a fake page and clock, no drawing. Bots (pro, average, kid)
  play hundreds of runs, buy upgrades between runs, and it reports runs and minutes to each car rebuild, coins and
  distance per run, what each upgrade is worth on its own, and what steering is worth. `--quick` is the short CI
  version; `--json out.json` keeps every number; `--no-glider` keeps the glider's parts out of reach, to compare with the game
  before it. It also reports when each glider part is found and how long cars spend in the air. It fails if the game throws, a run never ends, or a number goes NaN.
- `node tools/smoke.mjs` opens the game in headless Chromium, plays a run with keys (desktop) and with the TV remote
  bridge at 1080p (`rrTV`), pauses and resumes, checks the end card, and fails on any page or console error. It times
  every frame the game draws; `--slow 4` adds a pass with the CPU slowed 4x. Screenshots land in `tools/out/`.
- `node tools/roads.mjs [shots]` drives roads 3 to 6 (Snowy Pass, Beach Boardwalk, City Rooftops, Volcano) in Chromium:
  things on each road, the most triangles in view (keep it near 22k for the Chromecast), and checks that ice slides,
  a rooftop gap's net ends the run and a kicker clears a gap. `shots` saves screenshots along each road to `tools/out/`.
- `node tools/econ-real.mjs [careers] [profiles]` plays whole six-road careers on the real game (pro, average, kid bots)
  and reports minutes per road, dry spells, how far the bare car gets on a new road, and when it first finishes.
  `node tools/econ-real.mjs probe ROAD [SPEED,...]` shows how far bots get on one road at bare, middle and full levels.
- First time on a new machine: `cd tools && npm install && npx playwright install chromium`.
- `.github/workflows/test.yml` runs both on every push and pull request.
