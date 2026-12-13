# Couch Castle (working title): prototype

A family hybrid-casual strategy game, in the style of tower-defence-then-build games, with our own name, toys and rooms.
One playable loop to try, not a full game. Open `index.html` (on a phone or tablet it starts at `start.html`).

**The loop**
1. **Defend (a wave):** dust bunnies, socks and, on wave 5, the Dust King march out from under the bed along the rug
   toward the couch castle. Each player is a toy hero (Sir Teddy up close, Archer Duck from far, Wizard Whiskers slows
   them) who attacks by itself; you walk them around. OK uses your hero's power, or builds a pillow tower when you
   stand on a ✚ pad. Bops pay crumbs.
2. **Build (between waves):** six cards. The Kitchen bakes crumbs every minute, even while the game is closed (up to
   2 hours). The Pillow Wall, Toy Box and Towers upgrade on real-time timers, one builder at a time. In Teamwork,
   each player can tap a running build once to help, which cuts what's left by 30%. That's the genre's "alliance
   help", on one couch.
3. **The map:** win five waves to take back a room, then the next room opens (Living Room, Kitchen, Backyard, Attic)
   with tougher dust.

**Party kit** (`../../kit/README.md`): room code and QR, `controller.html` on phones (pick who you are, a stick and a
power button in a wave, the TV's cards to tap between waves, buzz and glow), "Play on this phone / Be a controller"
and auto-join of a TV that's already playing (`start.html`), Teamwork (the default) or Rivals picked before playing
with more than one player and again when a new group sits down. In Rivals, each player has their own crumbs and Toy
Box level, and the most bops wins the wave (👑).

**Reused from Clunker Dash:** `gfx.js` (the WebGL renderer, unchanged), `link.js` (its room salt changed, so Couch
Castle codes never reach a Clunker Dash TV), `qr.js`, the start page and the controller's link handling. Models are in
`meshes.js` and the game in `game.js`. `?fresh` starts a new save, `?tv` shows the TV layout in a browser, and
`window.ccDebug` lets tests fast-forward a wave.

Not yet: the TV app (it opens top-level pages only), a check of the frame rate on the Chromecast, music, portrait
phones (they're asked to turn sideways), saves per family member.
