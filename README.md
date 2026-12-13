# Clunker Dash

A family slingshot car game for the living room: launch your junker down the road, coast and steer, turn distance into
coins, upgrade, and rebuild it all the way into a rocket. Our own name, cars and art. Plain static files, no build step.

- `index.html` is the game. `controller.html` turns a phone into a controller; it finds the TV by the 4-digit room code
  on screen, through `link.js` (WebRTC on the home Wi-Fi, signalled through a public relay, as in House Horde).
- `economy.js` holds the upgrade prices, what each Launcher, Car and Coins level does, and the car's rebuild every 5 Car
  levels, plus the extras (`RREcon.EXTRAS`): things earned on the road, never bought outright or used up, then upgraded
  with coins. The first is the hang glider: find its 3 parts on the road, then its wings open by themselves off every ramp (Down folds them to drop early).
  `garage.js` is the screen between runs with the upgrade cards (an extra's card stays locked until it is earned). `tools/econ-real.mjs` plays all six roads
  with bot players on the real game to check speeds and prices (`node tools/econ-real.mjs 3`); `tools/` is left out of the website.
- `bench.html` is the frame-rate test used to choose the renderer on the Chromecast (`?auto` runs every setting).
- `manifest.webmanifest`, `sw.js` and `icons/` make it installable and playable offline (Android, iPad).
- `fonts/baloo2.woff2` is Baloo 2 (SIL Open Font License, `fonts/OFL.txt`).
- `tv/` is the Android TV app for the Chromecast with Google TV. It plays these same files from its own storage.
  `tv/install.sh` builds and installs it on the family room TV; `tv/bench.sh` runs the frame-rate test there.
  Copy `gradlew` and `gradle/wrapper/` from the House Horde TV app the first time.

Every push to `main` publishes the website to GitHub Pages (`tv/`, `art/` and this file are left out).

## Casting to any TV (Google Cast)

- `cast/index.html` is the Cast receiver (Cast console app `66690299`, Custom Receiver, URL `https://technickal1.github.io/clunker-dash/cast/`). Keep this path: the console points at it.
- It plays `index.html` laid out 1280 wide with `rrTV` set, as the TV app does; phones join through link.js with the code on screen. `game.js` offers `rrCastInfo()` for it.
- `cast.js` (shared with House Horde) has both sides. The "Cast to a TV" buttons on `start.html` and `controller.html` start the game on a TV, and that phone becomes its first controller.
- Casting works from Chrome on Android or a computer. iPhones and iPads join with the code on the TV.
